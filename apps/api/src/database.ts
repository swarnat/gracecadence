import { AsyncLocalStorage } from "node:async_hooks";
import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  auditWrite,
  eraseHistory,
  logAccess,
  modelDelegate,
  type AccessEntry,
} from "./database-audit";
import { isAudited } from "./database-audit-policy";
import {
  assertModelDelete,
  assertModelRead,
  assertModelWrite,
  isErasable,
  modelDelegates,
  type DatabaseReadOwner,
  type DatabaseWriteOwner,
} from "./database-model-owners";
import {
  isRetryable,
  runAfterCommit,
  transactionPolicy,
} from "./database-transaction";

type Transaction = Prisma.TransactionClient;
const readOperations = [
  "findFirst",
  "findFirstOrThrow",
  "findUnique",
  "findUniqueOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
] as const;
type ReadOperation = (typeof readOperations)[number];
const allowedReadOperations: ReadonlySet<string> = new Set(readOperations);
const auditedWrites: ReadonlySet<string> = new Set([
  "create",
  "update",
  "updateMany",
  "upsert",
]);

/**
 * Database filter for a text in upper or lower case. The database compares
 * with a pattern, so its wildcards are escaped; "a_b" must not find "a.b".
 */
export const sameText = (value: string) =>
  ({
    equals: value.replaceAll(/[\\_%]/gu, String.raw`\$&`),
    mode: "insensitive",
  }) as const;

export type DatabaseReadClient = {
  [
    Model in keyof Transaction as Model extends `$${string}` ? never : Model
  ]: Pick<Transaction[Model], Extract<keyof Transaction[Model], ReadOperation>>;
};

type WriteContext = {
  tx: Transaction;
  actorId: string | null;
  changes: boolean;
  afterCommit: (() => void)[];
};
type WriteOwnerScope = DatabaseWriteOwner | "audit";

const rawWritesReserved =
  "Raw database writes are reserved for the queue adapter";

/** How the database hook treats a model operation. */
function classifyOperation(operation: string) {
  if (operation.startsWith("delete")) return "delete";
  if (auditedWrites.has(operation)) return "audited-write";
  if (operation.startsWith("create") || operation.startsWith("update"))
    return "unaudited-write";
  return "read";
}

function rejectRawWrite(): never {
  throw new Error(rawWritesReserved);
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

@Injectable()
export class Database implements OnApplicationShutdown {
  private readonly context = new AsyncLocalStorage<WriteContext>();
  private readonly writeOwner = new AsyncLocalStorage<WriteOwnerScope>();
  private readonly readOwner = new AsyncLocalStorage<DatabaseReadOwner>();
  private readonly namedRead = new AsyncLocalStorage<true>();
  private readonly writeCheck = new AsyncLocalStorage<() => Promise<void>>();
  private readonly base = new PrismaClient();
  private readonly extended = this.base.$extends({
    query: {
      $executeRaw: rejectRawWrite,
      $executeRawUnsafe: rejectRawWrite,
      $queryRaw: ({ args, query }) => {
        if (!this.namedRead.getStore())
          throw new Error("Use a named database read for raw SQL");
        return query(args);
      },
      $queryRawUnsafe: ({ args, query }) => {
        if (!this.mayUseQueueSql()) rejectRawWrite();
        return query(args);
      },
      $allModels: {
        $allOperations: ({ model, operation, args, query }) =>
          this.guardOperation(model, operation, args, query),
      },
    },
  });
  revision = 0;

  get client(): Transaction {
    return (
      this.context.getStore()?.tx ?? (this.extended as unknown as Transaction)
    );
  }

  /** pg-boss writes its own tables inside the mail owner's transaction. */
  private mayUseQueueSql() {
    return (
      !this.readOwner.getStore() &&
      this.writeOwner.getStore() === "mail" &&
      !!this.context.getStore()
    );
  }

  private async guardOperation(
    model: Prisma.ModelName,
    operation: string,
    args: unknown,
    query: (args: unknown) => Promise<unknown>,
  ) {
    switch (classifyOperation(operation)) {
      case "delete":
        assertModelDelete(model, operation);
        return this.auditedWrite(model, operation, args, query);
      case "unaudited-write":
        throw new Error("Use audited write operations");
      case "read":
        assertModelRead(
          this.readOwner.getStore() ?? this.writeOwner.getStore(),
          model,
          args,
        );
        return query(args);
      case "audited-write":
        return this.auditedWrite(model, operation, args, query);
    }
  }

  private async auditedWrite(
    model: Prisma.ModelName,
    operation: string,
    args: unknown,
    query: (args: unknown) => Promise<unknown>,
  ) {
    if (this.readOwner.getStore())
      throw new Error("Database read scopes cannot write");
    const context = this.context.getStore();
    if (!context) throw new Error("Use Database.writeOwned for mutations");
    const owner = this.writeOwner.getStore();
    assertModelWrite(owner, model, args);
    assertModelRead(owner, model, args);
    if (!isAudited(model)) return query(args);
    const { result, changed } = await auditWrite({
      tx: context.tx,
      actorId: context.actorId,
      model,
      operation,
      args,
      query,
      asAuditOwner: (callback) => this.asAuditOwner(callback),
    });
    context.changes ||= changed;
    return result;
  }

  /** Awaits inside the scope: Prisma queries start lazily on await. */
  private asAuditOwner<T>(callback: () => Promise<T>) {
    return this.writeOwner.run("audit", async () => await callback());
  }

  /**
   * Removes the contents of all audit entries about records that stay but
   * lost personal data, also those of the current transaction.
   */
  async forgetHistory(model: Prisma.ModelName, recordIds: string[]) {
    if (!isErasable(model))
      throw new Error("The audit log keeps the contents of " + model);
    await eraseHistory(
      {
        tx: this.requireWriteTransaction(),
        model,
        asAuditOwner: (callback) => this.asAuditOwner(callback),
      },
      recordIds,
    );
  }

  /** Logs in the current transaction that the actor saw data. */
  async logAccess(entry: AccessEntry) {
    await logAccess(
      {
        tx: this.requireWriteTransaction(),
        actorId: this.context.getStore()?.actorId ?? null,
        asAuditOwner: (callback) => this.asAuditOwner(callback),
      },
      entry,
    );
  }

  async readOwned<T>(
    owner: DatabaseReadOwner,
    callback: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.readOwner.run(owner, async () => await callback(this.client));
  }

  /**
   * Runs a raw SQL read of a module. The module's adapter owns the statement;
   * the database only checks that the read is named.
   */
  async rawRead<T>(owner: DatabaseReadOwner, sql: Prisma.Sql): Promise<T[]> {
    return this.readOwner.run(owner, () =>
      this.namedRead.run(true, async () => this.client.$queryRaw<T[]>(sql)),
    );
  }

  readClient(owner: DatabaseReadOwner): DatabaseReadClient {
    // Resolve each read at execution time so calls inside a write use its snapshot.
    const client = new Proxy<object>(
      {},
      {
        get: (_client, name) =>
          typeof name === "string" && modelDelegates.has(name)
            ? this.readDelegate(owner, name)
            : undefined,
      },
    );
    return client as DatabaseReadClient;
  }

  private readDelegate(owner: DatabaseReadOwner, delegateName: string) {
    return new Proxy<object>(
      {},
      {
        get: (_delegate, operation) => {
          if (
            typeof operation !== "string" ||
            !allowedReadOperations.has(operation)
          )
            return undefined;
          return (...args: unknown[]) =>
            this.readOwned(owner, (tx) => {
              const delegate = modelDelegate(tx, delegateName);
              const read: unknown = Reflect.get(delegate, operation);
              if (typeof read !== "function")
                throw new Error("Missing Prisma read operation: " + operation);
              return Reflect.apply(read, delegate, args) as Promise<unknown>;
            });
        },
      },
    );
  }

  private requireWriteTransaction(): Transaction {
    const active = this.context.getStore();
    if (!active) throw new Error("An active write transaction is required");
    return active.tx;
  }

  async joinOwnedWrite<T>(
    owner: DatabaseWriteOwner,
    callback: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    const tx = this.requireWriteTransaction();
    // Start lazy Prisma promises while the owner's scope is active.
    return this.writeOwner.run(owner, async () => await callback(tx));
  }

  attribute(actorId: string) {
    const active = this.context.getStore();
    if (!active) throw new Error("No active audit transaction");
    active.actorId ??= actorId;
  }

  withWriteCheck<T>(check: () => Promise<void>, fn: () => T): T {
    return this.writeCheck.run(check, fn);
  }

  pruneRateBuckets(now: Date) {
    return this.base.rateBucket.deleteMany({
      where: { expiresAt: { lte: now } },
    });
  }

  /** Not a change anybody has to follow, so the audit log leaves it out. */
  async touchSession(id: string, lastUsedAt: Date, before: Date) {
    await this.base.session.updateMany({
      where: { id, lastUsedAt: { lte: before } },
      data: { lastUsedAt },
    });
  }

  /** Waits for an exclusive lock on the key and holds it until the commit. */
  async lockUntilCommit(key: string) {
    if (!this.context.getStore()) throw new Error("No active transaction");
    await this.namedRead.run(
      true,
      async () =>
        this.client
          .$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`,
    );
  }

  /** Runs the effect after the current transaction commits, or now. */
  afterCommit(effect: () => void) {
    const active = this.context.getStore();
    if (active) active.afterCommit.push(effect);
    else runAfterCommit([effect]);
  }

  async writeOwned<T>(
    owner: DatabaseWriteOwner,
    actorId: string | null,
    callback: (tx: Transaction) => Promise<T>,
    authorize?: () => Promise<void>,
  ): Promise<T> {
    if (this.context.getStore()) {
      await authorize?.();
      return this.joinOwnedWrite(owner, callback);
    }
    for (let attempt = 0; ; attempt += 1) {
      try {
        const { result, state } = await this.transaction(owner, actorId, () =>
          this.runAuthorized(actorId, authorize, () =>
            this.joinOwnedWrite(owner, callback),
          ),
        );
        if (state.changes) this.revision++;
        runAfterCommit(state.afterCommit);
        return result;
      } catch (error) {
        if (!isRetryable(owner, error, attempt)) throw error;
        await wait(transactionPolicy.backoff(attempt));
      }
    }
  }

  private async runAuthorized<T>(
    actorId: string | null,
    authorize: (() => Promise<void>) | undefined,
    work: () => Promise<T>,
  ) {
    if (actorId) await (authorize ?? this.writeCheck.getStore())?.();
    return work();
  }

  private async transaction<T>(
    owner: DatabaseWriteOwner,
    actorId: string | null,
    work: () => Promise<T>,
  ) {
    const started: { state?: WriteContext } = {};
    const result = await this.extended.$transaction(
      (tx) => {
        const state: WriteContext = {
          tx: tx as unknown as Transaction,
          actorId,
          changes: false,
          afterCommit: [],
        };
        started.state = state;
        return this.context.run(state, work);
      },
      {
        isolationLevel: transactionPolicy.isolationLevel,
        timeout: transactionPolicy.timeout,
      },
    );
    const { state } = started;
    if (!state) throw new Error("Transaction for " + owner + " did not run");
    return { result, state };
  }

  onApplicationShutdown() {
    return this.base.$disconnect();
  }
}
