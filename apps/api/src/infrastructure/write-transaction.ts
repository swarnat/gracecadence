import type { Access, Actor } from "../access";
import type { Auth } from "../auth";
import type { Database } from "../database";
import { verifyWriteActor } from "../security";

/** What an adapter needs to run a write on behalf of a signed-in actor. */
export interface WriteDeps {
  readonly db: Database;
  readonly auth: Auth;
  readonly access: Access;
}

/**
 * The check `Database.writeOwned` runs before the work of a write: the
 * actor's session must still be current and the rights unchanged. Each module
 * wraps `writeOwned` with its own owner literal (architecture/database-ownership)
 * and passes this check.
 */
export function writeCheck(deps: WriteDeps, actor: Actor) {
  return verifyWriteActor(deps.auth, deps.access, actor);
}
