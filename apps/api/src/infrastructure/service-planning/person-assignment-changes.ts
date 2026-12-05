import {
  changePersonAssignments,
  checkPersonAssignmentConflicts,
} from "@gemeinde/backend/service-planning";
import type { Prisma } from "@prisma/client";
import type { Database } from "../../database";
import {
  activeAssignmentStates,
  recordAssignmentAnswer,
} from "../../service-assignment-record";
import type { PersonAssignmentChanges } from "../../service-planning-command";

export function createPersonAssignmentChanges(
  db: Database,
): PersonAssignmentChanges {
  const upcomingAssignments =
    (tx: Pick<Prisma.TransactionClient, "assignmentAttempt">) =>
    (ids: string[], now: Date) =>
      tx.assignmentAttempt.findMany({
        where: {
          personId: { in: ids },
          supersededAt: null,
          OR: [
            { state: { in: ["ACCEPTED", "SWAP_PENDING"] } },
            { state: "REQUESTED", expiresAt: { gt: now } },
          ],
          position: {
            archivedAt: null,
            event: {
              archivedAt: null,
              appointment: { archivedAt: null, endsAt: { gt: now } },
            },
          },
        },
        select: {
          personId: true,
          position: { select: { eventId: true, serviceId: true } },
        },
      });

  return {
    checkConflicts: (query) =>
      db.joinOwnedWrite("service-planning", (tx) =>
        checkPersonAssignmentConflicts(query, upcomingAssignments(tx)),
      ),
    change: (command) =>
      db.joinOwnedWrite("service-planning", (tx) =>
        changePersonAssignments(command, {
          releasableAssignments: (personId, positions) =>
            tx.assignmentAttempt.findMany({
              where: {
                personId,
                supersededAt: null,
                state: {
                  in:
                    positions === "requested"
                      ? ["REQUESTED"]
                      : [...activeAssignmentStates],
                },
                position: {
                  archivedAt: null,
                  event: { appointment: { startsAt: { gt: new Date() } } },
                },
              },
              select: { id: true, positionId: true },
            }),
          decline: (attempt) => recordAssignmentAnswer(tx, attempt, "DECLINED"),
          async transferAssignments(fromPersonId, toPersonId) {
            await tx.assignmentAttempt.updateMany({
              where: { personId: fromPersonId },
              data: { personId: toPersonId },
            });
          },
        }),
      ),
  };
}
