import { describe, expect, it } from "vitest";
import { mayAnnotate, takesNote } from "./note.js";

describe("note about a booking", () => {
  it("belongs to active bookings by hand", () => {
    const occasion = null;
    expect(takesNote({ occasion, status: "REQUESTED" })).toBe(true);
    expect(takesNote({ occasion, status: "CONFIRMED" })).toBe(true);
    expect(takesNote({ occasion, status: "REJECTED" })).toBe(false);
    expect(takesNote({ occasion, status: "CANCELED" })).toBe(false);
    expect(takesNote({ occasion: {}, status: "CONFIRMED" })).toBe(false);
  });

  it("is up to managers and to requesters who may still book", () => {
    const booking = { requestedById: "rita" };
    const rita = { personId: "rita", books: true, manages: false };
    expect(mayAnnotate(booking, rita)).toBe(true);
    expect(mayAnnotate(booking, { ...rita, books: false })).toBe(false);
    expect(mayAnnotate(booking, { ...rita, personId: "otto" })).toBe(false);
    expect(mayAnnotate({ requestedById: null }, rita)).toBe(false);
    const manager = { personId: "mia", books: false, manages: true };
    expect(mayAnnotate(booking, manager)).toBe(true);
  });
});
