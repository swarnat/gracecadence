import type { Permission } from "@gemeinde/contracts/access";
import type { MeetingInput } from "@gemeinde/contracts/meetings";
import { describe, expect, it } from "vitest";
import {
  archiveMeeting,
  createMeeting,
  extendMeetingSeries,
  updateMeeting,
  type MeetingTransaction,
  type StoredMeeting,
} from "./meetings.js";
import type {
  LinkedEvent,
  MeetingActor,
  MeetingGroup,
} from "./capabilities.js";
import {
  listCalendarMeetings,
  listMeetings,
  listPlannableGroups,
  type ListedMeeting,
} from "./meeting-queries.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const now = new Date("2027-01-06T12:00:00Z");
const group: MeetingGroup = {
  id: uuid(1),
  campusId: null,
  state: "ACTIVE",
  purpose: "TEAM",
};
const event: LinkedEvent = {
  id: uuid(2),
  title: "Vertraulicher Gottesdienst",
  eventGroupId: uuid(3),
  campusId: uuid(4),
};
const input: MeetingInput = {
  title: "Hauskreis",
  location: "",
  startsAt: "2027-01-13T17:00:00Z",
  endsAt: "2027-01-13T19:00:00Z",
  eventId: null,
};
const rule = {
  frequency: "weekly" as const,
  interval: 1,
  weekdays: [3],
  startDate: "2027-01-13",
  localTime: "18:00",
  durationMinutes: 120,
  count: 3,
};
const meeting: StoredMeeting = {
  ...input,
  id: uuid(5),
  groupId: group.id,
  startsAt: new Date(input.startsAt),
  endsAt: new Date(input.endsAt),
  revision: 2,
  seriesId: null,
  date: null,
  detached: false,
  archived: false,
  resourceIds: [],
};
const listed: ListedMeeting = {
  id: meeting.id,
  title: meeting.title,
  location: "",
  startsAt: meeting.startsAt,
  endsAt: meeting.endsAt,
  revision: 2,
  rule: null,
  detached: false,
  event,
  resources: [],
};

/** Holds the permissions for the group in `groupId` or globally. */
const actor = (
  granted: readonly Permission[],
  options: { groupId?: string; simulation?: boolean } = {},
): MeetingActor => ({
  simulation: options.simulation ?? false,
  allows: (permission, target) =>
    granted.includes(permission) &&
    (!options.groupId || !!target?.groupIds?.includes(options.groupId)),
});
const editor = actor(["meeting.edit"], { groupId: group.id });

function memory(
  overrides: Partial<MeetingTransaction> = {},
  loaded: MeetingGroup = group,
) {
  const calls: string[] = [];
  const log = (name: string) => () => {
    calls.push(name);
    return Promise.resolve();
  };
  const tx: MeetingTransaction = {
    loadGroup: (id) => Promise.resolve(id === loaded.id ? loaded : null),
    loadMeeting: () => Promise.resolve(meeting),
    loadEvent: () => Promise.resolve(event),
    create: async () => ({ id: (await log("create")(), meeting.id) }),
    change: log("change"),
    archive: log("archive"),
    createSeries: (groupId, series) =>
      Promise.resolve({ ...series, groupId, id: uuid(6) }),
    loadSeries: () => Promise.resolve(null),
    changeSeries: log("changeSeries"),
    endSeries: log("endSeries"),
    seriesMeetings: () => Promise.resolve([]),
    addToSeries: async () => ({ id: (await log("add")(), meeting.id) }),
    releaseSlots: () => Promise.resolve(),
    replaceInSeries: log("replace"),
    loadResources: () => Promise.resolve([]),
    bookResources: () => Promise.resolve(),
    releaseResources: () => Promise.resolve(),
    ...overrides,
  };
  return {
    calls,
    tx,
    port: {
      now: () => now,
      inTransaction: <T>(work: (tx: MeetingTransaction) => Promise<T>) =>
        work(tx),
    },
  };
}
const create = (extra: Partial<MeetingInput> = {}) => ({
  name: "meetings.create.v1" as const,
  groupId: group.id,
  input: { ...input, ...extra },
});
const update = (
  scope: "single" | "all",
  extra: Partial<MeetingInput> = {},
) => ({
  name: "meetings.update.v1" as const,
  meetingId: meeting.id,
  input: { ...input, ...extra, scope, revision: meeting.revision },
});
const code = (value: string): unknown =>
  expect.objectContaining({ code: value });

describe("createMeeting", () => {
  it("needs the right for this group and no simulation", async () => {
    const { port, calls } = memory();
    for (const denied of [
      actor([]),
      actor(["meeting.read"]),
      actor(["meeting.edit"], { groupId: uuid(9) }),
      actor(["meeting.edit"], { simulation: true }),
    ])
      await expect(createMeeting(denied, create(), port)).rejects.toEqual(
        code("forbidden"),
      );
    expect(calls).toEqual([]);
    await createMeeting(editor, create(), port);
    expect(calls).toEqual(["create"]);
  });

  it("plans a series and rejects one without a meeting ahead", async () => {
    const { port, calls } = memory();
    await createMeeting(editor, create({ rule }), port);
    expect(calls).toEqual(["add", "add", "add"]);
    for (const extra of [
      { rule: { ...rule, startDate: "2026-01-07" } },
      { rule, eventId: event.id },
      { endsAt: input.startsAt },
    ])
      await expect(createMeeting(editor, create(extra), port)).rejects.toEqual(
        code("invalid"),
      );
  });

  it.each([
    { state: "ENDED" as const },
    { state: "ARCHIVED" as const },
    { purpose: "USER" as const },
  ])("plans nothing for a group with %o", async (change) => {
    const loaded = { ...group, ...change };
    const { port, tx } = memory(
      {
        loadSeries: (id) =>
          Promise.resolve({
            ...input,
            rule,
            id,
            groupId: group.id,
            resourceIds: [],
          }),
      },
      loaded,
    );
    await expect(createMeeting(editor, create(), port)).rejects.toEqual(
      code("invalid"),
    );
    expect(await extendMeetingSeries(uuid(6), tx, now)).toEqual([]);
  });

  it("links only events that the actor may see", async () => {
    const { port } = memory();
    const linked = create({ eventId: event.id });
    await expect(createMeeting(editor, linked, port)).rejects.toEqual(
      code("not_found"),
    );
    const planner = actor(["meeting.edit", "event.read"]);
    await expect(createMeeting(planner, linked, port)).resolves.toEqual({
      id: meeting.id,
    });
  });
});

describe("updateMeeting and archiveMeeting", () => {
  it("keeps a link to a hidden event but sets no new one", async () => {
    const kept = memory({
      loadMeeting: () => Promise.resolve({ ...meeting, eventId: event.id }),
    });
    const command = update("single", { eventId: event.id });
    await updateMeeting(editor, command, kept.port);
    expect(kept.calls).toEqual(["change"]);
    await expect(updateMeeting(editor, command, memory().port)).rejects.toEqual(
      code("not_found"),
    );
  });

  it("changes a series only through an upcoming meeting that follows it", async () => {
    const inSeries = { ...meeting, seriesId: uuid(6), date: "2027-01-13" };
    const loadSeries = (id: string) =>
      Promise.resolve({
        ...input,
        rule,
        id,
        groupId: group.id,
        resourceIds: [],
      });
    for (const [stored, series] of [
      [meeting, loadSeries],
      [{ ...inSeries, startsAt: now }, loadSeries],
      [{ ...inSeries, detached: true }, loadSeries],
      [inSeries, () => Promise.resolve(null)],
    ] as const) {
      const { port, calls } = memory({
        loadMeeting: () => Promise.resolve(stored),
        loadSeries: series,
      });
      await expect(updateMeeting(editor, update("all"), port)).rejects.toEqual(
        code("conflict"),
      );
      expect(calls).toEqual([]);
    }
  });

  it("needs the right for the group of the meeting", async () => {
    const { port, calls } = memory();
    const other = actor(["meeting.edit"], { groupId: uuid(9) });
    const archive = {
      name: "meetings.archive.v1" as const,
      meetingId: meeting.id,
      scope: "single" as const,
    };
    await expect(updateMeeting(other, update("single"), port)).rejects.toEqual(
      code("forbidden"),
    );
    await expect(archiveMeeting(other, archive, port)).rejects.toEqual(
      code("forbidden"),
    );
    expect(calls).toEqual([]);
  });
});

describe("listMeetings", () => {
  const query = {
    name: "meetings.list.v1" as const,
    groupId: group.id,
    filter: { period: "upcoming" as const, page: 1 },
  };
  const reads = (isMember: boolean) => ({
    loadGroup: () => Promise.resolve({ ...group, isMember }),
    listMeetings: () => Promise.resolve([listed]),
  });

  it("shows meetings to members and right holders only", async () => {
    const list = (reader: MeetingActor, isMember: boolean) =>
      listMeetings(reader, query, reads(isMember));
    const elsewhere = actor(["meeting.read"], { groupId: uuid(9) });
    expect(await list(elsewhere, false)).toEqual({
      canRead: false,
      canEdit: false,
      meetings: [],
      hasMore: false,
    });
    expect(await list(actor([]), true)).toMatchObject({
      canRead: true,
      canEdit: false,
      meetings: [{ id: meeting.id }],
    });
    expect(await list(editor, false)).toMatchObject({
      canRead: true,
      canEdit: true,
    });
  });

  it("offers no meetings for groups that only hand out rights", async () => {
    const port = {
      ...reads(true),
      loadGroup: () =>
        Promise.resolve({ ...group, purpose: "USER" as const, isMember: true }),
    };
    expect(await listMeetings(editor, query, port)).toEqual({
      canRead: false,
      canEdit: false,
      meetings: [],
      hasMore: false,
    });
  });

  it("hides the title of an event that the reader may not see", async () => {
    const hidden = await listMeetings(actor([]), query, reads(true));
    expect(hidden.meetings[0]?.event).toEqual({ id: event.id, title: null });
    const seen = await listMeetings(
      actor(["calendar.read"]),
      query,
      reads(true),
    );
    expect(seen.meetings[0]?.event?.title).toBe(event.title);
  });

  it("marks own groups in the calendar and drops hidden ones", async () => {
    const calendar = (reader: MeetingActor, isMember: boolean) =>
      listCalendarMeetings(
        reader,
        {
          name: "meetings.list-calendar.v1",
          filter: { from: "2027-01-01T00:00:00Z", to: "2027-02-01T00:00:00Z" },
        },
        {
          listCalendar: () =>
            Promise.resolve([
              { ...listed, group: { ...group, name: "Hauskreis", isMember } },
            ]),
        },
      );
    expect(await calendar(actor([]), false)).toEqual([]);
    expect(await calendar(actor([]), true)).toMatchObject([
      {
        group: { id: group.id, name: "Hauskreis" },
        isMember: true,
        canEdit: false,
        event: { title: null },
      },
    ]);
    expect(await calendar(editor, false)).toMatchObject([
      { isMember: false, canEdit: true },
    ]);
  });

  it("offers running groups in reach of the right to plan", async () => {
    const groups = [
      { ...group, name: "Hauskreis" },
      { ...group, name: "Beendet", state: "ENDED" as const },
      { ...group, name: "Rechte", purpose: "USER" as const },
    ];
    const port = { listGroups: () => Promise.resolve(groups) };
    expect(await listPlannableGroups(editor, port)).toEqual([
      { id: group.id, name: "Hauskreis" },
    ]);
    expect(await listPlannableGroups(actor(["meeting.read"]), port)).toEqual(
      [],
    );
  });
});
