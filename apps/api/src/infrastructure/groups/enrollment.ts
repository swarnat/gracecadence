import { enrollMember, withdrawMember } from "@gemeinde/backend/groups";
import type { Database } from "../../database";
import type { GroupEnrollment } from "../../groups-use-cases";
import { membershipPeriods } from "./transactions";

export function createGroupEnrollment(db: Database): GroupEnrollment {
  return {
    enroll: (command) =>
      db.joinOwnedWrite("groups", (tx) =>
        enrollMember(command, membershipPeriods(tx), new Date()),
      ),
    withdraw: (command) =>
      db.joinOwnedWrite("groups", (tx) =>
        withdrawMember(command, membershipPeriods(tx), new Date()),
      ),
  };
}
