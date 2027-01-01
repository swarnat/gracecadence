import { expect, it } from "vitest";
import { missingFields } from "./template.js";

it("names each placeholder that stays empty once", () => {
  expect(
    missingFields(
      ["Hallo {{Vorname}}", "{{Telefon}} {{ telefon }} {{{Telefon}}}"],
      {
        Vorname: "Anna",
        Telefon: null,
      },
    ),
  ).toEqual(["Telefon", "telefon"]);
});
