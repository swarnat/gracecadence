import { expect, it } from "vitest";
import type { MemberPeriod } from "../domain/membership.js";
import { enrollMember } from "./enroll-member.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const role = uuid(3);
const date = (value: string) => new Date(value + "T00:00:00.000Z");

/** State changes of the last call. */
const announced: string[][] = [];

async function enroll(
  existing: [from: string, to: string | null, state: MemberPeriod["state"]][],
) {
  let next = 0;
  let periods: MemberPeriod[] = existing.map(([from, to, state]) => ({
    id: String(next++),
    roleId: "old",
    state,
    validFrom: date(from),
    validTo: to ? date(to) : null,
  }));
  announced.length = 0;
  await enrollMember(
    {
      name: "memberships.enroll.v1",
      groupId: uuid(1),
      personId: uuid(2),
      roleId: role,
      validFrom: "2027-05-01",
    },
    {
      periods: () => Promise.resolve([...periods]),
      archivePeriod(id) {
        periods = periods.filter((period) => period.id !== id);
        return Promise.resolve();
      },
      endPeriod(id, validTo) {
        periods = periods.map((period) =>
          period.id === id ? { ...period, validTo } : period,
        );
        return Promise.resolve();
      },
      announceState: ({ from, to, effectiveOn }) => {
        announced.push([from, to, effectiveOn]);
        return Promise.resolve();
      },
      create(_groupId, { roleId, state, validFrom, validTo }) {
        periods.push({
          id: String(next++),
          roleId,
          state,
          validFrom,
          validTo,
        });
        return Promise.resolve();
      },
    },
    date("2027-05-01"),
  );
  return periods.map(({ roleId, state, validFrom, validTo }) => ({
    roleId,
    state,
    validFrom,
    validTo,
  }));
}
const enrolled = {
  roleId: role,
  state: "ACTIVE",
  validFrom: date("2027-05-01"),
  validTo: null,
};

it("starts an open-ended membership", async () => {
  expect(await enroll([])).toEqual([enrolled]);
});

it("replaces a recorded leave, also one that starts later", async () => {
  expect(await enroll([["2027-05-01", null, "LEFT"]])).toEqual([enrolled]);
  expect(await enroll([["2027-07-10", null, "LEFT"]])).toEqual([enrolled]);
});

it("ends an earlier period and stops before a later active one", async () => {
  const later = ["2028-01-01", null, "ACTIVE"] as const;
  expect(
    await enroll([["2027-01-01", "2028-01-01", "LEFT"], [...later]]),
  ).toEqual([
    {
      roleId: "old",
      state: "LEFT",
      validFrom: date("2027-01-01"),
      validTo: date("2027-05-01"),
    },
    expect.objectContaining({ validFrom: date("2028-01-01") }),
    { ...enrolled, validTo: date("2028-01-01") },
  ]);
});

it("covers the time after a later active period that ends", async () => {
  expect(await enroll([["2027-06-01", "2027-07-01", "ACTIVE"]])).toEqual([
    {
      roleId: "old",
      state: "ACTIVE",
      validFrom: date("2027-06-01"),
      validTo: date("2027-07-01"),
    },
    { ...enrolled, validTo: date("2027-06-01") },
    { ...enrolled, validFrom: date("2027-07-01") },
  ]);
});

it("announces the new state once", async () => {
  await enroll([]);
  expect(announced).toEqual([["LEFT", "ACTIVE", "2027-05-01"]]);
  await enroll([["2027-04-01", null, "PENDING"]]);
  expect(announced).toEqual([["PENDING", "ACTIVE", "2027-05-01"]]);
  await enroll([["2027-04-01", null, "ACTIVE"]]);
  expect(announced).toEqual([]);
});
