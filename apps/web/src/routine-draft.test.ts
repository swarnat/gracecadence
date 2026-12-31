import { expect, it } from "vitest";
import { draftOf, routineOf } from "./routine-draft";
import type { Routine } from "./types";

const names = {
  id: "routine",
  revision: 1,
  archivedAt: null,
  groupName: null,
  fromStatus: null,
  toStatus: null,
  templateName: null,
  responsible: null,
};

it("keeps a routine as it is while nobody changes it", () => {
  const definitions = [
    {
      name: "Begrüßung",
      trigger: {
        kind: "MEMBERSHIP" as const,
        groupId: "group",
        from: null,
        to: "LEFT" as const,
      },
      templateId: "template",
      followUp: null,
    },
    {
      name: "Neuer Gast",
      trigger: {
        kind: "PERSON_STATUS" as const,
        from: "guest",
        to: "member",
      },
      templateId: null,
      followUp: {
        title: "Anrufen",
        note: "Bald",
        dueInDays: 0,
        responsibleId: "leader",
      },
    },
  ] satisfies Partial<Routine>[];
  for (const definition of definitions)
    expect(routineOf(draftOf({ ...definition, ...names }))).toEqual(definition);
});

it("starts with the welcome of a new member", () => {
  expect(routineOf(draftOf())).toMatchObject({
    trigger: { from: "PENDING", to: "ACTIVE" },
    followUp: null,
  });
});
