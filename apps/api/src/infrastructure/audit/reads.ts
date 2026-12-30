import { accessOperation } from "@gemeinde/contracts/administration";
import type { Prisma } from "@prisma/client";
import type { AuditReads, PersonArchiveState } from "../../audit-reads";
import type { Database } from "../../database";

const orderBy = [
  { at: "desc" },
  { id: "desc" },
] satisfies Prisma.AuditLogOrderByWithRelationInput[];

/** The archive time as milliseconds; NaN when the person is not archived. */
function archiveTime(archived: unknown) {
  if (typeof archived === "string") return Date.parse(archived);
  if (archived instanceof Date) return +archived;
  return Number.NaN;
}

/** The archive time recorded in an audit snapshot, if it has one. */
function auditedArchive(audit: Prisma.JsonValue | undefined) {
  if (audit && typeof audit === "object" && !Array.isArray(audit))
    return Object.hasOwn(audit, "archivedAt")
      ? { archivedAt: audit.archivedAt }
      : null;
  return null;
}

async function archivedPeopleAt(
  db: Pick<Prisma.TransactionClient, "auditLog">,
  people: PersonArchiveState[],
  at: Date,
) {
  if (!people.length) return new Set<string>();
  const entries = await db.auditLog.findMany({
    where: {
      model: "Person",
      recordId: { in: [...new Set(people.map((person) => person.id))] },
      at: { lte: at },
      // Tells who saw the data, not how it was.
      operation: { notIn: accessOperation.options },
    },
    orderBy,
    distinct: ["recordId"],
    select: { recordId: true, after: true },
  });
  const latest = new Map(entries.map((entry) => [entry.recordId, entry.after]));
  return new Set(
    people.flatMap((person) => {
      const archived = (auditedArchive(latest.get(person.id)) ?? person)
        .archivedAt;
      return archiveTime(archived) <= +at ? [person.id] : [];
    }),
  );
}

export function createAuditReads(db: Database): AuditReads {
  return {
    recent: (take) =>
      db.readOwned("audit", ({ auditLog }) =>
        auditLog.findMany({ orderBy, take }),
      ),
    personChanges: (personId) =>
      db.readOwned("audit", ({ auditLog }) =>
        auditLog.findMany({
          where: { model: "Person", recordId: personId },
          orderBy,
        }),
      ),
    accessLogged: (access, since) =>
      db.readOwned(
        "audit",
        async ({ auditLog }) =>
          !!(await auditLog.findFirst({
            where: { ...access, model: "Person", at: { gte: since } },
            select: { id: true },
          })),
      ),
    async activityOf(personIds) {
      const { _count, _min, _max } = await db.readOwned(
        "audit",
        ({ auditLog }) =>
          auditLog.aggregate({
            where: { actorId: { in: personIds } },
            _count: true,
            _min: { at: true },
            _max: { at: true },
          }),
      );
      return _min.at && _max.at
        ? { entries: _count, first: _min.at, last: _max.at }
        : null;
    },
    archivedPeopleAt: (people, at) =>
      db.readOwned("audit", (tx) => archivedPeopleAt(tx, people, at)),
  };
}
