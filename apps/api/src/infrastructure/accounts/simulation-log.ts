import type { AccessOperation } from "@gemeinde/contracts/administration";
import type { Database } from "../../database";

/** Whether the audit log says since then that the actor saw the person. */
type AccessLogged = (
  access: { actorId: string; operation: AccessOperation; recordId: string },
  since: Date,
) => Promise<boolean>;

/** Logs a simulation unless the log names it since the given time. */
export function createSimulationLog(db: Database, accessLogged: AccessLogged) {
  return async (actorId: string, recordId: string, since: Date) => {
    const access = { actorId, recordId, operation: "SIMULATE" } as const;
    if (await accessLogged(access, since)) return;
    await db.writeOwned("accounts", actorId, async () => {
      // A page sends several requests at once; only one of them is logged.
      await db.lockUntilCommit(`simulation:${actorId}:${recordId}`);
      if (await accessLogged(access, since)) return;
      await db.logAccess({ model: "Person", operation: "SIMULATE", recordId });
    });
  };
}
