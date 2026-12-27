import {
  cancelGuestRegistration,
  confirmGuestRegistration,
  previewGuestRegistration,
  requestGuestRegistration,
  type GuestReads,
  type GuestRequestTransaction,
  type GuestTransaction,
} from "@gemeinde/backend/registrations";
import {
  guestDetails,
  type RegistrationsCancelGuestCommand,
  type RegistrationsConfirmGuestCommand,
  type RegistrationsPreviewGuestQuery,
  type RegistrationsRequestGuestCommand,
} from "@gemeinde/contracts/guest-registrations";
import { systemClock } from "@gemeinde/foundation";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { Database, DatabaseReadClient } from "../../database";
import type { Mail } from "../../mail";
import { guestRegistrationMail } from "../../mail-kinds";
import type { GuestCreation } from "../../people-use-cases";
import { dayOf, digest } from "../../primitives";
import { loadMembers, type PlacementEffects } from "./placement";
import { queueGuestLink } from "./registration-mail";
import { loadRegistrable, loadSubmission, store } from "./registrations";
import { inOfferTurn } from "./turns";

interface GuestDeps {
  readonly db: Database;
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
  details: details === null ? null : guestDetails.parse(details),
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
    async loadRequest(id) {
      const request = await tx.guestRegistration.findUnique({
        where: { id },
        select: requestSelect,
      });
      return request && requestView(request);
    },
    async create(request) {
      await tx.guestRegistration.create({
        data: { ...request, digest: digest(mail.guestToken(request.id)) },
      });
    },
    sendLink: (request) => queueGuestLink(mail, request),
  };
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

function guestStore(
  tx: Tx,
  token: string,
  { db, effects, createGuests }: GuestDeps,
): GuestTransaction {
  return {
    ...store(tx, effects),
    ...guestReads(tx, token),
    createGuests,
    loadByEmail: (offerId, email) => loadByEmail(tx, offerId, email),
    async markConfirmed(id, submissionId) {
      await tx.guestRegistration.update({
        where: { id },
        data: { submissionId, details: Prisma.DbNull },
      });
    },
    newId: randomUUID,
    attribute: (personId) => {
      db.attribute(personId);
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

/** Clears what guests entered and did not confirm in time. */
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
      mail.dailyGuestCleanup(() => clearExpired(db)),
    request: (command: RegistrationsRequestGuestCommand) =>
      requestGuestRegistration(command, {
        ...clock,
        limitAddress: limitMail,
        inTransaction: (work) =>
          db.writeOwned("registrations", null, (tx) =>
            work(requests(tx, mail)),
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
