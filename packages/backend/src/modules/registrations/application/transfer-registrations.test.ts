import type { RegistrationState } from "@gemeinde/contracts/registrations";
import { expect, it } from "vitest";
import { transferRegistrations } from "./transfer-registrations.js";

const from = "11111111-1111-4111-8111-111111111111";
const to = "22222222-2222-4222-8222-222222222222";

async function transfer(
  rows: [
    id: string,
    offerId: string,
    personId: string,
    state: RegistrationState,
  ][],
) {
  const table = rows.map(([id, offerId, personId, state]) => ({
    id,
    offerId,
    personId,
    state,
  }));
  const change = (id: string, data: object) => {
    Object.assign(table.find((row) => row.id === id) ?? {}, data);
    return Promise.resolve();
  };
  await transferRegistrations(
    {
      name: "registrations.transfer-person.v1",
      fromPersonId: from,
      toPersonId: to,
    },
    {
      loadRegistrations: () =>
        Promise.resolve(table.map((row) => ({ ...row }))),
      moveRegistration: (id, personId) => change(id, { personId }),
      cancel: (id) => change(id, { state: "CANCELLED" }),
      moveSubmissions: () => Promise.resolve(),
    },
  );
  expect(table.every(({ personId }) => personId === to)).toBe(true);
  return Object.fromEntries(table.map(({ id, state }) => [id, state]));
}

it("moves registrations and keeps one per offer, a confirmed one first", async () => {
  expect(
    await transfer([
      ["kept", "camp", to, "WAITLISTED"],
      ["better", "camp", from, "CONFIRMED"],
      ["same", "course", from, "WAITLISTED"],
      ["own", "course", to, "WAITLISTED"],
      ["only", "trip", from, "REQUESTED"],
      ["old", "trip", to, "REJECTED"],
    ]),
  ).toEqual({
    kept: "CANCELLED",
    better: "CONFIRMED",
    same: "CANCELLED",
    own: "WAITLISTED",
    only: "REQUESTED",
    old: "REJECTED",
  });
});
