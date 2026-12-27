import type { RegistrationState } from "@gemeinde/contracts/registrations";
import { expect, it } from "vitest";
import { transferRegistrations } from "./transfer-registrations.js";

const from = "11111111-1111-4111-8111-111111111111";
const to = "22222222-2222-4222-8222-222222222222";
type Row = {
  id: string;
  offerId: string;
  bundleId?: string;
  personId: string;
  state: RegistrationState;
};

async function transfer(rows: Row[]) {
  const table = rows.map((row) => ({ bundleId: row.id, ...row }));
  const change = (id: string, data: Partial<Row>) => {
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
      saveState: (id, state) => change(id, { state }),
      moveSubmissions: () => Promise.resolve(),
    },
  );
  return Object.fromEntries(
    table.map(({ id, personId, state }) => [id, [personId, state]]),
  );
}

it("moves registrations and keeps one per offer, a confirmed one first", async () => {
  expect(
    await transfer([
      { id: "kept", offerId: "camp", personId: to, state: "WAITLISTED" },
      { id: "better", offerId: "camp", personId: from, state: "CONFIRMED" },
      { id: "same", offerId: "course", personId: from, state: "WAITLISTED" },
      { id: "own", offerId: "course", personId: to, state: "WAITLISTED" },
      { id: "only", offerId: "trip", personId: from, state: "REQUESTED" },
      { id: "old", offerId: "trip", personId: to, state: "REJECTED" },
    ]),
  ).toEqual({
    kept: [to, "CANCELLED"],
    better: [to, "CONFIRMED"],
    same: [to, "CANCELLED"],
    own: [to, "WAITLISTED"],
    only: [to, "REQUESTED"],
    old: [to, "REJECTED"],
  });
});

it("keeps each person once in a submission and the better state", async () => {
  const camp = { offerId: "camp", bundleId: "both" };
  expect(
    await transfer([
      { ...camp, id: "moved", personId: from, state: "CONFIRMED" },
      { ...camp, id: "stays", personId: to, state: "CANCELLED" },
    ]),
  ).toEqual({ moved: [from, "CANCELLED"], stays: [to, "CONFIRMED"] });
});
