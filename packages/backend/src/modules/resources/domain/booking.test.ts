import type {
  BookingDecision,
  BookingView,
  ResourceInput,
} from "@gemeinde/contracts/resources";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  bookingDecision,
  bookingListPeriod,
  bookingPeriod,
  bookingStatus,
  type BookingDecisionStatus,
  type BookingMode,
  type BookingStatus,
} from "./booking.js";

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
  it("begrenzt Buchungslisten auf 93 Tage", () => {
    const startsAt = "2027-01-01T00:00:00Z";
    expect(
      bookingListPeriod({ startsAt, endsAt: "2027-04-04T00:00:00Z" }).endsAt,
    ).toEqual(new Date("2027-04-04T00:00:00Z"));
    expect(() =>
      bookingListPeriod({ startsAt, endsAt: "2027-04-05T00:00:00Z" }),
    ).toThrow("Wähle einen Zeitraum von höchstens 93 Tagen.");
    expect(() =>
      bookingListPeriod({ startsAt, endsAt: "2026-12-31T00:00:00Z" }),
    ).toThrow("Das Ende muss nach dem Beginn liegen.");
  });
  it("hält die Status der Domain gleich mit dem Vertrag", () => {
    expectTypeOf<BookingStatus>().toEqualTypeOf<BookingView["status"]>();
    expectTypeOf<BookingDecisionStatus>().toEqualTypeOf<
      BookingDecision["status"]
    >();
    expectTypeOf<BookingMode>().toEqualTypeOf<ResourceInput["mode"]>();
  });
});
