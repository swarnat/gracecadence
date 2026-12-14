import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { expect, it } from "vitest";
import type { Mail } from "../../mail";
import { cancelAssignments } from "./event-assignment-reconciliation";

const now = new Date("2030-01-01T10:00:00Z");
function attempt(id: string, eventId = "event", service = id) {
  return {
    id,
    personId: "person",
    positionId: "position-" + id,
    person: { email: "person@example.test", archivedAt: null },
    position: {
      eventId,
      service: { name: service },
      event: {
        id: eventId,
        appointment: {
          title: "Sunday " + eventId,
          startsAt: new Date("2030-01-02T10:00:00Z"),
        },
      },
    },
  };
}
type Update = { where: { id: string }; data: { state: string } };
type Notice = Parameters<Mail["enqueue"]>;

/** In-memory store that keeps the resulting state instead of call counts. */
function harness(attempts: ReturnType<typeof attempt>[]) {
  const attemptStates = new Map<string, string>();
  const positionStates = new Map<string, string>();
  const outbox: Notice[] = [];
  const record =
    (states: Map<string, string>) =>
    ({ where, data }: Update) => {
      states.set(where.id, data.state);
      return Promise.resolve({});
    };
  const tx = {
    assignmentAttempt: {
      findMany: () => Promise.resolve(attempts),
      update: record(attemptStates),
    },
    position: { update: record(positionStates) },
    swapRequest: { updateMany: () => Promise.resolve({ count: 0 }) },
  } as unknown as Prisma.TransactionClient;
  const mail = {
    enqueue: (...notice: Notice) => {
      outbox.push(notice);
      return Promise.resolve();
    },
  };
  return { tx, mail, attemptStates, positionStates, outbox };
}

it("cancels every position but sends one notice per person and event with every service name", async () => {
  const h = harness([
    attempt("b", "event", "Sound"),
    attempt("a", "event", "Welcome"),
  ]);
  expect(await cancelAssignments(h.tx, h.mail, {}, now)).toEqual(["person"]);
  expect(Object.fromEntries(h.attemptStates)).toEqual({
    a: "CANCELED",
    b: "CANCELED",
  });
  expect(Object.fromEntries(h.positionStates)).toEqual({
    "position-a": "OPEN",
    "position-b": "OPEN",
  });
  expect(h.outbox).toHaveLength(1);
  const [notice] = h.outbox;
  assert(notice);
  const [key, message] = notice;
  expect(key).toBe("service-canceled:a:b");
  expect(message).toMatchObject({
    to: "person@example.test",
    recipientId: "person",
  });
  expect(message.subject).toContain("Sound");
  expect(message.subject).toContain("Welcome");
  expect(message.text).toContain("Sound");
  expect(message.text).toContain("Welcome");
});

it("keeps separate events separate and preserves the single-service subject and key", async () => {
  const h = harness([
    attempt("a", "first", "Sound"),
    attempt("b", "second", "Welcome"),
  ]);
  await cancelAssignments(h.tx, h.mail, {}, now);
  expect(
    h.outbox.map(([key, message]) => [key, message.subject]).sort(),
  ).toEqual([
    ["service-canceled:a", "Dienst abgesagt: Sound"],
    ["service-canceled:b", "Dienst abgesagt: Welcome"],
  ]);
});

it("uses a stable attempt-set key without suppressing a later cancellation", async () => {
  const keys: string[] = [];
  for (const ids of [
    ["a", "b"],
    ["b", "a"],
    ["c", "d"],
  ]) {
    const h = harness(ids.map((id) => attempt(id)));
    await cancelAssignments(h.tx, h.mail, {}, now);
    const [notice] = h.outbox;
    assert(notice);
    keys.push(notice[0]);
  }
  expect(keys[0]).toBe(keys[1]);
  expect(keys[2]).not.toBe(keys[0]);
});

it("still cancels archived, addressless and past assignments without emailing them", async () => {
  const archived = attempt("archived");
  Object.assign(archived.person, { archivedAt: now });
  const addressless = attempt("addressless");
  Object.assign(addressless.person, { email: null });
  const past = attempt("past");
  past.position.event.appointment.startsAt = now;
  const h = harness([archived, addressless, past]);
  expect(await cancelAssignments(h.tx, h.mail, {}, now)).toEqual(["person"]);
  expect([...h.attemptStates.values()]).toEqual([
    "CANCELED",
    "CANCELED",
    "CANCELED",
  ]);
  expect(h.outbox).toEqual([]);
});
