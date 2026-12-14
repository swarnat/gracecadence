import { describe, expect, it } from "vitest";
import { rightsGainedThroughGroup } from "./membership-rights.js";

const right = (
  permission: Parameters<
    typeof rightsGainedThroughGroup
  >[0][number]["permission"],
  scope: { kind: string; id?: string },
  level = 1,
) => ({ permission, scope, level });

describe("rightsGainedThroughGroup", () => {
  it("keeps person and mail rights scoped to the group", () => {
    expect(
      rightsGainedThroughGroup(
        [
          right("person.read", { kind: "GROUP", id: "g1" }),
          right("mail.send", { kind: "GROUP", id: "g1" }, 3),
          right("person.read", { kind: "GROUP", id: "g2" }),
          right("person.read", { kind: "GLOBAL" }),
          right("group.read", { kind: "GROUP", id: "g1" }),
        ],
        "g1",
      ),
    ).toEqual([
      { permission: "person.read", level: 1 },
      { permission: "mail.send", level: 3 },
    ]);
  });

  it("ignores rights below the permission's level", () => {
    expect(
      rightsGainedThroughGroup(
        [right("mail.send", { kind: "GROUP", id: "g1" }, 2)],
        "g1",
      ),
    ).toEqual([]);
  });
});
