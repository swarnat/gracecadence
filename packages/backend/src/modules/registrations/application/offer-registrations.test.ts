import type { OfferField } from "@gemeinde/contracts/registrations";
import { expect, it } from "vitest";
import {
  exportRegistrationsCsv,
  listRegistrations,
  type OfferRegistrationReads,
} from "./offer-registrations.js";

const offerId = "00000000-0000-4000-8000-000000000001";
const guest = "guest";
const field = (
  id: string,
  level: number,
  archived = false,
  kind: OfferField["kind"] = "TEXT",
): OfferField => ({
  id,
  label: id,
  kind,
  level,
  archived,
  required: false,
  options: [],
});
const eva = { id: "eva", firstName: "Eva", lastName: "Test" };
const entry = (firstName: string, values = {}) => ({
  id: firstName,
  submissionId: "siblings",
  submittedBy: eva,
  guest: false,
  possibleDuplicates: [],
  submittedAt: "2027-05-01T22:30:00.000Z",
  state: "CONFIRMED" as const,
  person: { id: firstName, firstName, lastName: "Test" },
  role: { id: guest, name: "Teilnehmer" },
  values,
});
const port: OfferRegistrationReads & { today(): string } = {
  today: () => "2027-05-31",
  loadOffer: (id) =>
    Promise.resolve(
      id === offerId
        ? {
            id,
            startsOn: "2027-07-10",
            endsOn: "2027-07-17",
            deadline: "2027-05-31",
            capacity: 3,
            occupyingRoleIds: [guest],
            approval: "MANUAL",
            strictOrder: false,
            minAge: null,
            maxAge: null,
            description: "",
            group: {
              id: "camp",
              name: "Freizeit",
              state: "ACTIVE",
              campusId: null,
            },
          }
        : null,
    ),
  loadFields: () =>
    Promise.resolve([
      field("Essen", 3),
      field("Schwimmer", 3, false, "YES_NO"),
      field("Größe", 3, false, "NUMBER"),
      field("Allergien", 4),
      field("Alt", 3, true),
      field("Unbeantwortet", 3, true),
    ]),
  loadMembers: () =>
    Promise.resolve([{ personId: "Ada", roleId: guest, state: "ACTIVE" }]),
  listForOffer: () =>
    Promise.resolve([
      entry("Ada", {
        Essen: "=vegetarisch",
        Schwimmer: true,
        Größe: 1.5,
        Allergien: "Nüsse",
        Alt: "x",
      }),
      entry("Ben"),
    ]),
};
/** Holds one right up to a level. */
const actor = (right: string, highest = 5) => ({
  simulation: false,
  allows: (permission: string, _target?: unknown, level = 3) =>
    permission === right && level <= highest,
});
const list = (by: ReturnType<typeof actor>, id = offerId) =>
  listRegistrations(by, { name: "registrations.list.v1", offerId: id }, port);
const labels = async (by: ReturnType<typeof actor>) =>
  (await list(by)).fields.map(({ label }) => label);

it("shows answers up to the level of the actor", async () => {
  const visible = ["Essen", "Schwimmer", "Größe"];
  expect(await labels(actor("registration.read", 3))).toEqual([
    ...visible,
    "Alt",
  ]);
  expect(await labels(actor("registration.read", 4))).toEqual([
    ...visible,
    "Allergien",
    "Alt",
  ]);
  const { registrations } = await list(actor("registration.read", 3));
  expect(registrations[0]?.values).not.toHaveProperty("Allergien");
});

it("shows no answers to somebody who may only manage", async () => {
  const { fields, registrations } = await list(actor("registration.manage"));
  expect(fields).toEqual([]);
  expect(registrations.map(({ values }) => values)).toEqual([{}, {}]);
});

it("marks confirmed people who no longer take part", async () => {
  expect(await list(actor("registration.read"))).toMatchObject({
    freePlaces: 2,
    registrations: [{ left: false }, { left: true }],
  });
});

it("refuses other rights and unknown offers", async () => {
  await expect(list(actor("registration.apply"))).rejects.toMatchObject({
    code: "forbidden",
  });
  await expect(
    list(actor("registration.read"), "00000000-0000-4000-8000-000000000002"),
  ).rejects.toMatchObject({ code: "not_found" });
});

it("exports the same answers as the list", async () => {
  const logged: unknown[] = [];
  const csv = await exportRegistrationsCsv(
    actor("registration.read", 3),
    { name: "registrations.export-csv.v1", offerId },
    {
      ...port,
      dayOf: () => "2027-05-02",
      logExport(id, { records, fields }) {
        logged.push([id, records, fields.length]);
        return Promise.resolve();
      },
    },
  );
  expect(csv.replace("\uFEFF", "").split("\r\n")).toEqual([
    '"Vorname";"Nachname";"Rolle";"Stand";"Angemeldet am";"Angemeldet von";"Essen";"Schwimmer";"Größe";"Alt"',
    `"Ada";"Test";"Teilnehmer";"Bestätigt";"2027-05-02";"Eva Test";"'=vegetarisch";"Ja";"1,5";"x"`,
    '"Ben";"Test";"Teilnehmer";"Ausgetreten";"2027-05-02";"Eva Test";"";"";"";""',
  ]);
  expect(logged).toEqual([[offerId, 2, 4]]);
});
