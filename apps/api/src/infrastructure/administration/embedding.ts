import {
  addEmbedOrigin,
  administrationActor,
  listEmbedOrigins,
  removeEmbedOrigin,
  type EmbedOriginStore,
} from "@gemeinde/backend/administration";
import type {
  EmbedOriginsAddCommand,
  EmbedOriginsListQuery,
  EmbedOriginsRemoveCommand,
} from "@gemeinde/contracts/embedding";
import type { Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { WriteDeps } from "../write-transaction";
import { administrationWrite } from "./write";

function store(tx: Prisma.TransactionClient): EmbedOriginStore {
  return {
    allow: async (origin) =>
      (await tx.embedOrigin.findUnique({ where: { origin } })) ??
      tx.embedOrigin.create({ data: { origin } }),
    async remove(id) {
      const where = { id };
      const found = await tx.embedOrigin.findUnique({ where });
      if (found) await tx.embedOrigin.delete({ where });
      return !!found;
    },
  };
}

const list = (db: Database) =>
  db
    .readClient("administration")
    .embedOrigin.findMany({ orderBy: { origin: "asc" } });

/** The websites that the server names in `frame-ancestors`. */
export const allowedEmbedOrigins = async (db: Database) =>
  (await list(db)).map(({ origin }) => origin);

/** Decides which websites may show the public lists. */
export function createEmbedOrigins(db: Database, auth: Auth, access: Access) {
  const deps: WriteDeps = { db, auth, access };
  const capabilities = (actor: Actor) => administrationActor(principal(actor));
  const port = (actor: Actor) => ({
    inTransaction: <T>(work: (store: EmbedOriginStore) => Promise<T>) =>
      administrationWrite(deps, actor, (tx) => work(store(tx))),
  });
  return {
    add: (actor: Actor, command: EmbedOriginsAddCommand) =>
      addEmbedOrigin(command, capabilities(actor), port(actor)),
    remove: (actor: Actor, command: EmbedOriginsRemoveCommand) =>
      removeEmbedOrigin(command, capabilities(actor), port(actor)),
    list: (actor: Actor, query: EmbedOriginsListQuery) =>
      listEmbedOrigins(query, capabilities(actor), () => list(db)),
  };
}
