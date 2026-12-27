import { enrollMember } from "@gemeinde/backend/groups";
import type { Database } from "../../database";
import type { GroupEnrollment } from "../../groups-use-cases";
import { membershipPeriods } from "./transactions";

export function createGroupEnrollment(db: Database): GroupEnrollment {
  return (command) =>
    db.joinOwnedWrite("groups", (tx) =>
      enrollMember(command, membershipPeriods(tx), new Date()),
    );
}
