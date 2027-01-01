import { expect, it } from "vitest";
import type { MemberPeriod } from "../domain/membership.js";
import { withdrawMember } from "./withdraw-member.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const guest = uuid(3);
const date = (value: string) => new Date(value + "T00:00:00.000Z");

/** The ended and archived periods by their position in `existing`. */
async function withdraw(
  existing: [
    from: string,
    to: string | null,
    state?: MemberPeriod["state"],
    roleId?: string,
  ][],
) {
  const ended: string[] = [];
  const archived: string[] = [];
  await withdrawMember(
    {
      name: "memberships.withdraw.v1",
      groupId: uuid(1),
      personId: uuid(2),
      roleIds: [guest],
      endsOn: "2027-05-01",
    },
    {
      periods: () =>
        Promise.resolve(
          existing.map(([from, to, state = "ACTIVE", roleId = guest], id) => ({
            id: String(id),
            roleId,
            state,
            validFrom: date(from),
            validTo: to ? date(to) : null,
          })),
        ),
      archivePeriod(id) {
        archived.push(id);
        return Promise.resolve();
      },
      endPeriod(id, at) {
        expect(at).toEqual(date("2027-05-01"));
        ended.push(id);
        return Promise.resolve();
      },
      // The periods of this port never change, so there is nothing to announce.
      announceState: () => Promise.reject(new Error("Nothing changes")),
      create: () => Promise.reject(new Error("Nothing starts")),
    },
    date("2027-05-01"),
  );
  return { ended, archived };
}

it("ends the running membership and drops later ones", async () => {
  expect(
    await withdraw([
      ["2027-01-01", "2027-05-01"],
      ["2027-04-01", null],
      ["2027-05-01", null],
      ["2027-07-01", "2027-08-01", "PENDING"],
    ]),
  ).toEqual({ ended: ["1"], archived: ["2", "3"] });
});

it("keeps a recorded leave and memberships with other roles", async () => {
  expect(
    await withdraw([
      ["2027-04-01", null, "LEFT"],
      ["2027-04-01", null, "ACTIVE", uuid(4)],
    ]),
  ).toEqual({ ended: [], archived: [] });
});
