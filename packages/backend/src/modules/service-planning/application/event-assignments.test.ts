import { describe, expect, it } from "vitest";
import {
  reconcileEventAssignments,
  type EventAssignmentsTransaction,
} from "./event-assignments.js";

const eventId = "33333333-3333-4333-8333-333333333333";
const now = new Date("2027-01-10T12:00:00Z");
const pending = {
  id: "assignment",
  personId: "anna",
  positionId: "position",
  email: "anna@example.org",
  pending: true,
  requestedAt: new Date("2027-01-01T12:00:00Z"),
  expiresAt: new Date("2027-01-20T10:00:00Z"),
  reminderAt: new Date("2027-01-21T10:00:00Z"),
  remindedAt: null,
};
type Assignment = typeof pending;

function memory(assignments: Assignment[]) {
  const log: string[] = [];
  const tx: EventAssignmentsTransaction = {
    activeAssignments: () => Promise.resolve(assignments),
    expire: (assignment) => {
      log.push("expire " + assignment.id);
      return Promise.resolve();
    },
    updateDeadline: (id, expiresAt) => {
      log.push(`deadline ${id} ${expiresAt.toISOString()}`);
      return Promise.resolve();
    },
    queueJob: (id, runAt, task) => {
      log.push(`${task} ${id} ${runAt.toISOString()}`);
      return Promise.resolve();
    },
  };
  return { tx, log };
}
const command = (startsAt: string) => ({
  name: "service-assignments.reconcile-event-schedule.v1" as const,
  eventId,
  startsAt: new Date(startsAt),
  now,
});

describe("reconcileEventAssignments", () => {
  it("moves the deadline and the pending reminder with a later event", async () => {
    const { tx, log } = memory([pending]);
    const effects = await reconcileEventAssignments(
      command("2027-01-25T10:00:00Z"),
      tx,
    );
    expect(log).toEqual([
      "deadline assignment 2027-01-25T10:00:00.000Z",
      "expire assignment 2027-01-25T10:00:00.000Z",
      "remind assignment 2027-01-21T10:00:00.000Z",
    ]);
    expect(effects).toEqual({
      changedPeople: ["anna"],
      recipients: [{ personId: "anna", email: "anna@example.org" }],
    });
  });

  it("expires a request whose new deadline has passed", async () => {
    const { tx, log } = memory([pending]);
    const effects = await reconcileEventAssignments(
      command("2027-01-09T10:00:00Z"),
      tx,
    );
    expect(log).toEqual(["expire assignment"]);
    expect(effects.recipients).toEqual([]);
  });

  it("leaves confirmed services alone and still notifies", async () => {
    const { tx, log } = memory([{ ...pending, pending: false }]);
    const effects = await reconcileEventAssignments(
      command("2027-01-25T10:00:00Z"),
      tx,
    );
    expect(log).toEqual([]);
    expect(effects.changedPeople).toEqual(["anna"]);
  });
});
