import {
  routineEvent,
  transferRoutinesCommand,
  type RoutineEvent,
  type RoutineInput,
  type TransferRoutinesCommand,
} from "@gemeinde/contracts/routines";
import { parseInput } from "@gemeinde/foundation";
import {
  planFollowUp,
  routineFields,
  startsWith,
  type RoutinePerson,
  type RoutineTemplate,
} from "../domain/plan.js";
import type { RenderTemplate } from "./routines.js";

/**
 * Remembers a run for every routine that the event starts. Part of the
 * transaction that changes the state, so neither exists without the other.
 */
export async function recordRoutineEvent(
  event: RoutineEvent,
  tx: {
    today(): string;
    /** Routines in use for the group, or for the status of people. */
    routines(
      groupId: string | null,
    ): Promise<{ id: string; trigger: RoutineInput["trigger"] }[]>;
    /** Null if the routine already ran for the event or waits for the day. */
    createRun(run: {
      routineId: string;
      eventId: string;
      personId: string;
      dueOn: string;
    }): Promise<{ id: string } | null>;
    queue(runId: string): Promise<void>;
  },
) {
  const change = parseInput(routineEvent, event);
  if (change.from === change.to) return;
  const { eventId, personId, effectiveOn } = change;
  const groupId =
    change.name === "membership.state-changed.v1" ? change.groupId : null;
  for (const { id, trigger } of await tx.routines(groupId)) {
    if (!startsWith(trigger, change)) continue;
    const run = await tx.createRun({
      routineId: id,
      eventId,
      personId,
      dueOn: effectiveOn,
    });
    // The daily job starts what takes effect later.
    if (run && effectiveOn <= tx.today()) await tx.queue(run.id);
  }
}

export type LoadedRun = {
  id: string;
  dueOn: string;
  /** Null once the person is archived. */
  person: RoutinePerson | null;
  /** Null if the routine is about the status of people. */
  group: { name: string; archived: boolean } | null;
  /** The state that the person has today. */
  state: string | null;
  /**
   * The state on the day before the change, if the change was entered ahead.
   * It may have been moved since, which starts a run of its own.
   */
  previous?: string | null;
  routine: RoutineInput & { archived: boolean };
  /** Used even if it was archived since. */
  template: RoutineTemplate | null;
};
export interface RunTransaction {
  /** Takes a run that is not finished; nobody else gets it. */
  claim(runId: string): Promise<LoadedRun | null>;
  finish(runId: string, outcome: "DONE" | "SKIPPED"): Promise<void>;
  sendMail(
    runId: string,
    mail: RoutineTemplate & { to: string; recipientId: string },
  ): Promise<void>;
  createFollowUp(followUp: {
    /** The run, so that it can create one only. */
    id: string;
    personId: string;
    title: string;
    note: string;
    dueOn: string;
    responsibleId: string | null;
  }): Promise<void>;
}

/** Whether the change that started the run still holds. */
const applies = ({ routine, group, state, previous }: LoadedRun) =>
  !routine.archived &&
  !group?.archived &&
  state === routine.trigger.to &&
  (previous === undefined ||
    startsWith(routine.trigger, { from: previous, to: state }));

/**
 * Carries out a run in one transaction: either everything happens or the job
 * tries again. A finished run never acts twice.
 */
export function runRoutine(
  runId: string,
  port: {
    today(): string;
    render: RenderTemplate;
    inTransaction<T>(work: (tx: RunTransaction) => Promise<T>): Promise<T>;
  },
) {
  return port.inTransaction(async (tx) => {
    const run = await tx.claim(runId);
    if (!run || run.dueOn > port.today()) return;
    const { person, routine, template, group } = run;
    if (!person || !applies(run)) {
      await tx.finish(runId, "SKIPPED");
      return;
    }
    if (template && person.email) {
      const { subject, text } = port.render(
        template,
        routineFields(person, group),
      );
      await tx.sendMail(runId, {
        subject,
        text,
        to: person.email,
        recipientId: person.id,
      });
    }
    const followUp = planFollowUp(routine.followUp, port.today());
    if (followUp)
      await tx.createFollowUp({ ...followUp, id: runId, personId: person.id });
    await tx.finish(runId, "DONE");
  });
}

/** Part of merging people: runs and tasks move to the remaining person. */
export async function transferRoutines(
  command: TransferRoutinesCommand,
  tx: { move(fromPersonId: string, toPersonId: string): Promise<void> },
) {
  const { fromPersonId, toPersonId } = parseInput(
    transferRoutinesCommand,
    command,
  );
  await tx.move(fromPersonId, toPersonId);
}
