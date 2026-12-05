import { describe, expect, it } from "vitest";
import {
  calendarEditor,
  canEditEvent,
  eventCapabilities,
  eventEditor,
} from "./capabilities.js";

const principal = (...granted: string[]) => ({
  simulation: false,
  allows: (permission: string, target?: { campusId?: string | null }) =>
    granted.includes(permission) && target?.campusId === "north",
});
const north = { campusId: "north" };
const south = { campusId: "south" };

describe("event capabilities", () => {
  it("separates event editing from calendar editing", () => {
    expect(eventEditor(principal("event.edit")).canEdit(north)).toBe(true);
    expect(calendarEditor(principal("event.edit")).canEdit(north)).toBe(false);
    expect(eventCapabilities(principal("calendar.edit"), north)).toEqual({
      canEdit: false,
      canCalendarEdit: true,
    });
  });

  it("lets event and calendar editors book resources within their scope", () => {
    expect(canEditEvent(principal("event.edit"), north)).toBe(true);
    expect(canEditEvent(principal("calendar.edit"), north)).toBe(true);
    expect(canEditEvent(principal("calendar.edit"), south)).toBe(false);
    expect(canEditEvent(principal("service.assign"), north)).toBe(false);
  });
});
