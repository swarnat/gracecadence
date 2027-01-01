import { transferRoutines } from "@gemeinde/backend/routines";
import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import type { TransferRoutinesCommand } from "@gemeinde/contracts/routines";
import { systemClock } from "@gemeinde/foundation";
import type { RoutineDatabase } from "./ports";

/** Removes the runs of the people; their routines go on without them. */
export const createRoutineErasure =
  (db: RoutineDatabase) => (personIds: string[]) =>
    db.joinOwnedWrite("routines", async ({ routine, routineRun }) => {
      const theirs = { in: personIds };
      await routineRun.deleteMany({ where: { personId: theirs } });
      await routine.updateMany({
        where: { responsibleId: theirs },
        data: { responsibleId: null },
      });
    });

export const createRoutineTransfers =
  (db: RoutineDatabase) => (command: TransferRoutinesCommand) =>
    db.joinOwnedWrite("routines", ({ routine, routineRun }) =>
      transferRoutines(command, {
        async move(personId, toPersonId) {
          await routineRun.updateMany({
            where: { personId },
            data: { personId: toPersonId },
          });
          await routine.updateMany({
            where: { responsibleId: personId },
            data: { responsibleId: toPersonId },
          });
        },
        async runs(personId) {
          const rows = await routineRun.findMany({
            where: { personId, outcome: { not: "SKIPPED" } },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          });
          return rows.map(({ id, routineId, dueOn, outcome }) => ({
            id,
            routineId,
            dueOn: dueOn.toISOString(),
            waiting: outcome === "WAITING",
          }));
        },
        async finish(id, outcome) {
          await routineRun.update({
            where: { id },
            data: { outcome, finishedAt: systemClock.now() },
          });
        },
      }),
    );

export const createRoutineDisclosure =
  (db: RoutineDatabase): DisclosureOf<"routines"> =>
  (personIds) =>
    db.readOwned("routines", async (tx) => {
      const theirs = { in: personIds };
      const runs = await tx.routineRun.findMany({
        where: { personId: theirs },
        select: {
          createdAt: true,
          outcome: true,
          routine: { select: { name: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      });
      const responsible = await tx.routine.findMany({
        where: { responsibleId: theirs },
        select: { name: true },
        orderBy: { name: "asc" },
      });
      return {
        routines: [
          ...runs.map(({ routine, createdAt, outcome }) => ({
            taskPart: "ABOUT" as const,
            name: routine.name,
            createdAt: createdAt.toISOString(),
            outcome,
          })),
          ...responsible.map(({ name }) => ({
            taskPart: "RESPONSIBLE" as const,
            name,
            createdAt: null,
            outcome: null,
          })),
        ],
      };
    });
