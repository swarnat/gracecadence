import { describe, expect, it } from "vitest";
import { shortenGuests } from "./shorten-guests.js";

describe("shortening guests", () => {
  const run = async (lastName: string) => {
    const reduced: string[] = [];
    const personId = "00000000-0000-4000-8000-000000000001";
    await shortenGuests(
      {
        name: "people.shorten-guests.v1",
        personIds: [personId, personId],
      },
      {
        findGuests: (ids) =>
          Promise.resolve(ids.map((id) => ({ id, lastName }))),
        reduce: (_, name) => {
          reduced.push(name);
          return Promise.resolve();
        },
      },
    );
    return reduced;
  };

  it("keeps the initial of the last name", async () => {
    expect(await run("Muster")).toEqual(["M."]);
    expect(await run(" Öztürk")).toEqual(["Ö."]);
    expect(await run("M.")).toEqual(["M."]);
  });
});
