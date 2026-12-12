import type { Prisma } from "@prisma/client";
import type { Actor } from "../../access";
import { writeCheck, type WriteDeps } from "../write-transaction";

/** Runs `work` in the event-data module's write transaction for the actor. */
export function eventDataWrite<T>(
  deps: WriteDeps,
  actor: Actor,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return deps.db.writeOwned(
    "event-data",
    actor.personId,
    work,
    writeCheck(deps, actor),
  );
}
