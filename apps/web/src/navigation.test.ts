import type { Permission } from "@gemeinde/contracts/access";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { navLinks } from "./navigation";
import { useOpenTasks } from "./open-tasks";
import { useSession } from "./session";

/** Paths of the menu for somebody with these rights and no others. */
function menu(...granted: Permission[]) {
  const session = useSession();
  session.has = (permission) => granted.includes(permission);
  session.hasAny = (permissions) =>
    permissions.some((permission) => granted.includes(permission));
  return navLinks.filter(({ show }) => show(session)).map(({ to }) => to);
}

describe("menu", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("offers everybody their own services and follow-ups", () => {
    expect(menu()).toEqual(
      expect.arrayContaining(["/kalender", "/meine-dienste", "/aufgaben"]),
    );
    expect(menu()).not.toContain("/verwaltung");
    expect(menu("settings.manage")).toContain("/verwaltung");
  });

  it("shows the reports to those who read or feed them", () => {
    expect(menu("settings.manage")).not.toContain("/auswertungen");
    expect(menu("report.read")).toContain("/auswertungen");
    // For the numbers that are missing.
    expect(menu("event.data.edit")).toContain("/auswertungen");
  });

  it("counts what waits next to its entry", () => {
    const tasks = useOpenTasks();
    tasks.followUps = 3;
    const link = navLinks.find(({ to }) => to === "/aufgaben");
    expect(link?.waiting?.(tasks)).toBe(3);
  });
});
