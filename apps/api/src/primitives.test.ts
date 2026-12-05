import { describe, expect, it } from "vitest";
import { filterPerson, seal, unseal, digest } from "./primitives";
import { fillTemplate } from "@gemeinde/backend/messaging";
import type { Person } from "@prisma/client";

describe("Feldfilter und Mailvorlagen", () => {
  it("gibt in jeder Stufe nur klassifizierte Felder zurück", () => {
    const person = {
      id: "test",
      firstName: "Lea",
      lastName: "Test",
      email: "lea@example.test",
      phone: "12345",
      officeNote: "vertraulich",
      leaderNote: "intern",
      archivedAt: null,
    } as Person;
    expect(filterPerson(person, 1)).toEqual({
      id: "test",
      firstName: "Lea",
      lastName: "Test",
      archivedAt: null,
    });
    expect(filterPerson(person, 3)).toHaveProperty("email");
    expect(filterPerson(person, 3)).not.toHaveProperty("leaderNote");
    expect(filterPerson(person, 4)).not.toHaveProperty("officeNote");
    expect(filterPerson(person, 5)).toHaveProperty("officeNote");
  });
  it("ersetzt nur sichtbare Platzhalter und schützt gespeicherte Mailinhalte", () => {
    expect(
      fillTemplate("Hallo {{Vorname}} {{Nachname}}, {{officeNote}}", {
        Vorname: "Lea",
        Nachname: "Test",
      }),
    ).toBe("Hallo Lea Test, ");
    const key = "a".repeat(64);
    const sealed = seal(key, "einmaliger Link");
    expect(sealed).not.toContain("Link");
    expect(unseal(key, sealed)).toBe("einmaliger Link");
    expect(digest("A")).not.toBe(digest("a"));
    expect(() => unseal("b".repeat(64), sealed)).toThrow();
  });
});
