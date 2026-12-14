import { describe, expect, it } from "vitest";
import {
  agendaChanges,
  referenceChanges,
  resolveAgendaItems,
  type AgendaItem,
} from "./agenda.js";

const item = (overrides: Partial<AgendaItem> = {}): AgendaItem => ({
  id: "item",
  title: "Lesung",
  duration: 5,
  notes: "",
  tasks: [],
  song: null,
  ...overrides,
});

describe("resolveAgendaItems", () => {
  it("keeps a saved service or team when the request omits it", () => {
    const saved = [item({ serviceId: "service", teamId: null })];
    expect(resolveAgendaItems(saved, [item()])[0]).toMatchObject({
      serviceId: "service",
      teamId: null,
    });
  });

  it("replaces a saved service when the request names a team", () => {
    const saved = [item({ serviceId: "service" })];
    expect(
      resolveAgendaItems(saved, [item({ teamId: "team" })])[0],
    ).toMatchObject({ serviceId: null, teamId: "team" });
  });

  it("rejects a service together with a team, repeated IDs and long items", () => {
    expect(() =>
      resolveAgendaItems([], [item({ serviceId: "s", teamId: "t" })]),
    ).toThrow("Wähle einen Dienst oder ein Team.");
    expect(() => resolveAgendaItems([], [item(), item()])).toThrow(
      "Programmpunkte müssen eindeutige IDs haben.",
    );
    expect(() => resolveAgendaItems([], [item({ duration: 721 })])).toThrow(
      "Die Dauer muss zwischen 0 und 720 Minuten liegen.",
    );
  });

  it("keeps the saved arrangement of an unchanged song", () => {
    const song = { id: "song", arrangement: "Akustik", key: "D" };
    const saved = [item({ song: { ...song, arrangementId: "arr" } })];
    expect(resolveAgendaItems(saved, [item({ song })])[0]?.song).toEqual({
      ...song,
      arrangementId: "arr",
    });
  });
});

describe("agenda changes", () => {
  it("reports schedule and newly referenced people", () => {
    const before = [item()];
    const after = [
      item({ duration: 10, tasks: [{ title: "Lesen", personId: "anna" }] }),
    ];
    expect(agendaChanges(before, after).schedule).toBe(true);
    expect(referenceChanges(before, after).people).toEqual(["anna"]);
  });
});
