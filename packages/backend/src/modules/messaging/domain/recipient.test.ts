import { expect, it } from "vitest";
import { addressLines, recipientFields } from "./recipient.js";

it("offers German names for what the actor may see", () => {
  const anna = { id: "a", firstName: "Anna", lastName: "Neu", email: null };
  expect(
    recipientFields({
      ...anna,
      fields: { phone: "030 1", birthDate: "2001-02-03" },
    }),
  ).toMatchObject({
    Vorname: "Anna",
    Telefon: "030 1",
    Anschrift: undefined,
    Geburtsdatum: "03.02.2001",
  });
});

it("splits an address into lines", () => {
  expect(addressLines("Weg 1, 12345 Ort")).toEqual(["Weg 1", "12345 Ort"]);
  expect(addressLines("Weg 1\n\n12345 Ort ")).toEqual(["Weg 1", "12345 Ort"]);
  expect(addressLines(null)).toEqual([]);
});
