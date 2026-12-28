import { describe, expect, it } from "vitest";
import { createGuests } from "./create-guests.js";

const guest = (firstName: string, child?: boolean) => ({
  firstName,
  lastName: "Gast",
  email: null,
  phone: null,
  birthDate: null,
  child,
});

describe("createGuests", () => {
  const run = async (people: ReturnType<typeof guest>[]) => {
    const relations: unknown[] = [];
    await createGuests(
      { name: "people.create-guests.v1", people },
      {
        guestStatus: () => Promise.resolve("guest"),
        create: ({ firstName }) => Promise.resolve(firstName),
        relate: (key) => Promise.resolve(relations.push(key)),
      },
    );
    return relations;
  };

  it("links only those named as children to the first person", async () => {
    expect(await run([guest("Eva"), guest("Ada", true), guest("Ben")])).toEqual(
      [{ sourceId: "Ada", targetId: "Eva", kind: "PARENT" }],
    );
  });

  it("links nobody to themselves", async () => {
    await expect(run([guest("Eva", true)])).rejects.toMatchObject({
      code: "invalid",
    });
  });
});
