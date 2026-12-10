import { describe, expect, it } from "vitest";
import { scheduleMail, swapOfferMail } from "./mail-kinds";

describe("mail kinds", () => {
  it("parses the keys it builds", () => {
    const key = scheduleMail.key({ eventId: "e", version: 3, personId: "p" });
    expect(key).toBe("schedule:e:3:p");
    expect(scheduleMail.parse(key)).toEqual({
      eventId: "e",
      version: "3",
      personId: "p",
    });
  });

  it("rejects foreign and incomplete keys", () => {
    expect(scheduleMail.parse("schedule-canceled:e:3:p")).toBeNull();
    expect(scheduleMail.parse("schedule:e::p")).toBeNull();
    expect(swapOfferMail.parse("swap:offer:a:b")).toBeNull();
    expect(swapOfferMail.parse("swap:offer:a")).toEqual({ offerId: "a" });
  });
});
