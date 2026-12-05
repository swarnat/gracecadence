import { describe, expect, it } from "vitest";
import { bookingPeriod, bookingStatus, bookingDecision } from "./booking.js";

describe("Ressourcenbuchungen", () => {
  it("behandelt Buchungszeiträume als halboffen und prüft aufsteigende Zeiten", () => {
    const period = bookingPeriod({
      startsAt: "2027-01-03T10:00:00Z",
      endsAt: "2027-01-03T11:00:00Z",
    });
    expect(period.startsAt.toISOString()).toBe("2027-01-03T10:00:00.000Z");
    expect(() =>
      bookingPeriod({
        startsAt: "2027-01-03T11:00:00Z",
        endsAt: "2027-01-03T11:00:00Z",
      }),
    ).toThrow();
  });
  it("bestätigt direkt nur konfliktfreie Zeiten und hält andere Buchungen als Anfrage", () => {
    expect(bookingStatus("DIRECT", false)).toBe("CONFIRMED");
    expect(bookingStatus("DIRECT", true)).toBe("REQUESTED");
    expect(bookingStatus("APPROVAL", false)).toBe("REQUESTED");
  });
  it("erlaubt bei einer Überschneidung die begründete Ablehnung, die Zusage scheitert mit conflict", () => {
    expect(() => bookingDecision("REQUESTED", "CONFIRMED", true, "")).toThrow(
      expect.objectContaining({ code: "conflict" }),
    );
    expect(() => bookingDecision("REQUESTED", "REJECTED", true, " ")).toThrow(
      expect.objectContaining({ code: "invalid" }),
    );
    expect(
      bookingDecision("REQUESTED", "REJECTED", true, "Der Raum ist belegt."),
    ).toBe(true);
    expect(
      bookingDecision("REJECTED", "REJECTED", true, "Der Raum ist belegt."),
    ).toBe(false);
  });
});
