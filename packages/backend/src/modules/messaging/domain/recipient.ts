import type { fillTemplate } from "./template.js";

type Fields = Parameters<typeof fillTemplate>[1];

/** Somebody the actor may address, with the fields the actor may see. */
export type Recipient = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  fields: Fields;
};

const germanDay = (day: string) => day.split("-").reverse().join(".");

/** What templates may name; the fields of the person keep their own names. */
export const recipientFields = ({
  firstName,
  lastName,
  email,
  fields,
}: Recipient): Fields => ({
  ...fields,
  Vorname: firstName,
  Nachname: lastName,
  Email: email,
  Telefon: fields.phone,
  Anschrift: fields.address,
  Geburtsdatum: fields.birthDate && germanDay(fields.birthDate),
});

/** The address as lines of an envelope: "Weg 1, 12345 Ort" has two. */
export const addressLines = (address: string | null | undefined) =>
  (address ?? "")
    .split(/[\n,]/u)
    .map((line) => line.trim())
    .filter(Boolean);
