import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { expect, it, vi } from "vitest";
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
function harness(attempts: ReturnType<typeof attempt>[]) {
  const update = vi.fn().mockResolvedValue({});
  const positionUpdate = vi.fn().mockResolvedValue({});
  const swapUpdate = vi.fn().mockResolvedValue({ count: 0 });
  const tx = {
    assignmentAttempt: {
      findMany: vi.fn().mockResolvedValue(attempts),
      update,
    },
    position: { update: positionUpdate },
    swapRequest: { updateMany: swapUpdate },
  } as unknown as Prisma.TransactionClient;
  const enqueue = vi.fn<Mail["enqueue"]>().mockResolvedValue(undefined);
  return { tx, mail: { enqueue }, enqueue, update };
}

it("cancels every position but sends one notice per person and event with every service name", async () => {
  const h = harness([
    attempt("b", "event", "Sound"),
    attempt("a", "event", "Welcome"),
  ]);
  expect(await cancelAssignments(h.tx, h.mail, {}, now)).toEqual(["person"]);
  expect(h.update).toHaveBeenCalledTimes(2);
  expect(h.enqueue).toHaveBeenCalledTimes(1);
  const [call] = h.enqueue.mock.calls;
  assert(call);
  const [key, message] = call;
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
  expect(h.enqueue).toHaveBeenCalledTimes(2);
  expect(h.enqueue).toHaveBeenCalledWith(
    "service-canceled:a",
    expect.objectContaining({ subject: "Dienst abgesagt: Sound" }),
  );
  expect(h.enqueue).toHaveBeenCalledWith(
    "service-canceled:b",
    expect.objectContaining({ subject: "Dienst abgesagt: Welcome" }),
  );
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
    const [call] = h.enqueue.mock.calls;
    assert(call);
    keys.push(call[0]);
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
  expect(h.update).toHaveBeenCalledTimes(3);
  expect(h.enqueue).not.toHaveBeenCalled();
});
