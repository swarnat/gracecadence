import { expect, it } from "vitest";
import type { MemberPeriod } from "../domain/membership.js";
import {
  announcingState,
  type MembershipStateChange,
} from "./state-changes.js";

type Span = [from: string, to: string | null, state: MemberPeriod["state"]];
const day = (value: string) => new Date(value + "T00:00:00.000Z");
const now = new Date("2027-05-10T10:00:00Z");

/** What is announced when the periods change. */
async function change(before: Span[], after: Span[]) {
  const announced: MembershipStateChange[] = [];
  let spans = before;
  const tx = {
    periods: () =>
      Promise.resolve(
        spans.map(([validFrom, validTo, state], id) => ({
          id: String(id),
          roleId: "role",
          state,
          validFrom: day(validFrom),
          validTo: validTo ? day(validTo) : null,
        })),
      ),
    announceState(event: MembershipStateChange) {
      announced.push(event);
      return Promise.resolve();
    },
  };
  await announcingState(tx, { groupId: "g", personId: "p", now }, () => {
    spans = after;
    return Promise.resolve();
  });
  return announced.map((event) => [event.from, event.to, event.effectiveOn]);
}

it("announces a new state from its first day", async () => {
  expect(
    await change(
      [["2027-01-01", null, "PENDING"]],
      [
        ["2027-01-01", "2027-06-01", "PENDING"],
        ["2027-06-01", null, "ACTIVE"],
      ],
    ),
  ).toEqual([["PENDING", "ACTIVE", "2027-06-01"]]);
});

it("counts an ended membership as left", async () => {
  expect(
    await change(
      [["2027-01-01", null, "ACTIVE"]],
      [["2027-01-01", "2027-05-10", "ACTIVE"]],
    ),
  ).toEqual([["ACTIVE", "LEFT", "2027-05-10"]]);
});

it("announces nothing for the same state or for a closed past", async () => {
  expect(
    await change(
      [["2027-01-01", null, "ACTIVE"]],
      [
        ["2027-01-01", "2027-05-10", "ACTIVE"],
        ["2027-05-10", null, "ACTIVE"],
      ],
    ),
  ).toEqual([]);
  expect(await change([], [["2020-01-01", "2021-01-01", "ACTIVE"]])).toEqual(
    [],
  );
});

it("announces the end and what follows a bounded membership", async () => {
  expect(await change([], [["2027-06-01", "2027-06-10", "ACTIVE"]])).toEqual([
    ["LEFT", "ACTIVE", "2027-06-01"],
    ["ACTIVE", "LEFT", "2027-06-10"],
  ]);
  expect(
    await change(
      [["2027-06-01", "2027-06-10", "ACTIVE"]],
      [["2027-05-10", "2027-06-10", "ACTIVE"]],
    ),
  ).toEqual([["LEFT", "ACTIVE", "2027-05-10"]]);
});
