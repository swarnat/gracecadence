import type { AuditLog } from "@prisma/client";

export const AUDIT_READS = Symbol("audit reads");
export type PersonArchiveState = { id: string; archivedAt: Date | null };

export interface AuditReads {
  recent(take: number): Promise<AuditLog[]>;
  personChanges(personId: string): Promise<AuditLog[]>;
  /** How many changes the people made, and in which period. */
  activityOf(
    personIds: string[],
  ): Promise<{ entries: number; first: Date; last: Date } | null>;
  archivedPeopleAt(
    people: PersonArchiveState[],
    at: Date,
  ): Promise<ReadonlySet<string>>;
}
