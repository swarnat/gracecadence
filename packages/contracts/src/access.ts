import { z } from "zod";
import { permissions, scopes } from "./permission-catalog.js";
import { personField } from "./people.js";
import { date, id, instant, name } from "./scalars.js";

export {
  matchesScope,
  permissions,
  scopes,
  type Permission,
  type PermissionEntry,
  type Scope,
  type ScopeKind,
  type Target,
} from "./permission-catalog.js";

const archiveDate = instant.nullable();

export const permission = z.enum(
  Object.keys(permissions) as [
    keyof typeof permissions,
    ...(keyof typeof permissions)[],
  ],
);
export const level = z.number().int().min(1).max(5);
export const permissionEntry = z.object({
  permission,
  level: level.optional(),
});
export const scope = z.enum(scopes);
export const scopeInput = z.object({ kind: scope, id: id.optional() });
export const target = z.object({
  groupIds: z.array(id).optional(),
  eventGroupId: id.optional(),
  campusId: id.nullable().optional(),
});
export const effective = z.object({
  permission,
  level,
  scope: scopeInput,
  grantId: id,
  groupId: id,
  groupName: name,
  roleId: id,
  roleName: name,
  bundleName: name.nullable(),
});

export const bundleInput = z.object({
  name,
  entries: z.array(permissionEntry).min(1).max(150),
});
export const bundle = bundleInput.extend({ id, archivedAt: archiveDate });
export const grantInput = z.object({
  recipientId: id,
  roleId: id.nullable().optional(),
  bundleId: id.nullable().optional(),
  permission: permission.nullable().optional(),
  level: level.nullable().optional(),
  scope,
  scopeId: id.nullable().optional(),
});
export const grant = grantInput.extend({ id, archivedAt: archiveDate });
export const explanationInput = z.object({
  personId: id,
  permission,
  target,
  targetPersonId: id.optional(),
  at: date.optional(),
  field: personField.optional(),
});
export const explanation = z.object({
  allowed: z.boolean(),
  level: z.number(),
  requiredLevel: z.number(),
  sources: z.array(effective),
});

export const bundleCommand = z.discriminatedUnion("name", [
  z.object({ name: z.literal("role-bundles.create.v1"), input: bundleInput }),
  z.object({
    name: z.literal("role-bundles.update.v1"),
    bundleId: id,
    input: bundleInput,
  }),
  z.object({ name: z.literal("role-bundles.archive.v1"), bundleId: id }),
  z.object({ name: z.literal("role-bundles.restore.v1"), bundleId: id }),
]);

export const grantCommand = z.discriminatedUnion("name", [
  z.object({ name: z.literal("access-grants.create.v1"), input: grantInput }),
  z.object({
    name: z.literal("access-grants.replace.v1"),
    grantId: id,
    input: grantInput,
  }),
  z.object({ name: z.literal("access-grants.archive.v1"), grantId: id }),
]);

export const accessQueries = z.discriminatedUnion("name", [
  z.object({
    name: z.literal("access.resolve-effective.v1"),
    personId: id,
    at: date.optional(),
  }),
  z.object({ name: z.literal("role-bundles.list.v1") }),
  z.object({ name: z.literal("access-grants.list.v1") }),
  z.object({ name: z.literal("access.explain.v1"), input: explanationInput }),
]);

export type BundleCommand = z.infer<typeof bundleCommand>;
export type GrantCommand = z.infer<typeof grantCommand>;
export type GrantInput = z.infer<typeof grantInput>;
export type AccessQuery = z.infer<typeof accessQueries>;
export type EffectivePermission = z.infer<typeof effective>;
export type AccessExplanation = z.infer<typeof explanation>;
