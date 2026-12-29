import {
  meetingsCheckResourcesQuery,
  type MeetingsCheckResourcesQuery,
} from "@gemeinde/contracts/meetings";
import type { MeetingResourceBookings } from "@gemeinde/contracts/resources";
import { parseInput, type Clock } from "@gemeinde/foundation";
import { planSeries, upcomingMeetings } from "../domain/series-plan.js";
import type { MeetingActor } from "./capabilities.js";
import { chosenResources, seriesSlots } from "./meeting-resources.js";
import {
  loadEditable,
  loadSeriesOf,
  meetingPeriod,
  movedSeries,
  type MeetingTransaction,
} from "./meetings.js";

export interface MeetingChecks
  extends
    Clock,
    Pick<
      MeetingTransaction,
      | "loadMeeting"
      | "loadGroup"
      | "loadSeries"
      | "seriesMeetings"
      | "loadResources"
    > {
  conflicts: MeetingResourceBookings["conflicts"];
}
type CheckInput = MeetingsCheckResourcesQuery["input"];

/** Times of a new meeting or series. */
function newPeriods({ rule, ...input }: CheckInput, now: Date) {
  return rule
    ? upcomingMeetings({ rule, title: "", location: "" }, now)
    : [meetingPeriod(input)];
}

/** Times after a change, and the meetings whose own bookings do not count. */
async function changedPeriods(
  actor: MeetingActor,
  input: CheckInput & { meetingId: string },
  port: MeetingChecks,
) {
  const { meeting } = await loadEditable(actor, port, input.meetingId);
  if (input.scope === "single")
    return {
      periods: [meetingPeriod(input)],
      own: [meeting.id],
      booked: meeting.resourceIds,
    };
  const now = port.now();
  const series = await loadSeriesOf(port, meeting, now);
  const { next, move } = movedSeries(series, meeting, input, now);
  const meetings = await port.seriesMeetings(series.id);
  const { changed, added } = planSeries(next, meetings, now, move);
  const after = new Map(
    [...meetings, ...changed].map((item) => [item.id, item]),
  );
  const following = [...after.values()].filter(({ archived }) => !archived);
  return {
    periods: [...seriesSlots(following, [], now), ...added],
    own: meetings.filter(({ detached }) => !detached).map(({ id }) => id),
    booked: series.resourceIds,
  };
}

export async function checkMeetingResources(
  actor: MeetingActor,
  query: MeetingsCheckResourcesQuery,
  port: MeetingChecks,
) {
  const { input } = parseInput(meetingsCheckResourcesQuery, query);
  const { meetingId } = input;
  const { periods, own, booked } = meetingId
    ? await changedPeriods(actor, { ...input, meetingId }, port)
    : { periods: newPeriods(input, port.now()), own: [], booked: [] };
  const conflicts = await port.conflicts(
    await chosenResources(actor, port, input.resourceIds, booked),
    periods,
    own,
  );
  return conflicts.map(({ resourceId, startsAt, endsAt }) => ({
    resourceId,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  }));
}
