import type { Prisma } from "@prisma/client";
import type { Actor } from "../../access";
import type { Database } from "../../database";
import { writeCheck, type WriteDeps } from "../write-transaction";

type Work<T> = (tx: Prisma.TransactionClient) => Promise<T>;

/**
 * Runs `work` in the service-planning write transaction. Without an actor
 * (answer links, mail jobs) the write is anonymous and skips the session
 * check.
 */
export function servicePlanningWrite<T>(
  deps: WriteDeps,
  actor: Actor | null | undefined,
  work: Work<T>,
) {
  return deps.db.writeOwned(
    "service-planning",
    actor?.personId ?? null,
    work,
    actor ? writeCheck(deps, actor) : undefined,
  );
}

/** A system write without an acting person, such as a scheduled mail job. */
export function systemWrite<T>(db: Database, work: Work<T>) {
  return db.writeOwned("service-planning", null, work);
}

/** The transaction port the service-planning use cases expect. */
export function writePort<Tx>(
  deps: WriteDeps,
  actor: Actor,
  transaction: (tx: Prisma.TransactionClient) => Tx,
) {
  return {
    inTransaction: <T>(work: (tx: Tx) => Promise<T>) =>
      servicePlanningWrite(deps, actor, (tx) => work(transaction(tx))),
    now: () => new Date(),
  };
}
