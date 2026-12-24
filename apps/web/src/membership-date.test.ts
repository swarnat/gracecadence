import { expect, it } from "vitest";
import { effectiveDay } from "./membership-date";

const today = "2027-06-01";

it.each([
  { case: "a new membership", input: {}, day: today },
  { case: "a running one", input: { validFrom: "2027-01-01" }, day: today },
  {
    case: "one that starts later",
    input: { validFrom: "2027-07-10", shownOn: "2027-07-10" },
    day: "2027-07-10",
  },
  {
    case: "a running one in a later list",
    input: { validFrom: "2027-01-01", shownOn: "2027-07-10" },
    day: today,
  },
  {
    case: "a list of the past",
    input: { validFrom: "2027-01-01", shownOn: "2027-05-17" },
    day: "2027-05-17",
  },
])("applies an edit of $case from $day", ({ input, day }) => {
  expect(effectiveDay(today, input)).toBe(day);
});
