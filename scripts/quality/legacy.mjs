/**
 * Files that still break a structure rule from eslint.config.mjs.
 *
 * The list only shrinks. scripts/quality/config.test.mjs fails when a listed
 * file meets its rule, so remove the entry once a file is fixed. Never add
 * entries: split or simplify the new code instead.
 */
export const legacy = {
  "sonarjs/no-duplicate-string": ["packages/shared/src/permissions.ts"],
};
