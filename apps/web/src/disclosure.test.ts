import { personData, type PersonData } from "@gemeinde/contracts/disclosure";
import { keysOf } from "@gemeinde/foundation";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { disclosureSections } from "./disclosure";
import { i18n } from "./i18n";

const translate = (key: string) => i18n.global.t(key);
const empty = Object.fromEntries(
  keysOf(personData.shape).map((key) => [key, []]),
) as unknown as PersonData;
const entriesOf = (data: Partial<PersonData>, key: keyof PersonData) =>
  disclosureSections({ ...empty, ...data }, translate).find(
    (section) => section.key === key,
  )?.entries;

describe("disclosure sections", () => {
  it("names every section, field and code of the contract", () => {
    const missing: string[] = [];
    const need = (key: string) => {
      if (!i18n.global.te(key)) missing.push(key);
    };
    const codes = (field: string, schema: unknown): void => {
      if (schema instanceof z.ZodNullable) codes(field, schema.unwrap());
      else if (schema instanceof z.ZodArray) codes(field, schema.element);
      else if (schema instanceof z.ZodEnum)
        for (const code of schema.options)
          need(`disclosure.codes.${field}.${String(code)}`);
    };
    for (const section of keysOf(personData.shape)) {
      need("disclosure.sections." + section);
      const { shape } = personData.shape[section].element;
      for (const [field, schema] of Object.entries(shape)) {
        need("disclosure.fields." + field);
        codes(field, schema);
      }
    }
    expect(missing).toEqual([]);
  });

  it("shows dates, codes and answers in words and leaves out gaps", () => {
    expect(
      entriesOf(
        {
          registrations: [
            {
              offer: "Zeltlager",
              role: "Teilnehmer",
              registrationState: "WAITLISTED",
              submittedAt: "2027-02-01T10:00:00.000Z",
              submittedBy: "Kim Test",
              answers: [
                { label: "Vegetarisch", value: true },
                { label: "Impfung", value: "2026-05-04" },
              ],
            },
          ],
        },
        "registrations",
      ),
    ).toEqual([
      [
        { label: "Angebot", value: "Zeltlager" },
        { label: "Rolle", value: "Teilnehmer" },
        { label: "Status", value: "Warteliste" },
        { label: "Abgeschickt am", value: "01.02.2027, 11:00" },
        { label: "Abgeschickt von", value: "Kim Test" },
        { label: "Antworten", value: "Vegetarisch: Ja, Impfung: 04.05.2026" },
      ],
    ]);
    expect(
      entriesOf(
        {
          absences: [
            {
              from: "2027-02-01",
              through: "2027-02-03",
              reason: null,
              archivedAt: null,
            },
          ],
        },
        "absences",
      ),
    ).toEqual([
      [
        { label: "Von", value: "01.02.2027" },
        { label: "Bis einschließlich", value: "03.02.2027" },
      ],
    ]);
  });

  it("keeps empty sections, so that nothing seems to be missing", () => {
    expect(entriesOf({}, "bookings")).toEqual([]);
  });
});
