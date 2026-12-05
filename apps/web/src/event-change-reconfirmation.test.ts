import { expect, it } from "vitest";
import { canReconfirm } from "./event-change-reconfirmation";

it("offers reconfirmation for an accepted commitment with a pending swap", () => {
  expect(canReconfirm([{ state: "ACCEPTED" }])).toBe(true);
  expect(canReconfirm([{ state: "SWAP_PENDING" }])).toBe(true);
  expect(canReconfirm([{ state: "REQUESTED" }])).toBe(false);
  expect(canReconfirm([{ state: "OPEN" }])).toBe(false);
});
