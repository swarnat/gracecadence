import { describe, expect, it } from "vitest";
import {
  calendarEditor,
  canEditEvent,
  catalogManager,
  eventCapabilities,
  eventEditor,
  previewShowsPerson,
  templateEditor,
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

  it("separates template management from template use", () => {
    const manager = templateEditor(principal("eventGroup.manage"));
    const user = templateEditor(principal("calendar.edit"));
    const target = { ...north, eventGroupId: "g" };
    expect([manager.manage(target), manager.use(target)]).toEqual([
      true,
      false,
    ]);
    expect([user.manage(target), user.use(target)]).toEqual([false, true]);
  });

  it("checks the named catalog permission on the campus", () => {
    const venues = catalogManager(principal("venue.manage"), "venue.manage");
    expect(venues.canManage(north)).toBe(true);
    expect(venues.canManage(south)).toBe(false);
    expect(
      catalogManager(principal("venue.manage"), "eventGroup.manage").canManage(
        north,
      ),
    ).toBe(false);
  });

  it("shows people in a preview from the lowest read level on", () => {
    const levels: (number | undefined)[] = [];
    const show = previewShowsPerson({
      simulation: false,
      allows: (_permission, _target, level) => {
        levels.push(level);
        return true;
      },
    });
    expect(show({ campusId: "north", groupIds: [] })).toBe(true);
    expect(levels).toEqual([1]);
  });
});
