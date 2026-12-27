import { expect, it } from "vitest";
import { requestMailTo, takeMailRecipients } from "./mail-recipients";

it("hands over each recipient once", () => {
  expect(takeMailRecipients()).toBeUndefined();
  requestMailTo(["ada", "ben", "ada"]);
  expect(takeMailRecipients()).toEqual(["ada", "ben"]);
  expect(takeMailRecipients()).toBeUndefined();
});
