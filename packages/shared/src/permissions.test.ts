import { describe, expect, it } from "vitest";
import {
  dto,
  defaultBundles,
  fieldLevels,
  matchesScope,
  permissions,
  personFields,
  scopes,
} from "./index.js";

describe("Rechte-Katalog", () => {
  it("verwendet eindeutige Rechtsschlüssel mit benannten Geltungsbereichen und Feldstufen", () => {
    expect(new Set(dto.permission.options).size).toBe(
      dto.permission.options.length,
    );
    expect(dto.permission.options).toEqual(Object.keys(permissions));
    for (const entry of Object.values(permissions)) {
      expect(entry.description.length).toBeGreaterThan(0);
      expect(entry.scopes.length).toBeGreaterThan(0);
      expect(entry.scopes.every((scope) => scopes.includes(scope))).toBe(true);
      expect(entry.level).toBeGreaterThan(0);
      expect(entry.level).toBeLessThanOrEqual(fieldLevels.length);
    }
    expect(permissions["song.assign"].scopes).toContain("EVENT_GROUP");
    expect(permissions["post.publish"].scopes).toContain("GROUP");
    expect(permissions["service.assign"].scopes).toContain("EVENT_GROUP");
    expect(permissions["agenda.edit"].scopes).toContain("EVENT_GROUP");
    expect(personFields.officeNote).toBe(5);
    expect(Object.keys(defaultBundles)).toEqual([
      "Ressourcenmanager",
      "Büro",
      "Leitung",
      "Mitglied",
    ]);
  });
  it("unterscheidet Gruppen, Eventgruppen und Standorte", () => {
    const target = {
      groupIds: ["team"],
      eventGroupId: "sonntag",
      campusId: "nord",
    };
    expect(matchesScope({ kind: "GLOBAL" }, target)).toBe(true);
    expect(matchesScope({ kind: "GROUP", id: "team" }, target)).toBe(true);
    expect(matchesScope({ kind: "EVENT_GROUP", id: "team" }, target)).toBe(
      false,
    );
    expect(matchesScope({ kind: "CAMPUS", id: "nord" }, target)).toBe(true);
    expect(matchesScope({ kind: "CAMPUS" }, target)).toBe(false);
  });

  it("stellt Ressourcen, Tausch und Abwesenheiten in den Startprofilen bereit", () => {
    expect(defaultBundles.Büro?.map(({ permission }) => permission)).toEqual(
      expect.arrayContaining([
        "resource.read",
        "resource.book",
        "resource.approve",
        "resource.manage",
        "absence.edit",
      ]),
    );
    expect(defaultBundles.Leitung?.map(({ permission }) => permission)).toEqual(
      expect.arrayContaining(["service.swap", "resource.book", "absence.edit"]),
    );
    expect(
      defaultBundles.Mitglied?.map(({ permission }) => permission),
    ).toEqual(expect.arrayContaining(["service.swap", "resource.read"]));
    expect(defaultBundles.Ressourcenmanager).toEqual([
      { permission: "resource.read" },
      { permission: "resource.book" },
      { permission: "resource.approve" },
      { permission: "resource.manage" },
    ]);
    expect(permissions["absence.edit"].scopes).toContain("GROUP");
    expect(permissions["resource.approve"].scopes).toContain("GROUP");
  });
});
