import type { RoutineReads, StoredRoutine } from "@gemeinde/backend/routines";
import type {
  RoutineInput,
  RoutineTrigger,
} from "@gemeinde/contracts/routines";
import type { Prisma, Routine } from "@prisma/client";
import type { Tx } from "./ports";

export const personName = {
  id: true,
  firstName: true,
  lastName: true,
} as const;

/** Only somebody with an account can take care of a follow-up. */
export const withAccount = {
  archivedAt: null,
  account: { is: { archivedAt: null } },
} satisfies Prisma.PersonWhereInput;

export function triggerOf({
  groupId,
  fromState,
  toState,
  fromStatusId,
  toStatusId,
}: Pick<
  Routine,
  "groupId" | "fromState" | "toState" | "fromStatusId" | "toStatusId"
>): RoutineTrigger {
  if (groupId && toState)
    return { kind: "MEMBERSHIP", groupId, from: fromState, to: toState };
  if (!toStatusId) throw new Error("Routine without a trigger");
  return { kind: "PERSON_STATUS", from: fromStatusId, to: toStatusId };
}

export const definitionOf = ({
  name,
  templateId,
  taskTitle,
  taskNote,
  taskDays,
  responsibleId,
  ...trigger
}: Routine): RoutineInput => ({
  name,
  templateId,
  trigger: triggerOf(trigger),
  followUp:
    taskTitle === null
      ? null
      : {
          title: taskTitle,
          note: taskNote,
          dueInDays: taskDays,
          responsibleId,
        },
});

/** The columns of a routine; what the other kind of trigger uses is empty. */
export const stored = ({
  name,
  templateId,
  trigger,
  followUp,
}: RoutineInput): Prisma.RoutineUncheckedCreateInput => {
  const membership = trigger.kind === "MEMBERSHIP" ? trigger : null;
  const status = trigger.kind === "PERSON_STATUS" ? trigger : null;
  return {
    name,
    templateId,
    groupId: membership?.groupId ?? null,
    fromState: membership?.from ?? null,
    toState: membership?.to ?? null,
    fromStatusId: status?.from ?? null,
    toStatusId: status?.to ?? null,
    taskTitle: followUp?.title ?? null,
    taskNote: followUp?.note ?? "",
    taskDays: followUp?.dueInDays ?? 0,
    responsibleId: followUp?.responsibleId ?? null,
  };
};

export const reads = (tx: Tx): RoutineReads => ({
  async loadRoutine(id): Promise<StoredRoutine | null> {
    const row = await tx.routine.findUnique({ where: { id } });
    if (!row) return null;
    const { revision, archivedAt } = row;
    return { ...definitionOf(row), id, revision, archivedAt };
  },
  async loadGroup(id) {
    const group = await tx.group.findUnique({
      where: { id },
      select: {
        name: true,
        campusId: true,
        type: { select: { purpose: true } },
      },
    });
    return (
      group && {
        name: group.name,
        campusId: group.campusId,
        isParishGroup: group.type.purpose !== "USER",
      }
    );
  },
});
