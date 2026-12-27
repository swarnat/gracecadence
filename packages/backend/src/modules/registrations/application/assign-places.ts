import type { GroupInput } from "@gemeinde/contracts/groups";
import {
  assignPlacesCommand,
  offerDay,
  takenPlaces,
  type AssignPlacesCommand,
  type OfferInput,
} from "@gemeinde/contracts/registrations";
import { parseInput } from "@gemeinde/foundation";
import { activeMembers, freePlaces, givesPlaces } from "../domain/occupancy.js";
import { placeBundles } from "../domain/placement.js";

export type PlacedOffer = OfferInput & {
  id: string;
  group: { id: string; name: string; state: GroupInput["state"] };
};
export type OfferMember = {
  personId: string;
  roleId: string;
  state: "ACTIVE" | "PENDING";
};
type WaitingSubmission = {
  id: string;
  submittedById: string;
  registrations: { id: string; personId: string; roleId: string }[];
};

export interface MemberReads {
  /** People with an active or requested membership on the day, not archived. */
  loadMembers(groupId: string, day: string): Promise<OfferMember[]>;
}
export interface PlacementTransaction extends MemberReads {
  /** Waiting registrations of people who are not archived, oldest first. */
  loadWaiting(offerId: string): Promise<WaitingSubmission[]>;
  confirm(registrationId: string): Promise<void>;
  /** Starts a membership in the group. */
  enroll(member: {
    groupId: string;
    personId: string;
    roleId: string;
    validFrom: string;
  }): Promise<void>;
  /** Records the promotion and tells the person who submitted it. */
  announcePromotion(
    offer: PlacedOffer,
    submission: WaitingSubmission,
  ): Promise<void>;
}

/**
 * Gives the free places to the waiting registrations. Requests that the staff
 * has not accepted yet are not among them. Everybody who had to wait hears
 * about it; `submissionId` names a submission that gets its result
 * right away instead.
 */
export async function assignPlaces(
  tx: PlacementTransaction,
  offer: PlacedOffer,
  today: string,
  submissionId?: string,
) {
  if (!givesPlaces(offer, today)) return;
  const waiting = await tx.loadWaiting(offer.id);
  if (!waiting.length) return;
  const { id: groupId } = offer.group;
  const present = activeMembers(
    await tx.loadMembers(groupId, offerDay(offer, today)),
  );
  const active = new Set(present.map(({ personId }) => personId));
  const placed = placeBundles(
    waiting.map(({ id, registrations }) => ({
      id,
      size: registrations.filter(({ personId }) => !active.has(personId))
        .length,
    })),
    freePlaces(offer.capacity, takenPlaces(present, offer)),
    offer.strictOrder,
  );
  for (const submission of waiting) {
    if (!placed.has(submission.id)) continue;
    for (const { id, personId, roleId } of submission.registrations) {
      await tx.confirm(id);
      // The staff may have entered somebody who was still waiting.
      if (!active.has(personId))
        await tx.enroll({ groupId, personId, roleId, validFrom: today });
    }
    if (submission.id !== submissionId)
      await tx.announcePromotion(offer, submission);
  }
}

export async function assignChangedPlaces(
  command: AssignPlacesCommand,
  port: PlacementTransaction & {
    today(): string;
    /** The offers of the group, or those whose group the person belongs to. */
    listChangedOffers(
      changed: AssignPlacesCommand["changed"],
    ): Promise<PlacedOffer[]>;
  },
) {
  const { changed } = parseInput(assignPlacesCommand, command);
  for (const offer of await port.listChangedOffers(changed))
    await assignPlaces(port, offer, port.today());
}
