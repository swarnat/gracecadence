import { customValues } from "@gemeinde/contracts/event-data";
import {
  approveRegistrations,
  cancelRegistration,
  deleteRegistration,
  exportRegistrationsCsv,
  getRegistrationForm,
  listOwnRegistrations,
  listRegistrations,
  prioritizeRegistrations,
  registerContact,
  rejectRegistration,
  submitRegistration,
  type ContactReads,
  type DecisionTransaction,
  type OwnRegistrationReads,
  type RegistrableOffer,
  type RegistrationDeletionTransaction,
  type RegistrationTransaction,
} from "@gemeinde/backend/registrations";
import type {
  RegistrationsApproveCommand,
  RegistrationsCancelCommand,
  RegistrationsDeleteCommand,
  RegistrationsExportCsvQuery,
  RegistrationsGetFormQuery,
  RegistrationsListOwnQuery,
  RegistrationsListQuery,
  RegistrationsPrioritizeCommand,
  RegistrationsRegisterCommand,
  RegistrationsRejectCommand,
  RegistrationsSubmitCommand,
} from "@gemeinde/contracts/registrations";
import type { Prisma } from "@prisma/client";
import { principal, type Actor } from "../../access";
import type { Database, DatabaseReadClient } from "../../database";
import type { GuestReduction } from "../../people-use-cases";
import { dateObject, dayOf } from "../../primitives";
import type { WriteDeps } from "../write-transaction";
import { administrationReads, decisions } from "./administration";
import {
  loadApplicants,
  loadVisibleApplicants,
  seesBirthDate,
} from "./applicants";
import { guestsWithoutRegistration, removeRegistrations } from "./erasure";
import { fieldSelect, fieldView } from "./offer-fields";
import { offerSelect, offerView, rolesByName } from "./offers";
import {
  loadMembers,
  placement,
  saveState,
  type PlacementEffects,
} from "./placement";
import { inOfferTurn } from "./turns";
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
  return { ...offerView(offer), group, fields: fields.map(fieldView) };
}

export async function loadRegistrable(db: DatabaseReadClient, id: string) {
  const offer = await db.offer.findUnique({
    where: { id },
    select: registrableSelect,
  });
  return offer && registrable(offer);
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

export function registrationReads(
  db: DatabaseReadClient,
): OwnRegistrationReads {
  return {
    loadApplicants: (personId) => loadApplicants(db, personId),
    loadMembers: (groupId, day) => loadMembers(db, groupId, day),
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
          person: { archivedAt: null },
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

export async function loadSubmission(db: DatabaseReadClient, id: string) {
  const bundle = await db.registrationBundle.findUnique({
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

export function store(
  tx: Prisma.TransactionClient,
  effects: PlacementEffects,
): RegistrationTransaction &
  Omit<RegistrationDeletionTransaction, "shortenGuests"> &
  DecisionTransaction {
  return {
    ...placement(tx, effects),
    ...decisions(tx, effects),
    loadApplicants: (personId) => loadApplicants(tx, personId),
    loadOffer: (id) => loadRegistrable(tx, id),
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
    create: (...submission) => createSubmission(tx, ...submission),
    cancel: (id) => saveState(tx, id, "CANCELLED"),
    remove: (id) => removeRegistrations(tx, { id }),
    async loadRegistration(id) {
      const found = await tx.registration.findUnique({
        where: { id },
        select: {
          ...registrationSelect,
          roleId: true,
          bundle: {
            select: {
              offerId: true,
              submittedAt: true,
              submittedById: true,
              offer: { select: registrableSelect },
            },
          },
        },
      });
      if (!found) return null;
      const { bundle, roleId, person, state } = found;
      return {
        registration: {
          id,
          person,
          state,
          submittedAt: bundle.submittedAt.toISOString(),
        },
        roleId,
        submittedById: bundle.submittedById,
        offer: registrable(bundle.offer),
      };
    },
    withdraw: (member) =>
      effects.enrollment.withdraw({
        name: "memberships.withdraw.v1",
        ...member,
      }),
  };
}

type Store = ReturnType<typeof store>;
/** Names the offer a change belongs to. */
type Affected = { submissionId: string } | { registrationId: string };

async function offerOf(db: DatabaseReadClient, of: Affected) {
  const bundle = await db.registrationBundle.findFirst({
    where:
      "submissionId" in of
        ? { id: of.submissionId }
        : { registrations: { some: { id: of.registrationId } } },
    select: { offerId: true },
  });
  return bundle?.offerId;
}

/** What the actor may see of the people whom they register. */
const contactReads = (db: DatabaseReadClient, actor: Actor): ContactReads => ({
  loadOffer: (id) => loadRegistrable(db, id),
  loadApplicants: (personId) => loadVisibleApplicants(db, actor, personId),
});

/** The commands of the staff that decide about registrations. */
function staffCommands(
  port: (actor: Actor) => Parameters<typeof approveRegistrations>[2],
) {
  return {
    approve: (actor: Actor, command: RegistrationsApproveCommand) =>
      approveRegistrations(principal(actor), command, port(actor)),
    prioritize: (actor: Actor, command: RegistrationsPrioritizeCommand) =>
      prioritizeRegistrations(principal(actor), command, port(actor)),
    reject: (actor: Actor, command: RegistrationsRejectCommand) =>
      rejectRegistration(principal(actor), command, port(actor)),
  };
}

interface RegistrationDeps extends WriteDeps {
  readonly effects: PlacementEffects;
  readonly shortenGuests: GuestReduction;
}

const unneededGuests =
  (db: DatabaseReadClient, { shortenGuests }: RegistrationDeps) =>
  async (personIds: string[]) =>
    shortenGuests(await guestsWithoutRegistration(db, personIds));

/** What the staff reads about the registrations for an offer. */
function staffQueries(db: Database, today: () => string) {
  const reads = (actor: Actor) => ({
    ...administrationReads(db.readClient("registrations"), actor),
    today,
  });
  return {
    list: (actor: Actor, query: RegistrationsListQuery) =>
      listRegistrations(principal(actor), query, reads(actor)),
    exportCsv: (actor: Actor, query: RegistrationsExportCsvQuery) =>
      exportRegistrationsCsv(principal(actor), query, {
        ...reads(actor),
        dayOf: (instant) => dayOf(new Date(instant)),
        logExport: (offerId, details) =>
          db.writeOwned("registrations", actor.personId, () =>
            db.logAccess({
              model: "Offer",
              operation: "EXPORT",
              recordId: offerId,
              details,
            }),
          ),
      }),
  };
}

export function createRegistrationUseCases(deps: RegistrationDeps) {
  const { db, effects } = deps;
  const today = () => dayOf();
  const client = db.readClient("registrations");
  const applicant = (actor: Actor) => ({
    ...principal(actor),
    personId: actor.personId,
  });
  const change = <T>(
    actor: Actor,
    offerId: string,
    work: (tx: Store, client: Prisma.TransactionClient) => Promise<T>,
  ) =>
    inOfferTurn(offerId, () =>
      registrationsWrite(deps, actor, (tx) => work(store(tx, effects), tx)),
    );
  /** Changes what already exists; an unknown id fails in the use case. */
  const changeExisting = async <T>(
    actor: Actor,
    of: Affected,
    work: (tx: Store, client: Prisma.TransactionClient) => Promise<T>,
  ) => change(actor, (await offerOf(client, of)) ?? "", work);
  return {
    ...staffCommands((actor) => ({
      today,
      inTransaction: (of, work) => changeExisting(actor, of, work),
    })),
    getForm: (actor: Actor, query: RegistrationsGetFormQuery) =>
      getRegistrationForm(principal(actor), query, contactReads(client, actor)),
    register: (actor: Actor, command: RegistrationsRegisterCommand) =>
      registerContact(principal(actor), command, {
        today,
        inTransaction: (offerId, work) =>
          change(actor, offerId, (tx, client) =>
            work({
              ...tx,
              ...contactReads(client, actor),
              mayEnroll: (personId, groupId) =>
                effects.enrollment.mayEnroll(actor, personId, groupId),
              seesBirthDate: (personId) =>
                seesBirthDate(client, actor, personId),
            }),
          ),
      }),
    submit: (actor: Actor, command: RegistrationsSubmitCommand) =>
      submitRegistration(applicant(actor), command, {
        today,
        inTransaction: (offerId, work) => change(actor, offerId, work),
      }),
    cancel: (actor: Actor, command: RegistrationsCancelCommand) =>
      cancelRegistration(applicant(actor), command, {
        today,
        inTransaction: (registrationId, work) =>
          changeExisting(actor, { registrationId }, work),
      }),
    delete: (actor: Actor, command: RegistrationsDeleteCommand) =>
      deleteRegistration(principal(actor), command, {
        today,
        inTransaction: (registrationId, work) =>
          changeExisting(actor, { registrationId }, (tx, client) =>
            work({ ...tx, shortenGuests: unneededGuests(client, deps) }),
          ),
      }),
    listOwn: (actor: Actor, query: RegistrationsListOwnQuery) =>
      listOwnRegistrations(applicant(actor), query, {
        ...registrationReads(client),
        today,
      }),
    ...staffQueries(db, today),
  };
}
export type RegistrationUseCases = ReturnType<
  typeof createRegistrationUseCases
>;
