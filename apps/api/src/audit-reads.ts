import type { AccessOperation } from "@gemeinde/contracts/administration";
import type { AuditLog } from "@prisma/client";

export const AUDIT_READS = Symbol("audit reads");
export type PersonArchiveState = { id: string; archivedAt: Date | null };

export interface AuditReads {
  recent(take: number): Promise<AuditLog[]>;
  personChanges(personId: string): Promise<AuditLog[]>;
  /** Whether the log says since then that the actor saw the record. */
  accessLogged(
    access: { actorId: string; operation: AccessOperation; recordId: string },
    since: Date,
  ): Promise<boolean>;
  /** How many changes the people made, and in which period. */
  activityOf(
    personIds: string[],
  ): Promise<{ entries: number; first: Date; last: Date } | null>;
  archivedPeopleAt(
    people: PersonArchiveState[],
    at: Date,
  ): Promise<ReadonlySet<string>>;
}
