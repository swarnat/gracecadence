import type { AuditLog } from "@prisma/client";

export const AUDIT_READS = Symbol("audit reads");
export type PersonArchiveState = { id: string; archivedAt: Date | null };

export interface AuditReads {
  recent(take: number): Promise<AuditLog[]>;
  personChanges(personId: string): Promise<AuditLog[]>;
  archivedPeopleAt(
    people: PersonArchiveState[],
    at: Date,
  ): Promise<ReadonlySet<string>>;
}
