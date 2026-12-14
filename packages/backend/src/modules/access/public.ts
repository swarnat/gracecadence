export {
  changeAccessGrant,
  changeRoleBundle,
  accessActor,
  type BundleTransaction,
  type GrantTransaction,
} from "./application/commands.js";
export {
  explainAccess,
  listAccessGrants,
  listRoleBundles,
} from "./application/queries.js";

export { resolveEffectivePermissions } from "./application/resolve-effective.js";
export { preserveAccessManagers } from "./domain/access-managers.js";
