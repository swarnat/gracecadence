import { describe, expect, it } from "vitest";
import { queuedMessage } from "./mail-outbox";

describe("queuedMessage", () => {
  it("accepts a sealed message", () => {
    expect(
      queuedMessage.parse({ to: "a@example.test", subject: "S", text: "T" }),
    ).toEqual({ to: "a@example.test", subject: "S", text: "T" });
  });

  it("rejects a payload without recipient or text", () => {
    expect(queuedMessage.safeParse({ subject: "S" }).success).toBe(false);
  });
});
