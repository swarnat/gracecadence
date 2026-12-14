import { describe, expect, it } from "vitest";
import type { ScheduledAppointment } from "../../mail";
import { serviceRequestMessage } from "./service-request-mail";

const appointment = {
  title: "Gottesdienst",
  startsAt: new Date("2026-05-10T08:00:00Z"),
  endsAt: new Date("2026-05-10T09:30:00Z"),
  venue: { name: "Kirche", room: null, address: "Markt 1" },
} as ScheduledAppointment;
const links = { serviceLink: (id: string) => "https://app.test/#" + id };

describe("serviceRequestMessage", () => {
  it.each([
    [{ reminder: false }, "Dienstanfrage: Technik"],
    [{ reminder: true }, "Erinnerung: Technik"],
    [{ reminder: false, reconfirm: true }, "Erneute Bestätigung: Technik"],
  ])("builds the subject for %o", (flags, subject) => {
    const message = serviceRequestMessage(links, {
      to: "a@example.test",
      attemptId: "attempt",
      service: "Technik",
      appointment,
      ...flags,
    });
    expect(message.subject).toBe(subject);
    expect(message.text).toContain("Technik · Gottesdienst\n");
    expect(message.text).toContain("Kirche · Markt 1");
    expect(message.text.endsWith("https://app.test/#attempt")).toBe(true);
  });
});
