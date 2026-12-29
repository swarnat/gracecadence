import { describe, expect, it } from "vitest";
import { shortenGuests } from "./shorten-guests.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [guest, duplicate, older, known] = [uuid(1), uuid(2), uuid(3), uuid(4)];

describe("shortening guests", () => {
  const run = async (lastName: string) => {
    const reduced: string[][] = [];
    await shortenGuests(
      {
        name: "people.shorten-guests.v1",
        personIds: [guest, guest, known],
      },
      {
        findGuests: (ids) => Promise.resolve(ids.filter((id) => id !== known)),
        mergedInto: (ids) =>
          Promise.resolve(
            [
              [older, duplicate],
              [duplicate, guest],
            ].flatMap(([id = "", into = ""]) => (ids.includes(into) ? id : [])),
          ),
        lastName: () => Promise.resolve(lastName),
        reduce: (...change) => {
          reduced.push(change);
          return Promise.resolve();
        },
      },
    );
    return reduced;
  };

  it("keeps the initial of the last name", async () => {
    for (const [name, short] of [
      ["Muster", "M."],
      [" Öztürk", "Ö."],
      ["M.", "M."],
    ] as const)
      expect((await run(name)).at(-1)).toEqual([guest, short]);
  });

  it("includes duplicates merged in several steps", async () => {
    expect((await run("Muster")).map(([id]) => id)).toEqual([
      older,
      duplicate,
      guest,
    ]);
  });
});
