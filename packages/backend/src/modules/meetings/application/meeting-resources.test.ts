import type { Permission } from "@gemeinde/contracts/access";
import { describe, expect, it } from "vitest";
import type { MeetingActor, MeetingGroup } from "./capabilities.js";
import {
  checkMeetingResources,
  type MeetingChecks,
} from "./check-resources.js";
import { chosenResources } from "./meeting-resources.js";
import type { StoredMeeting, StoredSeries } from "./meetings.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const now = new Date("2027-01-06T12:00:00Z");
const [hall, bus] = [uuid(1), uuid(2)];
const group: MeetingGroup = {
  id: uuid(3),
  campusId: null,
  state: "ACTIVE",
  purpose: "TEAM",
};
const series: StoredSeries = {
  id: uuid(4),
  groupId: group.id,
  title: "Probe",
  location: "",
  resourceIds: [hall],
  rule: {
    frequency: "weekly",
    interval: 1,
    weekdays: [3],
    startDate: "2027-01-13",
    localTime: "18:00",
    durationMinutes: 120,
    count: 3,
  },
};
const meeting = (id: string, date: string): StoredMeeting => ({
  id,
  date,
  groupId: group.id,
  title: "Probe",
  location: "",
  startsAt: new Date(date + "T17:00:00Z"),
  endsAt: new Date(date + "T19:00:00Z"),
  eventId: null,
  seriesId: series.id,
  revision: 0,
  detached: false,
  archived: false,
  resourceIds: [hall],
});
const [first, detached, last] = [
  meeting(uuid(5), "2027-01-13"),
  { ...meeting(uuid(6), "2027-01-20"), detached: true },
  meeting(uuid(7), "2027-01-27"),
];
const actor = (...granted: Permission[]): MeetingActor => ({
  simulation: false,
  allows: (permission) => granted.includes(permission),
});
const code = (value: string): unknown =>
  expect.objectContaining({ code: value });
const loadResources = (ids: string[]) =>
  Promise.resolve(
    ids
      .filter((id) => id !== uuid(9))
      .map((id) => ({ id, campusId: uuid(8), approvalGroupId: null })),
  );

describe("chosenResources", () => {
  it("needs the right only for added resources", async () => {
    const choose = (who: MeetingActor, wanted: string[] | undefined) =>
      chosenResources(who, { loadResources }, wanted, [hall]);
    const leader = actor("meeting.edit");
    expect(await choose(leader, undefined)).toEqual([hall]);
    expect(await choose(leader, [])).toEqual([]);
    expect(await choose(leader, [hall, hall])).toEqual([hall]);
    await expect(choose(leader, [hall, bus])).rejects.toEqual(
      code("forbidden"),
    );
    const booker = actor("resource.book");
    expect(await choose(booker, [bus])).toEqual([bus]);
    await expect(choose(booker, [uuid(9)])).rejects.toEqual(code("not_found"));
  });
});

describe("checkMeetingResources", () => {
  type Asked = { periods: string[]; except: string[] };
  function checks(asked: Asked[]): MeetingChecks {
    return {
      now: () => now,
      loadMeeting: () => Promise.resolve(first),
      loadGroup: () => Promise.resolve(group),
      loadSeries: () => Promise.resolve(series),
      seriesMeetings: () => Promise.resolve([first, detached, last]),
      loadResources,
      conflicts: (ids, periods, except) => {
        const days = periods.map(({ startsAt }) => startsAt.toISOString());
        asked.push({ periods: days, except });
        const [period] = periods;
        return Promise.resolve(
          period ? ids.map((resourceId) => ({ resourceId, ...period })) : [],
        );
      },
    };
  }
  const check = (
    who: MeetingActor,
    asked: Asked[],
    extra: Record<string, unknown>,
  ) =>
    checkMeetingResources(
      who,
      {
        name: "meetings.check-resources.v1",
        input: {
          startsAt: "2027-01-14T17:00:00Z",
          endsAt: "2027-01-14T19:00:00Z",
          scope: "single",
          resourceIds: [hall],
          ...extra,
        },
      },
      checks(asked),
    );

  it("looks at every date of a new series", async () => {
    const asked: Asked[] = [];
    const found = await check(actor("resource.book"), asked, {
      rule: series.rule,
    });
    expect(asked[0]?.periods).toHaveLength(3);
    expect(found).toEqual([
      {
        resourceId: hall,
        startsAt: "2027-01-13T17:00:00.000Z",
        endsAt: "2027-01-13T19:00:00.000Z",
      },
    ]);
  });

  it("looks at the new dates of a moved series, apart from its own", async () => {
    const asked: Asked[] = [];
    const leader = actor("meeting.edit");
    await check(leader, asked, { meetingId: first.id, scope: "all" });
    expect(asked[0]).toEqual({
      periods: ["2027-01-14T17:00:00.000Z", "2027-01-28T17:00:00.000Z"],
      except: [first.id, last.id],
    });
    await check(leader, asked, { meetingId: first.id });
    expect(asked[1]?.except).toEqual([first.id]);
  });

  it("needs the rights for saving the meeting", async () => {
    await expect(check(actor("meeting.edit"), [], {})).rejects.toEqual(
      code("forbidden"),
    );
    await expect(
      check(actor("resource.book"), [], { meetingId: first.id }),
    ).rejects.toEqual(code("forbidden"));
  });
});
