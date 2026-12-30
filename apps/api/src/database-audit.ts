import type { AccessOperation } from "@gemeinde/contracts/administration";
import { Prisma } from "@prisma/client";
import {
  auditSelect,
  auditSnapshot,
  sameRecord,
} from "./database-audit-policy";
import { delegateName, isErasable } from "./database-model-owners";

type Row = { id: string } & Record<string, unknown>;
type AuditQuery = { where: unknown; select?: Readonly<Record<string, true>> };
type AuditReads = {
  findMany(args: AuditQuery): Promise<Row[]>;
  findUnique(args: AuditQuery): Promise<Row | null>;
};

type AuditedWrite = {
  tx: Prisma.TransactionClient;
  actorId: string | null;
  model: Prisma.ModelName;
  operation: string;
  args: unknown;
  /** Runs the write itself. */
  query(args: unknown): Promise<unknown>;
  /** Runs the audit log insert with the audit owner. */
  asAuditOwner<T>(callback: () => Promise<T>): Promise<T>;
};

export function modelDelegate(client: Prisma.TransactionClient, name: string) {
  const delegate: unknown = Reflect.get(client, name);
  if (!delegate || typeof delegate !== "object")
    throw new Error("Missing Prisma model delegate: " + name);
  return delegate;
}

function auditReads(client: Prisma.TransactionClient, model: Prisma.ModelName) {
  // All audited Prisma models have an id and support these two reads.
  return modelDelegate(client, delegateName(model)) as AuditReads;
}

function whereOf(args: unknown): unknown {
  return args && typeof args === "object" ? Reflect.get(args, "where") : null;
}

const isDelete = ({ operation }: AuditedWrite) =>
  operation.startsWith("delete");

async function recordsBefore(write: AuditedWrite, reads: AuditReads) {
  const where: unknown = whereOf(write.args);
  const select = auditSelect(write.model);
  if (write.operation === "updateMany" || isDelete(write))
    return reads.findMany({ where, select });
  if (!where) return [];
  const previous = await reads.findUnique({ where, select });
  return previous ? [previous] : [];
}

/** Removes the contents of all earlier entries about the records. */
export async function eraseHistory(
  write: Pick<AuditedWrite, "tx" | "model" | "asAuditOwner">,
  recordIds: string[],
) {
  await write.asAuditOwner(() =>
    write.tx.auditLog.updateMany({
      where: { model: write.model, recordId: { in: recordIds } },
      data: { before: Prisma.DbNull, after: Prisma.DbNull },
    }),
  );
}

export type AccessEntry = {
  model: Prisma.ModelName;
  operation: AccessOperation;
  /** The record, or `all` for a list of records. */
  recordId: string;
  /** What was handed over, without any personal data. */
  details?: Prisma.InputJsonObject;
};

/** Logs that somebody saw data without changing it. */
export async function logAccess(
  write: Pick<AuditedWrite, "tx" | "actorId" | "asAuditOwner">,
  { details, ...entry }: AccessEntry,
) {
  await write.asAuditOwner(() =>
    write.tx.auditLog.create({
      data: {
        actorId: write.actorId,
        ...entry,
        after: details,
      },
    }),
  );
}

/** Logs that the records are gone; personal data leaves no contents behind. */
async function logDeletion(write: AuditedWrite, records: Row[]) {
  const erasable = isErasable(write.model);
  if (erasable && records.length)
    await eraseHistory(
      write,
      records.map(({ id }) => id),
    );
  for (const row of records)
    await logChange(write, {
      id: row.id,
      operation: "DELETE",
      before: erasable ? undefined : row,
    });
}

function writtenIds(operation: string, before: Row[], result: unknown) {
  if (operation === "updateMany") return before.map((row) => row.id);
  return [(result as Row).id];
}

type AuditedChange = {
  id: string;
  operation: "CREATE" | "UPDATE" | "DELETE";
  before?: Row;
  after?: Row;
};

async function logChange(write: AuditedWrite, change: AuditedChange) {
  await write.asAuditOwner(() =>
    write.tx.auditLog.create({
      data: {
        actorId: write.actorId,
        model: write.model,
        recordId: change.id,
        operation: change.operation,
        before: auditSnapshot(write.model, change.before),
        after: auditSnapshot(write.model, change.after),
      },
    }),
  );
}

/**
 * Runs a create, update or delete and logs one audit entry per changed record.
 * Returns the query result and whether any record changed.
 */
export async function auditWrite(write: AuditedWrite) {
  const reads = auditReads(write.tx, write.model);
  const before = await recordsBefore(write, reads);
  const result = await write.query(write.args);
  if (isDelete(write)) {
    await logDeletion(write, before);
    return { result, changed: before.length > 0 };
  }
  const after = await reads.findMany({
    where: { id: { in: writtenIds(write.operation, before, result) } },
    select: auditSelect(write.model),
  });
  let changed = false;
  for (const row of after) {
    const previous = before.find((candidate) => candidate.id === row.id);
    // Compare privately: the snapshots below omit protected fields.
    if (previous && sameRecord(previous, row)) continue;
    changed = true;
    await logChange(write, {
      id: row.id,
      operation: previous ? "UPDATE" : "CREATE",
      before: previous,
      after: row,
    });
  }
  return { result, changed };
}
