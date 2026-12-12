/**
 * Files that still break a structure rule from eslint.config.mjs.
 *
 * The list only shrinks. scripts/quality/config.test.mjs fails when a listed
 * file meets its rule, so remove the entry once a file is fixed. Never add
 * entries: split or simplify the new code instead.
 */
export const legacy = {
  "@typescript-eslint/consistent-type-assertions": ["apps/api/src/database.ts"],
  "max-lines": [
    "apps/api/src/app.ts",
    "apps/api/src/commands.ts",
    "apps/api/src/database.ts",
    "apps/api/src/infrastructure/resources/resources.ts",
    "apps/api/src/mail.ts",
    "apps/api/src/planning.controller.ts",
    "apps/api/src/queries.ts",
  ],
  "max-lines-per-function": [
    "apps/api/src/access.ts",
    "apps/api/src/commands.ts",
    "apps/api/src/database.ts",
    "apps/api/src/infrastructure/accounts/calendar-feeds.ts",
    "apps/api/src/infrastructure/accounts/store.ts",
    "apps/api/src/infrastructure/accounts/use-cases.ts",
    "apps/api/src/infrastructure/administration/use-cases.ts",
    "apps/api/src/infrastructure/agenda/agenda-queries.ts",
    "apps/api/src/infrastructure/documents/use-cases.ts",
    "apps/api/src/infrastructure/event-data/use-cases.ts",
    "apps/api/src/infrastructure/groups/use-cases.ts",
    "apps/api/src/infrastructure/messaging/use-cases.ts",
    "apps/api/src/infrastructure/people/commands.ts",
    "apps/api/src/infrastructure/people/merge.ts",
    "apps/api/src/infrastructure/resources/resources.ts",
    "apps/api/src/queries.ts",
    "apps/api/src/seed.ts",
  ],
  "max-params": [
    "apps/api/src/auth.controller.ts",
    "apps/api/src/commands.ts",
    "apps/api/src/infrastructure/messaging/use-cases.ts",
    "apps/api/src/infrastructure/people/commands.ts",
    "apps/api/src/infrastructure/people/merge.ts",
    "apps/api/src/infrastructure/people/queries.ts",
    "apps/api/src/mail.ts",
    "apps/api/src/queries.ts",
  ],
  "sonarjs/cognitive-complexity": [
    "apps/api/src/database-model-owners.ts",
    "apps/api/src/database.ts",
    "apps/api/src/http.ts",
    "apps/api/src/pdf-inspection.ts",
    "apps/api/src/security.ts",
  ],
  "sonarjs/no-duplicate-string": [
    "apps/api/src/admin.controller.ts",
    "apps/api/src/commands.ts",
    "apps/api/src/database-model-owners.ts",
    "apps/api/src/database.ts",
    "apps/api/src/documents.controller.ts",
    "apps/api/src/event-data.controller.ts",
    "apps/api/src/event-view.ts",
    "apps/api/src/groups.controller.ts",
    "apps/api/src/infrastructure/accounts/calendar-feeds.ts",
    "apps/api/src/infrastructure/event-data/use-cases.ts",
    "apps/api/src/planning.controller.ts",
    "apps/api/src/queries.ts",
    "packages/shared/src/permissions.ts",
  ],
  "sonarjs/no-nested-conditional": [
    "apps/api/src/database.ts",
    "apps/api/src/http.ts",
    "apps/api/src/infrastructure/audit/reads.ts",
    "apps/api/src/mail.ts",
  ],
};
