import { customValues } from "@gemeinde/contracts/event-data";
import {
  listOwnRegistrations,
  submitRegistration,
  type OwnRegistrationReads,
  type RegistrableOffer,
  type RegistrationTransaction,
} from "@gemeinde/backend/registrations";
import type {
  RegistrationsListOwnQuery,
  RegistrationsSubmitCommand,
  RegistrationState,
} from "@gemeinde/contracts/registrations";
import type { Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import type { GroupEnrollment } from "../../groups-use-cases";
import {
  activeMemberships,
  dateLabel,
  dateObject,
  dayOf,
} from "../../primitives";
import type { WriteDeps } from "../write-transaction";
import { fieldSelect } from "./offer-fields";
import { offerSelect, offerView, rolesByName } from "./offers";
import { createTurns } from "./turns";
import { registrationsWrite } from "./write";

const registrableSelect = {
  ...offerSelect,
  group: {
    select: {
      id: true,
      name: true,
      campusId: true,
      state: true,
      type: { select: { id: true, name: true, roles: rolesByName } },
    },
  },
  fields: {
    where: { archived: false },
    select: fieldSelect,
    orderBy: { position: "asc" },
  },
} satisfies Prisma.OfferSelect;
const registrationSelect = {
  id: true,
  state: true,
  person: { select: { id: true, firstName: true, lastName: true } },
  bundle: { select: { offerId: true, submittedAt: true } },
} satisfies Prisma.RegistrationSelect;

function registrable({
  group,
  fields,
  ...offer
}: Prisma.OfferGetPayload<{
  select: typeof registrableSelect;
}>): RegistrableOffer {
  return { ...offerView(offer), group, fields };
}

function registrationView({
  bundle: { offerId, submittedAt },
  ...registration
}: Prisma.RegistrationGetPayload<{ select: typeof registrationSelect }>) {
  return {
    ...registration,
    offerId,
    submittedAt: submittedAt.toISOString(),
  };
}

function reads(db: DatabaseReadClient): OwnRegistrationReads {
  return {
    loadApplicants: async (personId) => {
      const people = await db.person.findMany({
        where: {
          archivedAt: null,
          OR: [
            { id: personId },
            {
              // The source of the relation is the child, the target its parent.
              outgoing: {
                some: { targetId: personId, kind: "PARENT", archivedAt: null },
              },
            },
          ],
        },
        select: { id: true, firstName: true, lastName: true, birthDate: true },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
      });
      return people
        .map(({ birthDate, ...person }) => ({
          ...person,
          birthDate: birthDate && dateLabel(birthDate),
        }))
        .sort((a, b) => Number(b.id === personId) - Number(a.id === personId));
    },
    loadMembers: async (groupId, day) => {
      const members = await db.membership.findMany({
        where: {
          ...activeMemberships(day),
          state: { in: ["ACTIVE", "PENDING"] },
          groupId,
          // Archiving a person keeps the membership but frees the place.
          person: { archivedAt: null },
        },
        select: { personId: true, roleId: true, state: true },
      });
      return members.flatMap(({ state, ...member }) =>
        state === "LEFT" ? [] : [{ ...member, state }],
      );
    },
    async listOffers(today) {
      const offers = await db.offer.findMany({
        where: {
          endsOn: { gte: dateObject(today) },
          group: { state: { not: "ARCHIVED" } },
        },
        select: registrableSelect,
        orderBy: [{ startsOn: "asc" }, { group: { name: "asc" } }],
      });
      return offers.map(registrable);
    },
    async listRegistrations(submittedById, personIds) {
      const registrations = await db.registration.findMany({
        where: {
          OR: [
            { personId: { in: personIds } },
            { bundle: { is: { submittedById } } },
          ],
        },
        select: registrationSelect,
        orderBy: [
          { bundle: { submittedAt: "asc" } },
          { person: { firstName: "asc" } },
        ],
      });
      return registrations.map(registrationView);
    },
  };
}

export async function saveState(
  tx: Prisma.TransactionClient,
  id: string,
  state: RegistrationState,
) {
  await tx.registration.update({ where: { id }, data: { state } });
}

/** Archived people keep their registration but get no place. */
const waiting = {
  state: "WAITLISTED",
  person: { archivedAt: null },
} satisfies Prisma.RegistrationWhereInput;

async function loadSubmission(tx: Prisma.TransactionClient, id: string) {
  const bundle = await tx.registrationBundle.findUnique({
    where: { id },
    select: {
      offerId: true,
      submittedById: true,
      registrations: {
        select: { ...registrationSelect, roleId: true, values: true },
        orderBy: { person: { firstName: "asc" } },
      },
    },
  });
  if (!bundle) return null;
  const { registrations, ...submission } = bundle;
  return {
    ...submission,
    registrations: registrations.map(({ id, person, state, bundle }) => ({
      id,
      person,
      state,
      submittedAt: bundle.submittedAt.toISOString(),
    })),
    entries: registrations.map(({ person, roleId, values }) => ({
      personId: person.id,
      roleId,
      values: customValues.parse(values),
    })),
  };
}

/** Puts the submission behind all others of the offer. */
async function createSubmission(
  tx: Prisma.TransactionClient,
  ...[{ id, offerId, submittedById }, entries]: Parameters<
    RegistrationTransaction["create"]
  >
) {
  const last = await tx.registrationBundle.findFirst({
    where: { offerId },
    select: { position: true },
    orderBy: { position: "desc" },
  });
  await tx.registrationBundle.create({
    data: {
      id,
      offerId,
      submittedById,
      position: (last?.position ?? 0) + 1,
    },
  });
  for (const entry of entries)
    await tx.registration.create({ data: { ...entry, bundleId: id } });
}

function store(
  tx: Prisma.TransactionClient,
  enroll: GroupEnrollment,
): RegistrationTransaction {
  const read = reads(tx);
  return {
    loadApplicants: (personId) => read.loadApplicants(personId),
    loadMembers: (groupId, day) => read.loadMembers(groupId, day),
    async loadOffer(id) {
      const offer = await tx.offer.findUnique({
        where: { id },
        select: registrableSelect,
      });
      return offer && registrable(offer);
    },
    loadSubmission: (id) => loadSubmission(tx, id),
    loadCurrent: (offerId, personIds) =>
      tx.registration.findMany({
        where: {
          personId: { in: personIds },
          state: { notIn: ["REJECTED", "CANCELLED"] },
          bundle: { is: { offerId } },
        },
        select: { id: true, personId: true, state: true },
      }),
    loadWaiting: (offerId) =>
      tx.registrationBundle.findMany({
        where: { offerId, registrations: { some: waiting } },
        select: {
          id: true,
          registrations: {
            where: waiting,
            select: { id: true, personId: true, roleId: true },
          },
        },
        orderBy: { position: "asc" },
      }),
    create: (...submission) => createSubmission(tx, ...submission),
    confirm: (id) => saveState(tx, id, "CONFIRMED"),
    cancel: (id) => saveState(tx, id, "CANCELLED"),
    enroll: (member) => enroll({ name: "memberships.enroll.v1", ...member }),
  };
}

export function createRegistrationUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  enroll: GroupEnrollment,
) {
  const deps: WriteDeps = { db, auth, access };
  const inTurn = createTurns();
  const today = () => dayOf();
  const applicant = (actor: Actor) => ({
    ...principal(actor),
    personId: actor.personId,
  });
  return {
    submit: (actor: Actor, command: RegistrationsSubmitCommand) =>
      submitRegistration(applicant(actor), command, {
        today,
        inTransaction: (offerId, work) =>
          inTurn(offerId, () =>
            registrationsWrite(deps, actor, (tx) => work(store(tx, enroll))),
          ),
      }),
    listOwn: (actor: Actor, query: RegistrationsListOwnQuery) =>
      listOwnRegistrations(applicant(actor), query, {
        ...reads(db.readClient("registrations")),
        today,
      }),
  };
}
export type RegistrationUseCases = ReturnType<
  typeof createRegistrationUseCases
>;
