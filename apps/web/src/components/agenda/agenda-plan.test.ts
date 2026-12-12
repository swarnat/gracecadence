import { describe, expect, it } from "vitest";
import type { AgendaItem, AgendaResult } from "../../types";
import {
  applyResponsibility,
  blockRestriction,
  canRemovePoint,
  emptyPoint,
  mergeById,
  moveRow,
  responsibilityValue,
  selectArrangement,
  songArrangements,
  templateBlocker,
  timelineDurations,
} from "./agenda-plan";

const point = (patch: Partial<AgendaItem> = {}): AgendaItem => ({
  ...emptyPoint(),
  ...patch,
});
const preset = (teamId: string | null) => ({
  title: "Gebet",
  duration: 5,
  notes: "",
  teamId,
});
function plan(patch: Partial<AgendaResult>) {
  return {
    template: [],
    canAssign: true,
    canChooseSongs: true,
    ...patch,
  } as unknown as AgendaResult;
}

describe("agenda plan rules", () => {
  it("round-trips the responsibility select value", () => {
    const item = point();
    expect(responsibilityValue(item)).toBe("");
    applyResponsibility(item, "service:s1");
    expect(item).toMatchObject({ serviceId: "s1", teamId: null });
    expect(responsibilityValue(item)).toBe("service:s1");
    applyResponsibility(item, "team:t1");
    expect(item).toMatchObject({ serviceId: null, teamId: "t1" });
    applyResponsibility(item, "");
    expect(item).toMatchObject({ serviceId: null, teamId: null });
  });

  it("explains why a preset block or template cannot be used", () => {
    const teams = new Set(["t1"]);
    expect(blockRestriction(preset(null), false, teams)).toBe("");
    expect(blockRestriction(preset("t1"), false, teams)).toBe(
      "agenda.restriction.assign",
    );
    expect(blockRestriction(preset("t2"), true, teams)).toBe(
      "agenda.restriction.team",
    );
    expect(blockRestriction(preset("t1"), true, teams)).toBe("");
    expect(templateBlocker(plan({ template: [preset(null)] }), teams)).toBe("");
    expect(
      templateBlocker(
        plan({ template: [preset("t1")], canAssign: false }),
        teams,
      ),
    ).toBe("agenda.restriction.templateAssign");
    expect(templateBlocker(plan({ template: [preset("t2")] }), teams)).toBe(
      "agenda.restriction.templateTeam",
    );
  });

  it("moves rows within bounds only", () => {
    const rows = ["a", "b", "c"];
    moveRow(rows, 0, -1);
    expect(rows).toEqual(["a", "b", "c"]);
    moveRow(rows, 0, 1);
    expect(rows).toEqual(["b", "a", "c"]);
  });

  it("merges rows by id and clamps durations", () => {
    expect(
      mergeById(
        [{ id: "1", v: 1 }],
        [
          { id: "1", v: 2 },
          { id: "2", v: 3 },
        ],
      ),
    ).toEqual([
      { id: "1", v: 2 },
      { id: "2", v: 3 },
    ]);
    expect(
      timelineDurations([point({ duration: -5 }), point({ duration: 900 })]),
    ).toEqual([{ duration: 0 }, { duration: 720 }]);
  });

  it("requires the matching right to remove assigned points", () => {
    const assigned = point({ teamId: "t1" });
    expect(canRemovePoint(assigned, plan({ canAssign: false }))).toBe(false);
    expect(canRemovePoint(assigned, plan({}))).toBe(true);
    const withSong = point({ song: { id: "s", arrangement: "", key: "" } });
    expect(canRemovePoint(withSong, plan({ canChooseSongs: false }))).toBe(
      false,
    );
  });

  it("offers active arrangements and applies their default key", () => {
    const rows = [
      { id: "a1", songId: "s", archivedAt: null, defaultKey: "G" },
      { id: "a2", songId: "s", archivedAt: "2027-01-01T00:00:00Z" },
      { id: "a3", songId: "x", archivedAt: null },
    ] as unknown as AgendaResult["arrangements"];
    const song = { id: "s", arrangement: "Alt", key: "C", arrangementId: null };
    expect(songArrangements(rows, song).map(({ id }) => id)).toEqual(["a1"]);
    selectArrangement(song, rows[0], "a1");
    expect(song).toEqual({
      id: "s",
      arrangement: "",
      key: "G",
      arrangementId: "a1",
    });
  });
});
