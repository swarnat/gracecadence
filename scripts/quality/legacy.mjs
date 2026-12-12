/**
 * Files that still break a structure rule from eslint.config.mjs.
 *
 * The list only shrinks. scripts/quality/config.test.mjs fails when a listed
 * file meets its rule, so remove the entry once a file is fixed. Never add
 * entries: split or simplify the new code instead.
 */
export const legacy = {
  "max-lines": ["apps/api/src/planning.controller.ts"],
  "max-params": ["apps/api/src/auth.controller.ts"],
  "sonarjs/no-duplicate-string": [
    "apps/api/src/admin.controller.ts",
    "apps/api/src/documents.controller.ts",
    "apps/api/src/event-data.controller.ts",
    "apps/api/src/groups.controller.ts",
    "apps/api/src/planning.controller.ts",
    "packages/shared/src/permissions.ts",
  ],
};
