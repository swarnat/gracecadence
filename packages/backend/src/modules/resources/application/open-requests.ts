import {
  resourceQueries,
  type BookingView,
  type OpenRequestsQuery,
} from "@gemeinde/contracts/resources";
import { parseInput, type Clock } from "@gemeinde/foundation";
import {
  listedBookings,
  resourceApprove,
  target,
  type Booking,
  type ResourceActor,
  type ResourceStore,
} from "./resources.js";

/** Tells for each request how many of its series are open, and until when. */
function openSeries(requests: readonly Booking[]) {
  const last = new Map<string, NonNullable<BookingView["series"]>>();
  const key = ({ resourceId, seriesId }: Booking) =>
    resourceId + ":" + seriesId;
  for (const request of requests) {
    if (!request.seriesId) continue;
    last.set(key(request), {
      id: request.seriesId,
      requests: (last.get(key(request))?.requests ?? 0) + 1,
      until: request.endsAt.toISOString(),
    });
  }
  return new Map(
    requests.map((request) => [request.id, last.get(key(request)) ?? null]),
  );
}

/** All open requests about which the actor decides, whenever they are. */
export async function listOpenRequests(
  actor: ResourceActor,
  query: OpenRequestsQuery,
  port: Clock & Pick<ResourceStore, "list" | "openRequests">,
): Promise<BookingView[]> {
  const { filter } = parseInput(resourceQueries.openRequests, query);
  const resources = (await port.list(filter)).filter((resource) =>
    actor.can(resourceApprove, target(resource)),
  );
  if (!resources.length) return [];
  const requests = await port.openRequests(
    resources.map(({ id }) => id),
    port.now(),
  );
  const series = openSeries(requests);
  return listedBookings(actor, resources, requests).map((request) => ({
    ...request,
    series: series.get(request.id),
  }));
}
