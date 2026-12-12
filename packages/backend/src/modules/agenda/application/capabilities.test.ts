import { describe, expect, it } from "vitest";
import { agendaCapabilities, canReadAgenda } from "./capabilities.js";

const target = { eventGroupId: "group-1", campusId: "campus-1" };
const principal = (global: string[], scoped: string[] = []) => ({
  simulation: false,
  allows: (permission: string, at?: typeof target) =>
    global.includes(permission) ||
    (at?.eventGroupId === target.eventGroupId && scoped.includes(permission)),
});

describe("agenda capabilities", () => {
  it("lets settings managers do everything", () => {
    expect(agendaCapabilities(principal(["settings.manage"]), target)).toEqual({
      canRead: true,
      canEdit: true,
      canAssign: true,
      canChooseSongs: true,
    });
  });

  it("derives each capability from its permission on the event", () => {
    expect(
      agendaCapabilities(principal([], ["agenda.assign"]), target),
    ).toEqual({
      canRead: true,
      canEdit: false,
      canAssign: true,
      canChooseSongs: false,
    });
    expect(
      agendaCapabilities(principal([], ["song.assign"]), {
        ...target,
        eventGroupId: "other",
      }),
    ).toEqual({
      canRead: false,
      canEdit: false,
      canAssign: false,
      canChooseSongs: false,
    });
  });

  it("opens the agenda for readers", () => {
    expect(canReadAgenda(principal([], ["agenda.read"]), target)).toBe(true);
    expect(canReadAgenda(principal([]), target)).toBe(false);
  });
});
