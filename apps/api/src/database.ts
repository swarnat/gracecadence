import { AsyncLocalStorage } from "node:async_hooks";
import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  assertModelRead,
  assertModelWrite,
  modelDelegates,
  type DatabaseReadOwner,
  type DatabaseWriteOwner,
} from "./database-model-owners";

type Row = { id: string } & Record<string, unknown>;
type AuditQuery = { where: unknown; select?: Record<string, true> };
type Delegate = {
  findMany(args: AuditQuery): Promise<Row[]>;
  findUnique(args: AuditQuery): Promise<Row | null>;
};
const documentFileMetadata = {
  id: true,
  documentId: true,
  kind: true,
  mediaType: true,
  size: true,
  checksum: true,
} as const;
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

const secrets = new Set([
  "digest",
  "passwordHash",
  "totpSecret",
  "totpPending",
  "totpStep",
  "encrypted",
]);
const operations = new Set(["create", "update", "updateMany", "upsert"]);
const customDataSecrets: Partial<Record<Prisma.ModelName, readonly string[]>> =
  {
    EventAgenda: ["items"],
    EventCustomData: ["values"],
    EventCustomEntry: ["title", "values"],
    EventType: ["eventFields", "entryFields", "agendaTemplate", "agendaBlocks"],
    Absence: ["reason"],
  };

function snapshot(model: Prisma.ModelName, record?: Row) {
  if (!record) return Prisma.DbNull;
  return JSON.parse(
    JSON.stringify(record, (key, value: unknown) => {
      if (secrets.has(key) || customDataSecrets[model]?.includes(key))
        return value == null ? null : "[geschützt]";
      return typeof value === "bigint" ? value.toString() : value;
    }),
  ) as Prisma.InputJsonValue;
}

function modelDelegate(client: Transaction, name: string) {
  const delegate: unknown = Reflect.get(client, name);
  if (!delegate || typeof delegate !== "object")
    throw new Error("Missing Prisma model delegate: " + name);
  return delegate;
}

function auditDelegate(client: Transaction, model: Prisma.ModelName) {
  const name = model.charAt(0).toLowerCase() + model.slice(1);
  const delegate = modelDelegate(client, name);
  // All audited Prisma models have an id and support these two reads.
  return delegate as Delegate;
}

@Injectable()
export class Database implements OnApplicationShutdown {
  private readonly context = new AsyncLocalStorage<WriteContext>();
  private readonly writeOwner = new AsyncLocalStorage<
    DatabaseWriteOwner | "audit"
  >();
  private readonly readOwner = new AsyncLocalStorage<DatabaseReadOwner>();
  private readonly namedRead = new AsyncLocalStorage<true>();
  private readonly writeCheck = new AsyncLocalStorage<() => Promise<void>>();
  private readonly base = new PrismaClient();
  private readonly extended = this.base.$extends({
    query: {
      $executeRaw() {
        throw new Error(
          "Raw database writes are reserved for the queue adapter",
        );
      },
      $executeRawUnsafe() {
        throw new Error(
          "Raw database writes are reserved for the queue adapter",
        );
      },
      $queryRaw: ({ args, query }) => {
        if (!this.namedRead.getStore())
          throw new Error("Use a named database read for raw SQL");
        return query(args);
      },
      $queryRawUnsafe: ({ args, query }) => {
        if (
          this.readOwner.getStore() ||
          this.writeOwner.getStore() !== "mail" ||
          !this.context.getStore()
        )
          throw new Error(
            "Raw database writes are reserved for the queue adapter",
          );
        return query(args);
      },
      $allModels: {
        $allOperations: async ({ model, operation, args, query }) => {
          if (operation.startsWith("delete"))
            throw new Error("Use archival for database records");
          if (!operations.has(operation)) {
            if (
              operation.startsWith("create") ||
              operation.startsWith("update")
            ) {
              throw new Error("Use audited write operations");
            }
            assertModelRead(
              this.readOwner.getStore() ?? this.writeOwner.getStore(),
              model,
              args,
            );
            return query(args);
          }
          if (this.readOwner.getStore())
            throw new Error("Database read scopes cannot write");
          const context = this.context.getStore();
          if (!context)
            throw new Error("Use Database.writeOwned for mutations");
          const owner = this.writeOwner.getStore();
          assertModelWrite(owner, model, args);
          assertModelRead(owner, model, args);
          if (model === "AuditLog" || model === "RateBucket")
            return query(args);
          const { where } = args as { where?: unknown };
          const rows = auditDelegate(context.tx, model);
          const select: Record<string, true> | undefined =
            model === "DocumentFile"
              ? documentFileMetadata
              : model === "Song"
                ? ({
                    id: true,
                    fileName: true,
                    title: true,
                    author: true,
                    melody: true,
                    youtubeUrl: true,
                    spotifyUrl: true,
                    songSelectUrl: true,
                    tagIds: true,
                  } as const)
                : model === "SongArrangement"
                  ? ({
                      id: true,
                      songId: true,
                      name: true,
                      defaultKey: true,
                      songBeamerVariant: true,
                      verseOrder: true,
                      scoreSize: true,
                      scoreChecksum: true,
                      archivedAt: true,
                    } as const)
                  : undefined;
          let before: Row[] = [];
          if (operation === "updateMany")
            before = await rows.findMany({ where, select });
          else if (where) {
            const previous = await rows.findUnique({ where, select });
            if (previous) before = [previous];
          }
          const result = await query(args);
          const ids =
            operation === "updateMany"
              ? before.map((row) => row.id)
              : [(result as Row).id];
          const after = await rows.findMany({
            where: { id: { in: ids } },
            select,
          });
          let changed = false;
          for (const row of after) {
            const previous = before.find(
              (candidate) => candidate.id === row.id,
            );
            // Keep the comparison private. The snapshots omit credentials and token digests.
            if (
              previous &&
              JSON.stringify(previous, (_, value: unknown) =>
                typeof value === "bigint" ? value.toString() : value,
              ) ===
                JSON.stringify(row, (_, value: unknown) =>
                  typeof value === "bigint" ? value.toString() : value,
                )
            )
              continue;
            changed = true;
            await this.writeOwner.run("audit", async () => {
              await context.tx.auditLog.create({
                data: {
                  actorId: context.actorId,
                  model,
                  recordId: row.id,
                  operation: previous ? "UPDATE" : "CREATE",
                  before: snapshot(model, previous),
                  after: snapshot(model, row),
                },
              });
            });
          }
          context.changes ||= changed;
          return result;
        },
      },
    },
  });
  revision = 0;

  get client(): Transaction {
    return (
      this.context.getStore()?.tx ?? (this.extended as unknown as Transaction)
    );
  }

  async readOwned<T>(
    owner: DatabaseReadOwner,
    callback: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.readOwner.run(owner, async () => await callback(this.client));
  }

  readClient(owner: DatabaseReadOwner): DatabaseReadClient {
    // Resolve each read at execution time so calls inside a write use its snapshot.
    return new Proxy({} as DatabaseReadClient, {
      get: (_client, delegateName) => {
        if (
          typeof delegateName !== "string" ||
          !modelDelegates.has(delegateName)
        )
          return undefined;
        return new Proxy(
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
                    throw new Error(
                      "Missing Prisma read operation: " + operation,
                    );
                  return Reflect.apply(
                    read,
                    delegate,
                    args,
                  ) as Promise<unknown>;
                });
            },
          },
        );
      },
    });
  }

  async agendaIdsForPerson(personId: string): Promise<string[]> {
    return this.namedRead.run(true, async () => {
      const rows = await this.client.$queryRaw<{ id: string }[]>`
        SELECT id FROM "EventAgenda"
        WHERE items @> jsonb_build_array(
          jsonb_build_object('tasks', jsonb_build_array(jsonb_build_object('personId', ${personId}::text)))
        )
      `;
      return rows.map(({ id }) => id);
    });
  }

  searchSongIndex(
    term: string,
    tag: string | null,
    offset: number,
    limit: number,
  ) {
    const literal = "%" + term.replace(/[\\%_]/g, "\\$&") + "%";
    return this.namedRead.run(
      true,
      async () =>
        this.client.$queryRaw<
          {
            id: string;
            fileName: string;
            title: string;
            author: string;
            melody: string;
            tagIds: string[];
          }[]
        >`
        SELECT id, "fileName", title, author, melody, "tagIds"
        FROM "Song"
        CROSS JOIN (
          SELECT plainto_tsquery('public.german_unaccent'::regconfig, ${term}) AS terms,
                 public.song_search_text(${term}) AS pattern,
                 public.song_search_text(${literal}) AS literal
        ) AS query
        WHERE ("search" @@ query.terms
          OR public.song_search_text(title || ' ' || author || ' ' || melody || ' ' || lyrics) LIKE query.literal
          OR public.song_search_text(title || ' ' || author || ' ' || melody || ' ' || lyrics) %> query.pattern)
          AND (${tag}::text IS NULL OR "tagIds" @> ARRAY[${tag}::text])
        ORDER BY (public.song_search_text(title) LIKE query.literal) DESC,
                 (public.song_search_text(title) %> query.pattern) DESC,
                 ts_rank_cd("search", query.terms) DESC,
                 word_similarity(query.pattern, public.song_search_text(title || ' ' || author || ' ' || melody || ' ' || lyrics)) DESC,
                 title, id
        OFFSET ${offset} LIMIT ${limit}
      `,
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

  afterCommit(effect: () => void) {
    const active = this.context.getStore();
    if (active) active.afterCommit.push(effect);
    else effect();
  }

  async writeOwned<T>(
    owner: DatabaseWriteOwner,
    actorId: string | null,
    callback: (tx: Transaction) => Promise<T>,
    authorize?: () => Promise<void>,
  ): Promise<T> {
    const active = this.context.getStore();
    if (active) {
      await authorize?.();
      return this.joinOwnedWrite(owner, callback);
    }
    for (let attempt = 0; ; attempt += 1) {
      let state: WriteContext | undefined;
      let result: T;
      try {
        result = await this.extended.$transaction(
          (tx) => {
            state = {
              tx: tx as unknown as Transaction,
              actorId,
              changes: false,
              afterCommit: [],
            };
            return this.context.run(state, async () => {
              if (actorId) await (authorize ?? this.writeCheck.getStore())?.();
              return this.joinOwnedWrite(owner, callback);
            });
          },
          { isolationLevel: "Serializable", timeout: 30000 },
        );
      } catch (error) {
        const resourceRace =
          owner === "events" &&
          error instanceof Error &&
          error.message.includes("Booking_confirmed_resource_period_excl");
        if (
          (!resourceRace &&
            (!(error instanceof Prisma.PrismaClientKnownRequestError) ||
              error.code !== "P2034")) ||
          attempt >= 4
        )
          throw error;
        await new Promise((resolve) => setTimeout(resolve, 15 * (attempt + 1)));
        continue;
      }
      if (state?.changes) this.revision++;
      for (const effect of state?.afterCommit ?? []) effect();
      return result;
    }
  }

  onApplicationShutdown() {
    return this.base.$disconnect();
  }
}
