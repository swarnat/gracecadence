import { describe, expect, it } from "vitest";
import { defaultBundles } from "./default-bundles";

const permissionsOf = (bundle: string) =>
  defaultBundles[bundle]?.map(({ permission }) => permission);

describe("defaultBundles", () => {
  it("offers the four starting bundles", () => {
    expect(Object.keys(defaultBundles)).toEqual([
      "Ressourcenmanager",
      "Büro",
      "Leitung",
      "Mitglied",
    ]);
  });

  it("provides resources, swaps and absences in the starting bundles", () => {
    expect(permissionsOf("Büro")).toEqual(
      expect.arrayContaining([
        "resource.read",
        "resource.book",
        "resource.approve",
        "resource.manage",
        "absence.edit",
        "registration.read",
        "registration.manage",
        "registration.publish",
        "announcement.manage",
        "announcement.download",
      ]),
    );
    expect(permissionsOf("Leitung")).toEqual(
      expect.arrayContaining(["service.swap", "resource.book", "absence.edit"]),
    );
    expect(permissionsOf("Mitglied")).toEqual(
      expect.arrayContaining(["service.swap", "resource.read"]),
    );
    expect(defaultBundles.Ressourcenmanager).toEqual([
      { permission: "resource.read" },
      { permission: "resource.book" },
      { permission: "resource.approve" },
      { permission: "resource.manage" },
    ]);
  });

  it("limits leaders to contact details and gives the office full levels", () => {
    expect(defaultBundles.Leitung?.[0]).toEqual({
      permission: "person.read",
      level: 3,
    });
    expect(defaultBundles.Büro?.every(({ level }) => level === 5)).toBe(true);
  });

  it("lists every permission at most once per bundle", () => {
    for (const entries of Object.values(defaultBundles))
      expect(new Set(entries.map(({ permission }) => permission)).size).toBe(
        entries.length,
      );
  });
});
