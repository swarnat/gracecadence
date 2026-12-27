import { expect, it } from "vitest";
import { groupRegistrations } from "./registration-sections";
import type { OfferRegistration } from "./types";

const person = { id: "parent", firstName: "Eva", lastName: "Test" };
const item = (
  id: string,
  submissionId: string,
  state: OfferRegistration["state"],
  left = false,
): OfferRegistration => ({
  id,
  submissionId,
  state,
  left,
  person: { ...person, id },
  submittedBy: person,
  guest: false,
  possibleDuplicates: [],
  submittedAt: "2027-05-01T10:00:00.000Z",
  role: { id: "guest", name: "Teilnehmer" },
  values: {},
});

it("groups submissions by state and leaves out empty sections", () => {
  const sections = groupRegistrations([
    item("ada", "siblings", "WAITLISTED"),
    item("cem", "single", "WAITLISTED"),
    item("ben", "siblings", "WAITLISTED"),
    item("dan", "gone", "CONFIRMED", true),
    item("eli", "siblings", "REJECTED"),
  ]);
  expect(
    sections.map(({ key, count, groups }) => [
      key,
      count,
      groups.map(({ registrations }) => registrations.map(({ id }) => id)),
    ]),
  ).toEqual([
    ["WAITLISTED", 3, [["ada", "ben"], ["cem"]]],
    ["ended", 2, [["dan"], ["eli"]]],
  ]);
});
