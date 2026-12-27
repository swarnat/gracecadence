import {
  assignChangedPlaces,
  type PlacedOffer,
  type PlacementTransaction,
} from "@gemeinde/backend/registrations";
import {
  registrationOutboxEvents,
  type AssignPlacesCommand,
  type RegistrationState,
} from "@gemeinde/contracts/registrations";
import type { Prisma } from "@prisma/client";
import type { Database, DatabaseReadClient } from "../../database";
import type { GroupEnrollment } from "../../groups-use-cases";
import { activeMemberships, dayOf } from "../../primitives";
import type { PlaceAssignment } from "../../registrations-use-cases";
import { offerSelect, offerView } from "./offers";
import type {
  QueuePromotionMail,
  QueueRejectionMail,
} from "./registration-mail";

/** What giving away places does besides changing registrations. */
export interface PlacementEffects {
  readonly enrollment: GroupEnrollment;
  readonly queueMail: QueuePromotionMail;
  readonly queueRejection: QueueRejectionMail;
}
type Tx = Prisma.TransactionClient;

export async function saveState(tx: Tx, id: string, state: RegistrationState) {
  await tx.registration.update({ where: { id }, data: { state } });
}

export async function loadMembers(
  db: DatabaseReadClient,
  groupId: string,
  day: string,
) {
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
}

/** Archived people keep their registration but get no place. */
const waiting = {
  state: "WAITLISTED",
  person: { archivedAt: null },
} satisfies Prisma.RegistrationWhereInput;

/** Where to write to the person, unless archived or without an address. */
export async function mailRecipient(db: DatabaseReadClient, id: string) {
  const person = await db.person.findFirst({
    where: { id, archivedAt: null },
    select: { email: true },
  });
  return person?.email ? { id, email: person.email } : null;
}

/** Writes the outbox events and mails the person who submitted. */
async function announce(
  tx: Tx,
  queueMail: QueuePromotionMail,
  ...[offer, { id: submissionId, submittedById, registrations }]: Parameters<
    PlacementTransaction["announcePromotion"]
  >
) {
  for (const { id: registrationId, personId } of registrations)
    await tx.registrationOutbox.create({
      data: {
        registrationId,
        name: registrationOutboxEvents.promoted,
        payload: { offerId: offer.id, personId },
      },
    });
  const recipient = await mailRecipient(tx, submittedById);
  const guest = await tx.guestRegistration.findUnique({
    where: { submissionId },
    select: { id: true },
  });
  const [first] = registrations;
  if (!recipient || !first) return;
  const people = await tx.person.findMany({
    where: { id: { in: registrations.map(({ personId }) => personId) } },
    select: { firstName: true },
    orderBy: { firstName: "asc" },
  });
  await queueMail({
    registrationId: first.id,
    offer,
    recipient,
    guestRequestId: guest?.id,
    people: people.map(({ firstName }) => firstName),
  });
}

export function placement(
  tx: Tx,
  { enrollment, queueMail }: PlacementEffects,
): PlacementTransaction {
  return {
    loadMembers: (groupId, day) => loadMembers(tx, groupId, day),
    loadWaiting: (offerId) =>
      tx.registrationBundle.findMany({
        where: { offerId, registrations: { some: waiting } },
        select: {
          id: true,
          submittedById: true,
          registrations: {
            where: waiting,
            select: { id: true, personId: true, roleId: true },
          },
        },
        orderBy: { position: "asc" },
      }),
    confirm: (id) => saveState(tx, id, "CONFIRMED"),
    enroll: (member) =>
      enrollment.enroll({ name: "memberships.enroll.v1", ...member }),
    announcePromotion: (offer, submission) =>
      announce(tx, queueMail, offer, submission),
  };
}

function changedOffers(
  changed: AssignPlacesCommand["changed"],
): Prisma.OfferWhereInput {
  if ("groupId" in changed) return changed;
  const ofPerson = { some: changed };
  return {
    OR: [
      { group: { memberships: { some: { ...changed, archivedAt: null } } } },
      { bundles: { some: { registrations: ofPerson } } },
    ],
  };
}

export function createPlaceAssignment(
  db: Database,
  effects: PlacementEffects,
): PlaceAssignment {
  return (changed) =>
    db.joinOwnedWrite("registrations", (tx) =>
      assignChangedPlaces(
        { name: "registrations.assign-places.v1", changed },
        {
          ...placement(tx, effects),
          today: () => dayOf(),
          async listChangedOffers(): Promise<PlacedOffer[]> {
            const offers = await tx.offer.findMany({
              where: changedOffers(changed),
              select: {
                ...offerSelect,
                group: { select: { id: true, name: true, state: true } },
              },
              orderBy: { id: "asc" },
            });
            return offers.map(({ group, ...offer }) => ({
              ...offerView(offer),
              group,
            }));
          },
        },
      ),
    );
}
