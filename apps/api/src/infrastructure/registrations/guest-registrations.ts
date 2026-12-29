import {
  cancelGuestRegistration,
  confirmGuestRegistration,
  previewGuestRegistration,
  registerGuest,
  requestGuestRegistration,
  type GuestReads,
  type GuestRequestTransaction,
  type GuestTransaction,
  type StaffGuestTransaction,
} from "@gemeinde/backend/registrations";
import {
  enteredDetails,
  type RegistrationsCancelGuestCommand,
  type RegistrationsConfirmGuestCommand,
  type RegistrationsPreviewGuestQuery,
  type RegistrationsRegisterGuestCommand,
  type RegistrationsRequestGuestCommand,
} from "@gemeinde/contracts/guest-registrations";
import { systemClock } from "@gemeinde/foundation";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { principal, type Actor } from "../../access";
import type { Database, DatabaseReadClient } from "../../database";
import type { Mail } from "../../mail";
import { guestRegistrationMail } from "../../mail-kinds";
import type { GuestCreation } from "../../people-use-cases";
import { dayOf, digest } from "../../primitives";
import type { WriteDeps } from "../write-transaction";
import { clearExpiredAnswers } from "./answer-retention";
import { loadMembers, type PlacementEffects } from "./placement";
import { queueGuestLink } from "./registration-mail";
import { loadRegistrable, loadSubmission, store } from "./registrations";
import { inOfferTurn } from "./turns";
import { registrationsWrite } from "./write";

interface GuestDeps extends WriteDeps {
  /** Raises `rate_limited` if registrations mailed the address too often. */
  readonly limitMail: (email: string) => Promise<void>;
  readonly mail: Mail;
  readonly effects: PlacementEffects;
  readonly createGuests: GuestCreation;
}
type Tx = Prisma.TransactionClient;

const requestSelect = {
  id: true,
  offerId: true,
  details: true,
  expiresAt: true,
  submissionId: true,
} satisfies Prisma.GuestRegistrationSelect;

const requestView = ({
  details,
  ...request
}: Prisma.GuestRegistrationGetPayload<{ select: typeof requestSelect }>) => ({
  ...request,
  details: details === null ? null : enteredDetails.parse(details),
});

function guestReads(db: DatabaseReadClient, token: string): GuestReads {
  return {
    async loadGuest() {
      const request = await db.guestRegistration.findFirst({
        where: {
          digest: digest(token),
          // Archiving the contact ends the access through the link.
          OR: [
            { submissionId: null },
            { submission: { is: { submittedBy: { archivedAt: null } } } },
          ],
        },
        select: requestSelect,
      });
      return request && requestView(request);
    },
    loadOffer: (id) => loadRegistrable(db, id),
    loadMembers: (groupId, day) => loadMembers(db, groupId, day),
    loadSubmission: (id) => loadSubmission(db, id),
  };
}

function requests(tx: Tx, mail: Mail): GuestRequestTransaction {
  return {
    loadOffer: (id) => loadRegistrable(tx, id),
    loadRequest: (id) => loadRequest(tx, id),
    async create(request) {
      await tx.guestRegistration.create({
        data: { ...request, digest: digest(mail.guestToken(request.id)) },
      });
    },
    sendLink: (request) => queueGuestLink(mail, request),
  };
}

async function loadRequest(tx: Tx, id: string) {
  const request = await tx.guestRegistration.findUnique({
    where: { id },
    select: requestSelect,
  });
  return request && requestView(request);
}

async function loadByEmail(tx: Tx, offerId: string, email: string) {
  const sameAddress = {
    email: { equals: email, mode: "insensitive" },
  } as const;
  const registrations = await tx.registration.findMany({
    where: {
      state: { notIn: ["REJECTED", "CANCELLED"] },
      bundle: { is: { offerId } },
      OR: [
        { person: sameAddress },
        { bundle: { is: { submittedBy: sameAddress } } },
      ],
    },
    select: {
      state: true,
      personId: true,
      person: { select: { firstName: true, lastName: true } },
    },
  });
  return registrations.map(({ person, ...registration }) => ({
    ...registration,
    ...person,
  }));
}

/** Creates people and submits their registration. */
function guestEntries(tx: Tx, { effects, createGuests }: GuestDeps) {
  return {
    ...store(tx, effects),
    createGuests,
    loadByEmail: (offerId: string, email: string) =>
      loadByEmail(tx, offerId, email),
    newId: () => randomUUID(),
  };
}

function staffStore(tx: Tx, deps: GuestDeps): StaffGuestTransaction {
  return {
    ...guestEntries(tx, deps),
    loadRequest: (id) => loadRequest(tx, id),
    async recordConfirmed(request) {
      await tx.guestRegistration.create({
        data: {
          ...request,
          digest: digest(deps.mail.guestToken(request.id)),
        },
      });
    },
  };
}

function guestStore(tx: Tx, token: string, deps: GuestDeps): GuestTransaction {
  return {
    ...guestEntries(tx, deps),
    ...guestReads(tx, token),
    async markConfirmed(id, submissionId) {
      await tx.guestRegistration.update({
        where: { id },
        data: { submissionId, details: Prisma.DbNull },
      });
    },
    attribute: (personId) => {
      deps.db.attribute(personId);
    },
  };
}

/** Drops the mail once the registration is confirmed or has expired. */
function registerGuestMailCheck(db: Database, mail: Mail) {
  mail.registerDeliveryCheck(
    guestRegistrationMail,
    async ({ requestId }, _recipient, now) =>
      !!(await db.readClient("registrations").guestRegistration.findFirst({
        where: { id: requestId, submissionId: null, expiresAt: { gt: now } },
        select: { id: true },
      })),
  );
}

/** Clears what was entered and is no longer needed to confirm or repeat. */
async function clearExpired(db: Database) {
  await db.writeOwned("registrations", null, async (tx) => {
    await tx.guestRegistration.updateMany({
      where: {
        expiresAt: { lte: systemClock.now() },
        details: { not: Prisma.DbNull },
      },
      data: { details: Prisma.DbNull },
    });
  });
}

export function createGuestRegistrations(deps: GuestDeps) {
  const { db, limitMail, mail } = deps;
  const client = db.readClient("registrations");
  const clock = { ...systemClock, today: () => dayOf() };
  registerGuestMailCheck(db, mail);
  const port = (token: string) => ({
    ...clock,
    async inTransaction<T>(work: (tx: GuestTransaction) => Promise<T>) {
      const request = await client.guestRegistration.findUnique({
        where: { digest: digest(token) },
        select: { offerId: true },
      });
      // An unknown link fails in the use case.
      return inOfferTurn(request?.offerId ?? "", () =>
        db.writeOwned("registrations", null, (tx) =>
          work(guestStore(tx, token, deps)),
        ),
      );
    },
  });
  return {
    onApplicationBootstrap: () =>
      mail.dailyRegistrationCleanup(async () => {
        await clearExpired(db);
        await clearExpiredAnswers(db);
      }),
    request: (command: RegistrationsRequestGuestCommand) =>
      requestGuestRegistration(command, {
        ...clock,
        limitAddress: limitMail,
        inTransaction: (work) =>
          db.writeOwned("registrations", null, (tx) =>
            work(requests(tx, mail)),
          ),
      }),
    register: (actor: Actor, command: RegistrationsRegisterGuestCommand) =>
      registerGuest(principal(actor), command, {
        ...clock,
        inTransaction: (offerId, work) =>
          inOfferTurn(offerId, () =>
            registrationsWrite(deps, actor, (tx) => work(staffStore(tx, deps))),
          ),
      }),
    preview: (query: RegistrationsPreviewGuestQuery) =>
      previewGuestRegistration(query, {
        ...clock,
        ...guestReads(client, query.token),
      }),
    confirm: (command: RegistrationsConfirmGuestCommand) =>
      confirmGuestRegistration(command, port(command.token)),
    cancel: (command: RegistrationsCancelGuestCommand) =>
      cancelGuestRegistration(command, port(command.token)),
  };
}
export type GuestRegistrations = ReturnType<typeof createGuestRegistrations>;
