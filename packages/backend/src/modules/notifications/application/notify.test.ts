import type {
  NotificationMail,
  NotificationSubject,
} from "@gemeinde/contracts/notifications";
import { describe, expect, it, vi } from "vitest";
import { mailNotification, notify, sendDigests } from "./notify.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [post, other, anna, ben] = [1, 2, 3, 4].map(uuid) as [
  string,
  string,
  string,
  string,
];
const monday = new Date("2027-01-04T06:00:00Z");
const tuesday = new Date("2027-01-05T06:00:00Z");
const subject = (id: string): NotificationSubject => ({
  id,
  title: "Probe " + id.at(-1),
  detail: "Musik",
  path: "/beitraege/" + id,
});

type Row = {
  id: string;
  personId: string;
  category: "POST" | "SERVICE";
  subjectId: string;
  version: number;
  createdAt: Date;
  readAt: Date | null;
  mailedAt: Date | null;
};

/** Notifications in memory; `hidden` lists records nobody may read. */
function memory({
  now = tuesday,
  mail = "DAILY",
  push = false,
  hidden = [],
}: {
  now?: Date;
  mail?: NotificationMail | null;
  push?: boolean;
  hidden?: string[];
} = {}) {
  const rows: Row[] = [];
  const sent: { personId: string; titles: string[] }[] = [];
  const delivered: string[] = [];
  const pushed: string[] = [];
  const row = (id: string) => rows.find((entry) => entry.id === id);
  const port = {
    now: () => now,
    recipients: (_: string, personIds: readonly string[]) =>
      Promise.resolve(personIds.map((personId) => ({ personId, mail, push }))),
    known: (_: string, subjectId: string) =>
      Promise.resolve(rows.filter((entry) => entry.subjectId === subjectId)),
    create(
      input: Pick<Row, "personId" | "category" | "subjectId" | "version">,
    ) {
      const created = {
        ...input,
        id: "n" + String(rows.length + 1),
        createdAt: now,
        readAt: null,
        mailedAt: null,
      };
      rows.push(created);
      return Promise.resolve(created);
    },
    renew(id: string, version: number) {
      Object.assign(row(id) ?? {}, { version, readAt: null, mailedAt: null });
      return Promise.resolve();
    },
    queueMail(id: string) {
      delivered.push(id);
      return Promise.resolve();
    },
    queuePush(id: string) {
      pushed.push(id);
      return Promise.resolve();
    },
    describe: (_: string, __: string, ids: readonly string[]) =>
      Promise.resolve(ids.filter((id) => !hidden.includes(id)).map(subject)),
    pending: (personId: string) =>
      Promise.resolve(
        rows
          .filter(
            (entry) =>
              entry.personId === personId && !entry.readAt && !entry.mailedAt,
          )
          .map((entry) => ({ ...entry, mail })),
      ),
    send(
      personId: string,
      notifications: readonly { subject: NotificationSubject }[],
    ) {
      const titles = notifications.map(({ subject: { title } }) => title);
      sent.push({ personId, titles });
      return Promise.resolve();
    },
    markMailed(ids: readonly string[], at: Date) {
      for (const id of ids) Object.assign(row(id) ?? {}, { mailedAt: at });
      return Promise.resolve();
    },
    ownerOf: (id: string) => Promise.resolve(row(id) ?? null),
    peopleWithPending: () =>
      Promise.resolve([...new Set(rows.map(({ personId }) => personId))]),
    removeBefore: vi.fn(() => Promise.resolve()),
    failed: vi.fn(),
  };
  const runs = {
    ...port,
    inTransaction: <T>(work: (tx: typeof port) => Promise<T>) => work(port),
  };
  return { rows, sent, delivered, port: runs };
}
const tell = (
  { port }: ReturnType<typeof memory>,
  version = 1,
  personIds = [anna, ben],
  subjectId = post,
) => notify({ category: "POST", subjectId, version, personIds }, port);

describe("notifications", () => {
  it("tells everybody once about each version", async () => {
    const store = memory();
    await tell(store);
    await tell(store);
    expect(store.rows).toHaveLength(2);
    Object.assign(store.rows[0] ?? {}, { readAt: monday, mailedAt: monday });
    await tell(store, 2);
    expect(store.rows).toHaveLength(2);
    expect(store.rows[0]).toMatchObject({
      version: 2,
      readAt: null,
      mailedAt: null,
    });
    // Waits for the overview.
    expect(store.delivered).toEqual([]);
  });

  it("collects everything new in one mail a day", async () => {
    const store = memory();
    await tell(store);
    await tell(store, 1, [anna], other);
    await sendDigests(store.port);
    expect(store.sent).toEqual([
      {
        personId: anna,
        titles: ["Probe 1", "Probe 2"],
      },
      { personId: ben, titles: ["Probe 1"] },
    ]);
    await sendDigests(store.port);
    expect(store.sent).toHaveLength(2);
  });

  it("waits for Monday if somebody wants a weekly overview", async () => {
    const store = memory({ mail: "WEEKLY" });
    await tell(store, 1, [anna]);
    await sendDigests(store.port);
    expect(store.sent).toEqual([]);
    const nextWeek = {
      ...store.port,
      now: () => new Date("2027-01-11T06:00Z"),
    };
    await sendDigests(nextWeek);
    expect(store.sent).toHaveLength(1);
  });

  it("mails nothing that was read, withdrawn or declined", async () => {
    const read = memory();
    await tell(read, 1, [anna]);
    Object.assign(read.rows[0] ?? {}, { readAt: monday });
    const withdrawn = memory({ hidden: [post] });
    await tell(withdrawn, 1, [anna]);
    const declined = memory({ mail: "NEVER" });
    await tell(declined, 1, [anna]);
    for (const { port, sent } of [read, withdrawn, declined]) {
      await sendDigests(port);
      expect(sent).toEqual([]);
    }
  });

  it("mails a single notification at once if somebody wants that", async () => {
    const store = memory({ mail: "IMMEDIATE" });
    await tell(store, 1, [anna]);
    expect(store.delivered).toEqual(["n1"]);
    await mailNotification("n1", store.port);
    await mailNotification("n1", store.port);
    expect(store.sent).toEqual([{ personId: anna, titles: ["Probe 1"] }]);
  });

  it("keeps sending when one mail fails", async () => {
    const store = memory();
    await tell(store);
    const inTransaction: typeof store.port.inTransaction = (work) =>
      work({
        ...store.port,
        send: (personId, ...rest) =>
          personId === anna
            ? Promise.reject(new Error("x"))
            : store.port.send(personId, ...rest),
      });
    await sendDigests({ ...store.port, inTransaction });
    expect(store.port.failed).toHaveBeenCalledOnce();
    expect(store.sent.map(({ personId }) => personId)).toEqual([ben]);
  });
});
