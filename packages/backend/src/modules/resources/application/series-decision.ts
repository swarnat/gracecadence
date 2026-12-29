import {
  resourceCommands,
  type DecideSeriesCommand,
  type SeriesDecision,
} from "@gemeinde/contracts/resources";
import {
  parseInput,
  requireFound,
  UseCaseError,
  type Clock,
} from "@gemeinde/foundation";
import { assertReason } from "../domain/booking.js";
import {
  requireWritable,
  resourceApprove,
  resourceMissing,
  type Booking,
  type ResourceActor,
  type ResourceStore,
} from "./resources.js";

type SeriesDecisions = Clock &
  Pick<
    ResourceStore,
    | "loadBooking"
    | "lockBookings"
    | "openSeriesRequests"
    | "conflicts"
    | "recordDecision"
    | "notifySeries"
  >;

/** Decides all open requests of a series that one of its bookings names. */
export async function decideBookingSeries(
  actor: ResourceActor,
  command: DecideSeriesCommand,
  port: SeriesDecisions,
): Promise<SeriesDecision> {
  const { bookingId, input: decision } = parseInput(
    resourceCommands.decideSeries,
    command,
  );
  const booking = requireFound(
    await port.loadBooking(bookingId),
    resourceMissing,
  );
  const { resource, resourceId, seriesId } = booking;
  requireWritable(actor, resourceApprove, resource);
  assertReason(decision.status, decision.reason ?? "");
  const confirms = decision.status === "CONFIRMED";
  if (confirms) await port.lockBookings(resourceId);
  const requests = seriesId
    ? await port.openSeriesRequests([resourceId], [seriesId], port.now())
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
      (await port.conflicts(resourceId, request, request.id)).length > 0;
    if (taken) occupied.push(request);
    else
      decided.push(
        await port.recordDecision(request.id, decision, actor.personId),
      );
  }
  await port.notifySeries(decided, resource);
  return {
    decided: decided.length,
    occupied: occupied.map(({ startsAt, endsAt }) => ({
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    })),
  };
}
