import type { Routine, RoutineInput } from "./types";

type Kind = RoutineInput["trigger"]["kind"];
type State = "ACTIVE" | "PENDING" | "LEFT";

/** A routine as flat form fields; "" stands for nothing chosen. */
export type RoutineDraft = {
  name: string;
  kind: Kind;
  groupId: string;
  fromState: State | null;
  toState: State;
  fromStatus: string | null;
  toStatus: string;
  templateId: string | null;
  createsTask: boolean;
  title: string;
  note: string;
  dueInDays: number;
  responsibleId: string | null;
};

const defaultDays = 3;

const blank: RoutineDraft = {
  name: "",
  kind: "MEMBERSHIP",
  groupId: "",
  fromState: "PENDING",
  toState: "ACTIVE",
  fromStatus: null,
  toStatus: "",
  templateId: null,
  createsTask: false,
  title: "",
  note: "",
  dueInDays: defaultDays,
  responsibleId: null,
};

export function draftOf(routine?: Routine): RoutineDraft {
  if (!routine) return { ...blank };
  const { name, trigger, templateId, followUp } = routine;
  return {
    ...blank,
    name,
    templateId,
    createsTask: !!followUp,
    ...followUp,
    ...(trigger.kind === "MEMBERSHIP"
      ? {
          kind: trigger.kind,
          groupId: trigger.groupId,
          fromState: trigger.from,
          toState: trigger.to,
        }
      : {
          kind: trigger.kind,
          fromStatus: trigger.from,
          toStatus: trigger.to,
        }),
  };
}

export const routineOf = (draft: RoutineDraft): RoutineInput => ({
  name: draft.name,
  templateId: draft.templateId,
  trigger:
    draft.kind === "MEMBERSHIP"
      ? {
          kind: draft.kind,
          groupId: draft.groupId,
          from: draft.fromState,
          to: draft.toState,
        }
      : { kind: draft.kind, from: draft.fromStatus, to: draft.toStatus },
  followUp: draft.createsTask
    ? {
        title: draft.title,
        note: draft.note,
        dueInDays: draft.dueInDays,
        responsibleId: draft.responsibleId,
      }
    : null,
});
