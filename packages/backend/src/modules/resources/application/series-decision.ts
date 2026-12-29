import type {
  BookingDecision,
  SeriesDecision,
} from "@gemeinde/contracts/resources";
import { requireFound, UseCaseError } from "@gemeinde/foundation";
import { assertReason } from "../domain/booking.js";
import {
  requireWritable,
  resourceApprove,
  resourceMissing,
  type Booking,
  type ResourceActor,
  type ResourceStore,
} from "./resources.js";

/** Decides all open requests of a series that one of its bookings names. */
export async function decideBookingSeries(
  store: ResourceStore,
  actor: ResourceActor,
  { id, decision }: { id: string; decision: BookingDecision },
  now: Date,
): Promise<SeriesDecision> {
  const booking = requireFound(await store.loadBooking(id), resourceMissing);
  const { resource, resourceId, seriesId } = booking;
  requireWritable(actor, resourceApprove, resource);
  assertReason(decision.status, decision.reason ?? "");
  const confirms = decision.status === "CONFIRMED";
  if (confirms) await store.lockBookings(resourceId);
  const requests = seriesId
    ? await store.openSeriesRequests([resourceId], [seriesId], now)
    : [];
  if (!requests.length)
    throw UseCaseError.conflict(
      "Für diese Serie gibt es keine offenen Anfragen mehr.",
    );
  const decided: Booking[] = [];
  const occupied: Booking[] = [];
  for (const request of requests) {
    // Read one by one: a confirmed request takes its time from the next ones.
    const taken =
      confirms &&
      (await store.conflicts(resourceId, request, request.id)).length > 0;
    if (taken) occupied.push(request);
    else
      decided.push(
        await store.recordDecision(request.id, decision, actor.personId),
      );
  }
  await store.notifySeries(decided, resource);
  return {
    decided: decided.length,
    occupied: occupied.map(({ startsAt, endsAt }) => ({
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    })),
  };
}
