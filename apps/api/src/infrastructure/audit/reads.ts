import type { Prisma } from "@prisma/client";
import type { AuditReads, PersonArchiveState } from "../../audit-reads";
import type { Database } from "../../database";

const orderBy = [
  { at: "desc" },
  { id: "desc" },
] satisfies Prisma.AuditLogOrderByWithRelationInput[];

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
    },
    orderBy,
    distinct: ["recordId"],
    select: { recordId: true, after: true },
  });
  const latest = new Map(entries.map((entry) => [entry.recordId, entry.after]));
  return new Set(
    people.flatMap((person) => {
      const audit = latest.get(person.id);
      const archived =
        audit &&
        typeof audit === "object" &&
        !Array.isArray(audit) &&
        Object.hasOwn(audit, "archivedAt")
          ? audit.archivedAt
          : person.archivedAt;
      const time =
        typeof archived === "string"
          ? Date.parse(archived)
          : archived instanceof Date
            ? +archived
            : Number.NaN;
      return time <= +at ? [person.id] : [];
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
    archivedPeopleAt: (people, at) =>
      db.readOwned("audit", (tx) => archivedPeopleAt(tx, people, at)),
  };
}
