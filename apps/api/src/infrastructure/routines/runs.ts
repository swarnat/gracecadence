import {
  recordRoutineEvent,
  runRoutine,
  type LoadedRun,
  type RunTransaction,
} from "@gemeinde/backend/routines";
import type { RoutineEvent } from "@gemeinde/contracts/routines";
import { parishDay, shiftDay, systemClock } from "@gemeinde/foundation";
import type { RoutineDatabase, RoutinePorts, Tx } from "./ports";
import { definitionOf, personName, triggerOf } from "./records";

const waiting = { outcome: "WAITING" } as const;

/** Records what an event starts, in the transaction that causes it. */
export const createRoutineEvents =
  (db: RoutineDatabase, ports: RoutinePorts) => (event: RoutineEvent) =>
    db.joinOwnedWrite("routines", (tx) =>
      recordRoutineEvent(event, {
        today: () => ports.days.today(),
        async routines(groupId) {
          const rows = await tx.routine.findMany({
            where: { groupId, archivedAt: null },
            orderBy: { id: "asc" },
          });
          return rows.map((row) => ({ id: row.id, trigger: triggerOf(row) }));
        },
        async createRun({ routineId, eventId, personId, dueOn }) {
          const day = ports.days.write(dueOn);
          const known = await tx.routineRun.findFirst({
            where: {
              routineId,
              OR: [{ eventId }, { personId, dueOn: day, ...waiting }],
            },
            select: { id: true },
          });
          if (known) return null;
          return tx.routineRun.create({
            data: {
              routineId,
              eventId,
              personId,
              dueOn: day,
            },
            select: { id: true },
          });
        },
        queue: (runId) => ports.queueRun(runId),
      }),
    );

/** The state of the person on a day, in the terms of the trigger. */
async function stateOf(
  tx: Tx,
  ports: RoutinePorts,
  { personId, groupId }: { personId: string; groupId: string | null },
  on: string,
) {
  if (!groupId) {
    const person = await tx.person.findUnique({
      where: { id: personId },
      select: { statusId: true },
    });
    return person?.statusId ?? null;
  }
  const day = ports.days.write(on);
  const membership = await tx.membership.findFirst({
    where: {
      groupId,
      personId,
      archivedAt: null,
      validFrom: { lte: day },
      OR: [{ validTo: null }, { validTo: { gt: day } }],
    },
    select: { state: true },
  });
  return membership?.state ?? "LEFT";
}

const runTransaction = (tx: Tx, ports: RoutinePorts): RunTransaction => ({
  async claim(id): Promise<LoadedRun | null> {
    // Writing first makes a second worker wait for the end of this one.
    const { count } = await tx.routineRun.updateMany({
      where: { id, ...waiting },
      data: waiting,
    });
    if (!count) return null;
    const run = await tx.routineRun.findUniqueOrThrow({
      where: { id },
      include: { routine: true },
    });
    const { personId, routine } = run;
    const dueOn = ports.days.read(run.dueOn);
    const person = await tx.person.findFirst({
      where: { id: personId, archivedAt: null },
      select: { ...personName, email: true },
    });
    const { groupId, templateId } = routine;
    const group =
      groupId &&
      (await tx.group.findUniqueOrThrow({
        where: { id: groupId },
        select: { name: true, state: true },
      }));
    const template =
      templateId &&
      (await tx.mailTemplate.findUniqueOrThrow({
        where: { id: templateId },
        select: { subject: true, text: true },
      }));
    const stateOn = (day: string) =>
      stateOf(tx, ports, { personId, groupId }, day);
    return {
      id,
      dueOn,
      person,
      group: group
        ? { name: group.name, archived: group.state === "ARCHIVED" }
        : null,
      state: await stateOn(ports.days.today()),
      transition:
        groupId && parishDay(run.createdAt) < dueOn
          ? {
              from: await stateOn(shiftDay(dueOn, -1)),
              to: await stateOn(dueOn),
            }
          : undefined,
      routine: { ...definitionOf(routine), archived: !!routine.archivedAt },
      template: template || null,
    };
  },
  async finish(id, outcome) {
    await tx.routineRun.update({
      where: { id },
      data: { outcome, finishedAt: systemClock.now() },
    });
  },
  sendMail: (runId, mail) => ports.sendMail(runId, mail),
  createFollowUp: (input) => ports.createFollowUp(input),
});

export const createRoutineRunner =
  (db: RoutineDatabase, ports: RoutinePorts) => (runId: string) =>
    runRoutine(runId, {
      today: () => ports.days.today(),
      render: ports.render,
      inTransaction: (work) =>
        db.writeOwned("routines", null, (tx) =>
          work(runTransaction(tx, ports)),
        ),
    });

/** Starts what takes effect today and what failed before. */
export const createRoutineSweep =
  (db: RoutineDatabase, ports: RoutinePorts) => () =>
    db.writeOwned("routines", null, async (tx) => {
      const due = await tx.routineRun.findMany({
        where: {
          ...waiting,
          dueOn: { lte: ports.days.write(ports.days.today()) },
        },
        select: { id: true },
      });
      for (const { id } of due) await ports.queueRun(id);
    });
