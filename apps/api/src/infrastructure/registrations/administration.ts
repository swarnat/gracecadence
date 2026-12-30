import type {
  DecisionTransaction,
  OfferRegistrationReads,
} from "@gemeinde/backend/registrations";
import { customValues } from "@gemeinde/contracts/event-data";
import type { Prisma } from "@prisma/client";
import type { Actor } from "../../access";
import type { DatabaseReadClient } from "../../database";
import { guestDuplicates } from "./guest-duplicates";
import { loadFields } from "./offer-fields";
import { offerSelect, offerView } from "./offers";
import {
  loadMembers,
  mailRecipient,
  saveState,
  type PlacementEffects,
} from "./placement";

const label = {
  select: { id: true, firstName: true, lastName: true },
} as const;
const scopedOffer = {
  ...offerSelect,
  group: { select: { id: true, name: true, campusId: true, state: true } },
} satisfies Prisma.OfferSelect;

function scopedView({
  group,
  ...offer
}: Prisma.OfferGetPayload<{ select: typeof scopedOffer }>) {
  return { ...offerView(offer), group };
}

/** What the staff reads about the registrations of an offer. */
export function administrationReads(
  db: DatabaseReadClient,
  actor: Actor,
): OfferRegistrationReads {
  return {
    loadMembers: (groupId, day) => loadMembers(db, groupId, day),
    loadFields: (offerId) => loadFields(db, offerId),
    async loadOffer(id) {
      const offer = await db.offer.findUnique({
        where: { id },
        select: scopedOffer,
      });
      return offer && scopedView(offer);
    },
    async listForOffer(offerId) {
      const registrations = await db.registration.findMany({
        where: { bundle: { is: { offerId } }, person: { archivedAt: null } },
        select: {
          id: true,
          state: true,
          values: true,
          person: label,
          role: { select: { id: true, name: true } },
          bundle: {
            select: {
              id: true,
              submittedAt: true,
              submittedBy: label,
              guest: { select: { id: true } },
            },
          },
        },
        orderBy: [
          { bundle: { position: "asc" } },
          { person: { firstName: "asc" } },
          { id: "asc" },
        ],
      });
      const duplicates = await guestDuplicates(db, actor, offerId);
      return registrations.map(({ bundle, values, ...registration }) => ({
        ...registration,
        submissionId: bundle.id,
        submittedAt: bundle.submittedAt.toISOString(),
        submittedBy: bundle.submittedBy,
        guest: !!bundle.guest,
        possibleDuplicates: duplicates.get(bundle.id) ?? [],
        values: customValues.parse(values),
      }));
    },
  };
}

/** Puts the submission in front unless it already is. */
async function moveToFront(tx: Prisma.TransactionClient, id: string) {
  const { offerId } = await tx.registrationBundle.findUniqueOrThrow({
    where: { id },
    select: { offerId: true },
  });
  const first = await tx.registrationBundle.findFirstOrThrow({
    where: { offerId },
    select: { id: true, position: true },
    orderBy: { position: "asc" },
  });
  if (first.id !== id)
    await tx.registrationBundle.update({
      where: { id },
      data: { position: first.position - 1 },
    });
}

/** The writes of the staff's decisions besides giving away places. */
export function decisions(
  tx: Prisma.TransactionClient,
  { queueRejection }: PlacementEffects,
): Pick<
  DecisionTransaction,
  | "loadOfferSubmission"
  | "accept"
  | "reject"
  | "announceRejection"
  | "moveToFront"
> {
  return {
    async loadOfferSubmission(id) {
      const bundle = await tx.registrationBundle.findUnique({
        where: { id },
        select: {
          submittedAt: true,
          offer: { select: scopedOffer },
          registrations: {
            where: { person: { archivedAt: null } },
            select: { id: true, state: true, person: label },
            orderBy: { person: { firstName: "asc" } },
          },
        },
      });
      if (!bundle) return null;
      const submittedAt = bundle.submittedAt.toISOString();
      return {
        offer: scopedView(bundle.offer),
        registrations: bundle.registrations.map((registration) => ({
          ...registration,
          submittedAt,
        })),
      };
    },
    accept: (id) => saveState(tx, id, "WAITLISTED"),
    reject: (id) => saveState(tx, id, "REJECTED"),
    async announceRejection({ registration, submittedById, offer }) {
      const recipient = await mailRecipient(tx, submittedById);
      if (!recipient) return;
      await queueRejection({
        registrationId: registration.id,
        offer,
        recipient,
        person: registration.person.firstName,
      });
    },
    moveToFront: (id) => moveToFront(tx, id),
  };
}
