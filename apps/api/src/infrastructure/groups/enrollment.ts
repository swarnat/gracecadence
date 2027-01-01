import { enrollMember, withdrawMember } from "@gemeinde/backend/groups";
import type { Database } from "../../database";
import type { GroupEnrollment } from "../../groups-use-cases";
import type { RoutineEvents } from "../../routines-use-cases";
import { canAddPerson, membershipPeriods } from "./transactions";

export function createGroupEnrollment(
  db: Database,
  startRoutines: RoutineEvents,
): GroupEnrollment {
  return {
    mayEnroll: (actor, personId, groupId) =>
      db.joinOwnedWrite("groups", (tx) =>
        canAddPerson(tx, actor, personId, groupId),
      ),
    enroll: (command) =>
      db.joinOwnedWrite("groups", (tx) =>
        enrollMember(command, membershipPeriods(tx, startRoutines), new Date()),
      ),
    withdraw: (command) =>
      db.joinOwnedWrite("groups", (tx) =>
        withdrawMember(
          command,
          membershipPeriods(tx, startRoutines),
          new Date(),
        ),
      ),
  };
}
