import type { Prisma } from "@prisma/client";
import type { Actor } from "../../access";
import { writeCheck, type WriteDeps } from "../write-transaction";

/** Runs `work` in the groups module's write transaction for the actor. */
export function groupsWrite<T>(
  deps: WriteDeps,
  actor: Actor,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return deps.db.writeOwned(
    "groups",
    actor.personId,
    work,
    writeCheck(deps, actor),
  );
}
