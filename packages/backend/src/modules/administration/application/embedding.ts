import {
  embedOriginsAddCommand,
  embedOriginsListQuery,
  embedOriginsRemoveCommand,
  type EmbedOrigin,
  type EmbedOriginsAddCommand,
  type EmbedOriginsListQuery,
  type EmbedOriginsRemoveCommand,
} from "@gemeinde/contracts/embedding";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
} from "@gemeinde/foundation";

type Actor = { simulation: boolean; canManageSettings: boolean };
export interface EmbedOriginStore {
  /** Returns the present entry if the website is already allowed. */
  allow(origin: string): Promise<EmbedOrigin>;
  /** Returns whether the entry existed. */
  remove(id: string): Promise<boolean>;
}
type Port = {
  inTransaction<T>(work: (store: EmbedOriginStore) => Promise<T>): Promise<T>;
};

export async function addEmbedOrigin(
  actor: Actor,
  command: EmbedOriginsAddCommand,
  port: Port,
) {
  assertWritable(actor);
  requireAllowed(actor.canManageSettings);
  const { input } = parseInput(embedOriginsAddCommand, command);
  return port.inTransaction((store) =>
    store.allow(new URL(input.website).origin),
  );
}

export async function removeEmbedOrigin(
  actor: Actor,
  command: EmbedOriginsRemoveCommand,
  port: Port,
) {
  assertWritable(actor);
  requireAllowed(actor.canManageSettings);
  const { embedOriginId } = parseInput(embedOriginsRemoveCommand, command);
  await port.inTransaction(async (store) =>
    requireFound((await store.remove(embedOriginId)) || null),
  );
  return { ok: true as const };
}

export async function listEmbedOrigins(
  actor: Pick<Actor, "canManageSettings">,
  query: EmbedOriginsListQuery,
  list: () => Promise<EmbedOrigin[]>,
) {
  requireAllowed(actor.canManageSettings);
  parseInput(embedOriginsListQuery, query);
  return list();
}
