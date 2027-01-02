import type { OfferField } from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import {
  listOfferFields,
  replaceOfferFields,
  type OfferFieldTransaction,
} from "./offer-fields.js";
import type { OfferableGroup } from "./offers.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const offerId = uuid(1);
const camp: OfferableGroup = {
  id: uuid(2),
  campusId: null,
  state: "ACTIVE",
  purpose: "OFFER",
  roleIds: [],
  offer: { id: offerId, revision: 3, startsOn: "2027-07-10" },
};
const food: OfferField = {
  id: uuid(3),
  label: "Essen",
  kind: "CHOICE",
  required: true,
  level: 3,
  options: ["normal", "vegetarisch"],
  archived: false,
};
const allergies: OfferField = {
  ...food,
  id: uuid(4),
  label: "Allergien",
  kind: "NOTE",
  required: false,
  level: 5,
  options: [],
};

const actor = (reached: number, simulation = false) => ({
  simulation,
  allows: (
    permission: string,
    scope?: { groupIds: string[] },
    level: number = 4,
  ) =>
    permission === "registration.manage" &&
    !!scope?.groupIds.includes(camp.id) &&
    reached >= level,
});
const manager = actor(4);
const administrator = actor(5);

function memory(stored: OfferField[] = [], group = camp) {
  let fields = stored;
  const tx: OfferFieldTransaction = {
    loadGroupOfOffer: (id) => Promise.resolve(id === offerId ? group : null),
    loadFields: () => Promise.resolve(fields),
    saveFields(_id, saved) {
      fields = saved;
      return Promise.resolve({ revision: 4, fields });
    },
  };
  return {
    ...tx,
    inTransaction: <T>(work: (tx: OfferFieldTransaction) => Promise<T>) =>
      work(tx),
  };
}
const replace = (fields: OfferField[], revision = 3) =>
  ({
    name: "offer-fields.replace.v1",
    offerId,
    input: { revision, fields },
  }) as const;
const list = (id = offerId) =>
  ({ name: "offer-fields.list.v1", offerId: id }) as const;
const code = (value: string) =>
  expect.objectContaining({ code: value }) as Error;

describe("offer fields", () => {
  it("keeps the given order and archives fields that are left out", async () => {
    const port = memory();
    await replaceOfferFields(manager, replace([allergies, food]), port);
    await replaceOfferFields(manager, replace([food]), port);
    await expect(listOfferFields(manager, list(), port)).resolves.toEqual({
      revision: 3,
      fields: [food, { ...allergies, archived: true }],
    });
  });

  it("needs the right for the group, also for reading", async () => {
    const port = memory([food]);
    for (const refused of [actor(3), actor(5, true)])
      await expect(
        replaceOfferFields(refused, replace([]), port),
      ).rejects.toThrow(code("forbidden"));
    await expect(listOfferFields(actor(3), list(), port)).rejects.toThrow(
      code("forbidden"),
    );
    await expect(listOfferFields(manager, list(uuid(9)), port)).rejects.toThrow(
      code("not_found"),
    );
  });

  it("lets only somebody of the previous level lower it", async () => {
    const lowered = replace([{ ...allergies, level: 4 }]);
    await expect(
      replaceOfferFields(manager, lowered, memory([allergies])),
    ).rejects.toThrow(code("forbidden"));
    await replaceOfferFields(administrator, lowered, memory([allergies]));
    // Raising a level and other changes stay possible.
    await replaceOfferFields(
      manager,
      replace([
        { ...food, level: 5 },
        { ...allergies, required: true },
      ]),
      memory([food, allergies]),
    );
  });

  it("refuses levels nobody could rely on", async () => {
    for (const level of [2, 6])
      await expect(
        replaceOfferFields(manager, replace([{ ...food, level }]), memory()),
      ).rejects.toThrow(code("invalid"));
  });

  it("refuses an outdated revision, a new kind and an archived group", async () => {
    const port = memory([food]);
    await expect(
      replaceOfferFields(manager, replace([food], 2), port),
    ).rejects.toThrow(code("conflict"));
    await expect(
      replaceOfferFields(
        manager,
        replace([{ ...food, kind: "TEXT", options: [] }]),
        port,
      ),
    ).rejects.toThrow("Datentyp");
    await expect(
      replaceOfferFields(
        manager,
        replace([food]),
        memory([], { ...camp, state: "ARCHIVED" }),
      ),
    ).rejects.toThrow("archiviert");
  });
});
