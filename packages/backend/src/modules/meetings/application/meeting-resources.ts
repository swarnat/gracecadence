import type {
  MeetingResourceBookings,
  MeetingSlot,
} from "@gemeinde/contracts/resources";
import { requireAllowed, UseCaseError } from "@gemeinde/foundation";
import type { SeriesMeeting } from "../domain/series-plan.js";
import type { MeetingActor } from "./capabilities.js";

export interface ResourceWrites {
  loadResources: MeetingResourceBookings["load"];
  /** Brings the bookings in line with the meetings. */
  bookResources(slots: MeetingSlot[]): Promise<void>;
  releaseResources: MeetingResourceBookings["cancel"];
}

/**
 * The resources of a meeting after a change. Only added ones need the right to
 * book, so that others may still move a meeting or give a resource back.
 */
export async function chosenResources(
  actor: MeetingActor,
  port: Pick<ResourceWrites, "loadResources">,
  wanted: string[] | undefined,
  current: string[],
) {
  if (!wanted) return current;
  const chosen = [...new Set(wanted)];
  const added = chosen.filter((id) => !current.includes(id));
  if (!added.length) return chosen;
  const found = await port.loadResources(added);
  if (found.length < added.length)
    throw UseCaseError.notFound("Die Ressource wurde nicht gefunden.");
  for (const { campusId, approvalGroupId } of found)
    requireAllowed(
      actor.allows("resource.book", {
        campusId,
        groupIds: approvalGroupId ? [approvalGroupId] : undefined,
      }),
    );
  return chosen;
}

/** Upcoming meetings that follow their series need what the series needs. */
export function seriesSlots(
  meetings: readonly SeriesMeeting[],
  resourceIds: string[],
  now: Date,
): MeetingSlot[] {
  return meetings
    .filter(({ detached, startsAt }) => !detached && startsAt > now)
    .map(({ id, startsAt, endsAt, archived }) => ({
      meetingId: id,
      startsAt,
      endsAt,
      resourceIds: archived ? [] : resourceIds,
    }));
}
