export {
  changeAccessGrant,
  changeRoleBundle,
  accessActor,
  type AccessActor,
  type BundleTransaction,
  type GrantTransaction,
} from "./application/commands.js";
export {
  explainAccess,
  listAccessGrants,
  listRoleBundles,
} from "./application/queries.js";

export { resolveEffectivePermissions } from "./application/resolve-effective.js";
