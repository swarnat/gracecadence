import { expect, it } from "vitest";
import { blankContact, contactInput } from "./contact-draft";

it("names every request, so that a retry counts once", () => {
  const draft = blankContact();
  expect(contactInput(draft).id).toBe(draft.id);
  expect(blankContact().id).not.toBe(draft.id);
});

it("leaves empty contact details unknown", () => {
  const draft = { ...blankContact(), phone: "030 123" };
  expect(contactInput(draft)).toMatchObject({ email: null, phone: "030 123" });
});
