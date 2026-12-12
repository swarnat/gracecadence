import { databaseOwnershipConfig } from "./scripts/architecture/database-rules.mjs";
import { legacy } from "./scripts/quality/legacy.mjs";
import comments from "@eslint-community/eslint-plugin-eslint-comments/configs";
import js from "@eslint/js";
import playwright from "eslint-plugin-playwright";
import prettier from "eslint-config-prettier/flat";
import sonarjs from "eslint-plugin-sonarjs";
import ts from "typescript-eslint";
import vue from "eslint-plugin-vue";

const typed = ["**/*.{ts,cts,mts,vue}"];
const source = ["{apps,packages}/*/src/**/*.{ts,vue}"];
const sourceIgnores = ["**/*.test.ts", "**/api.generated.ts"];
const tests = ["**/*.test.ts", "apps/api/test/**/*.ts", "tests/**/*.ts"];

/**
 * Size, duplication and nesting limits for production code. Each rule gets
 * its own block so that scripts/quality/legacy.mjs can exempt a file from one
 * rule only. scripts/quality/config.test.mjs keeps that list shrinking.
 */
export const structureRules = {
  "max-lines": [
    "error",
    { max: 400, skipBlankLines: true, skipComments: true },
  ],
  "max-lines-per-function": [
    "error",
    { max: 80, skipBlankLines: true, skipComments: true },
  ],
  "max-params": ["error", 4],
  "max-depth": ["error", 4],
  "no-alert": "error",
  "sonarjs/cognitive-complexity": ["error", 15],
  "sonarjs/no-identical-functions": "error",
  "sonarjs/no-duplicate-string": ["error", { threshold: 3 }],
  "sonarjs/no-nested-conditional": "error",
  "vue/max-template-depth": ["error", { maxDepth: 8 }],
  "@typescript-eslint/consistent-type-assertions": [
    "error",
    { assertionStyle: "as", objectLiteralTypeAssertions: "never" },
  ],
};

export const testRules = {
  "tests/max-lines": [
    "max-lines",
    ["error", { max: 800, skipBlankLines: true, skipComments: true }],
  ],
  "tests/no-fixed-delay": [
    "no-restricted-syntax",
    [
      "error",
      {
        selector: "CallExpression[callee.name='delay']",
        message:
          "Warte auf ein Signal (expect.poll, vi.waitFor) statt auf eine feste Zeit.",
      },
      {
        selector: "CallExpression[callee.property.name='waitForTimeout']",
        message: "Warte auf einen Zustand der Seite statt auf eine feste Zeit.",
      },
    ],
  ],
};

// Dependency-cruiser cannot follow computed imports.
const staticImports = [
  {
    selector: "ImportExpression[source.type!='Literal']",
    message:
      "Verwende einen statisch auflösbaren Import für die Architekturprüfung.",
  },
  {
    selector:
      "CallExpression[callee.name='require'] > :first-child:not(Literal)",
    message:
      "Verwende einen statisch auflösbaren Import für die Architekturprüfung.",
  },
];

// Use cases use the shared guards from @gemeinde/foundation instead of copies.
const backendGuards = [
  {
    selector: "MemberExpression[property.name='issues']",
    message:
      "Prüfe Eingaben mit parseInput aus @gemeinde/foundation statt safeParse und issues.",
  },
  {
    selector:
      "NewExpression[callee.name='UseCaseError'][arguments.0.value=/^(invalid|forbidden|not_found|conflict)$/]",
    message:
      "Verwende UseCaseError.invalid/forbidden/notFound/conflict, requireFound oder requireAllowed.",
  },
  {
    selector:
      "NewExpression[callee.name='UseCaseError'][arguments.1.value=/^(Forbidden|Eintrag nicht gefunden\\.)$/]",
    message:
      "Verwende UseCaseError.forbidden() oder UseCaseError.notFound() mit deutschem Standardtext.",
  },
  {
    selector:
      "Literal[value=/^Die Rechte-Simulation ist schreibgeschützt\\.$/]",
    message: "Verwende assertWritable aus @gemeinde/foundation.",
  },
];
// Memberships and service assignments change only through their own modules.
const membershipWrites = {
  selector:
    "MemberExpression:matches([object.property.name=/^(membership|assignmentAttempt|position)$/], [object.property.value=/^(membership|assignmentAttempt|position)$/]):matches([property.name=/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/], [property.value=/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/])",
  message:
    "Ändere Mitgliedschaften und Dienstzuweisungen über die zuständigen Module.",
};

// Conventions of the REST adapter and the composition root in apps/api/src.
const apiGuards = [
  {
    selector: "MemberExpression[object.property.name='options'][computed=true]",
    message:
      "Verwende das benannte Vertragsschema statt eines Index in options.",
  },
  {
    selector:
      ":matches(Identifier, ObjectPattern)[decorators.0.expression.callee.name='Input'] > TSTypeAnnotation > TSTypeLiteral",
    message:
      "Leite den Typ eines @Input-Parameters aus dem Vertrag ab: Input<typeof schema>.",
  },
  {
    selector: "Literal[value='gemeinde_session']",
    message:
      "Verwende COOKIE aus config.ts oder den Decorator ApiSession() aus http.ts.",
  },
];
const injectedTime = {
  selector: "NewExpression[callee.name='Date'][arguments.length=0]",
  message: "Lies die aktuelle Zeit über einen übergebenen Clock oder now().",
};
/**
 * Web-only bans. `allowIn` names the one file that owns the construct; it
 * gets a block of its own without that selector.
 */
const webRestrictions = [
  {
    selector: "MemberExpression[property.name='simulation']",
    message: "Verwende session.readOnly statt actor.simulation.",
    allowIn: "apps/web/src/session.ts",
  },
  {
    selector: "NewExpression[callee.object.name='Intl']",
    message: "Formatiere Datum und Zeit über apps/web/src/date.ts.",
    allowIn: "apps/web/src/date.ts",
  },
  {
    selector:
      "TSTypeReference[typeName.left.name='z'][typeName.right.name='infer']",
    message: "Importiere den benannten DTO-Typ aus apps/web/src/types.ts.",
    allowIn: "apps/web/src/types.ts",
  },
  {
    selector: "UpdateExpression[argument.name=/(Request|Version)$|^queryId$/]",
    message: "Verwende useLatest() statt eines eigenen Anfragezählers.",
  },
];
const webSource = "apps/web/src/**/*.{ts,vue}";
const webRestrictionBlocks = [
  undefined,
  ...webRestrictions.map((restriction) => restriction.allowIn),
]
  .filter((file, index, files) => files.indexOf(file) === index)
  .map((file) => ({
    files: [file ?? webSource],
    ignores: file
      ? []
      : webRestrictions.flatMap(({ allowIn }) => (allowIn ? [allowIn] : [])),
    rules: {
      "no-restricted-syntax": [
        "error",
        ...staticImports,
        ...webRestrictions
          .filter(({ allowIn }) => !file || allowIn !== file)
          .map(({ selector, message }) => ({ selector, message })),
      ],
    },
  }));

export default [
  {
    ignores: [
      "**/dist/**",
      "**/coverage/**",
      "**/api.generated.ts",
      "**/test-results/**",
      "**/playwright-report/**",
      "**/.vitepress/cache/**",
      ".claude/worktrees/**",
    ],
  },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  js.configs.recommended,
  comments.recommended,
  {
    rules: {
      "@eslint-community/eslint-comments/require-description": [
        "error",
        { ignore: ["eslint-enable"] },
      ],
    },
  },
  ...ts.configs.strictTypeChecked.map((config) => ({
    ...config,
    files: typed,
  })),
  ...vue.configs["flat/recommended"],
  {
    files: typed,
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: [".vue"],
      },
    },
    rules: {
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowNumber: true },
      ],
      "@typescript-eslint/restrict-plus-operands": [
        "error",
        { allowNumberAndString: true },
      ],
      "@typescript-eslint/no-confusing-void-expression": [
        "error",
        { ignoreArrowShorthand: true },
      ],
      "@typescript-eslint/no-extraneous-class": [
        "error",
        { allowWithDecorator: true },
      ],
    },
  },
  databaseOwnershipConfig,
  {
    files: ["**/*.vue"],
    languageOptions: { parserOptions: { parser: ts.parser } },
    rules: {
      "vue/multi-word-component-names": "off",
      "no-undef": "off",
    },
  },
  {
    files: [
      "packages/backend/src/**/*.ts",
      "packages/foundation/src/**/*.ts",
      "packages/contracts/src/**/*.ts",
      "apps/api/src/**/*.ts",
      "apps/web/src/**/*.{ts,vue}",
    ],
    rules: { "no-restricted-syntax": ["error", ...staticImports] },
  },
  {
    files: ["apps/api/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      // Repeats staticImports: a later block replaces the whole rule.
      "no-restricted-syntax": ["error", ...staticImports, ...apiGuards],
    },
  },
  ...webRestrictionBlocks,
  {
    files: ["apps/web/src/**/*.vue"],
    rules: {
      // UI texts live in apps/web/src/messages and are rendered with $t().
      "vue/no-bare-strings-in-template": [
        "error",
        {
          allowlist: [
            ...["(", ")", ",", ".", "&", "+", "-", "=", "*", "/", "#", "%"],
            ...["!", "?", ":", "[", "]", "{", "}", "<", ">", "|"],
            ...["\u00b7", "\u2022", "\u2010", "\u2013", "\u2014"],
            ...["\u2212", "\u2026", "\u2039", "\u203a", "\u00d7"],
            ...["\u2190", "\u2192", "\u2191", "\u2193", "\u2713"],
          ],
          attributes: {
            "/.+/": [
              "title",
              "aria-label",
              "aria-placeholder",
              "aria-roledescription",
              "aria-valuetext",
            ],
            input: ["placeholder"],
            textarea: ["placeholder"],
            img: ["alt"],
            "/^q-/": ["label", "hint", "placeholder", "title"],
          },
        },
      ],
    },
  },
  {
    files: ["packages/backend/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      // Repeats staticImports: a later block replaces the whole rule.
      "no-restricted-syntax": ["error", ...staticImports, ...backendGuards],
    },
  },
  {
    files: [
      "packages/backend/src/modules/*/domain/**/*.ts",
      "packages/backend/src/modules/*/application/**/*.ts",
    ],
    ignores: ["**/*.test.ts"],
    rules: {
      // Repeats the block above: a later block replaces the whole rule.
      "no-restricted-syntax": [
        "error",
        ...staticImports,
        ...backendGuards,
        injectedTime,
      ],
    },
  },
  {
    files: ["apps/api/src/infrastructure/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      // Repeats staticImports: a later block replaces the whole rule.
      "no-restricted-syntax": [
        "error",
        ...staticImports,
        ...backendGuards,
        ...apiGuards,
      ],
    },
  },
  {
    files: [
      "apps/api/src/infrastructure/people/**/*.test.ts",
      "apps/api/src/infrastructure/events/**/*.test.ts",
      "apps/api/src/people-store.ts",
    ],
    rules: {
      // Repeats staticImports: a later block replaces the whole rule.
      "no-restricted-syntax": ["error", ...staticImports, membershipWrites],
    },
  },
  {
    files: [
      "apps/api/src/infrastructure/people/**/*.ts",
      "apps/api/src/infrastructure/events/**/*.ts",
    ],
    ignores: ["**/*.test.ts"],
    rules: {
      // Repeats the infrastructure block: a later block replaces the whole rule.
      "no-restricted-syntax": [
        "error",
        ...staticImports,
        ...backendGuards,
        ...apiGuards,
        membershipWrites,
      ],
    },
  },
  {
    // Environment variables are parsed and validated in config.ts only.
    files: ["apps/api/src/**/*.ts"],
    ignores: ["apps/api/src/config.ts", "**/*.test.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "Lies Umgebungsvariablen über AppConfig aus config.ts.",
        },
      ],
    },
  },
  {
    // Use cases and adapters raise UseCaseError; only the HTTP layer maps
    // errors to Nest exceptions. Controllers follow once they are cleaned up.
    files: [
      "apps/api/src/access.ts",
      "apps/api/src/database*.ts",
      "apps/api/src/mail*.ts",
      "apps/api/src/job-queue.ts",
    ],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@nestjs/common"],
              importNamePattern: "Exception$",
              message: "Wirf UseCaseError aus @gemeinde/foundation.",
            },
          ],
        },
      ],
    },
  },
  {
    files: typed,
    plugins: { sonarjs },
    rules: {
      "sonarjs/no-identical-conditions": "error",
      "sonarjs/no-identical-expressions": "error",
    },
  },
  ...Object.entries(structureRules).map(([rule, options]) => ({
    files: source,
    ignores: [...sourceIgnores, ...(legacy[rule] ?? [])],
    plugins: { sonarjs },
    rules: { [rule]: options },
  })),
  // Legacy files keep the former limit until they are split.
  ...(legacy["sonarjs/cognitive-complexity"]?.length
    ? [
        {
          files: legacy["sonarjs/cognitive-complexity"],
          plugins: { sonarjs },
          rules: { "sonarjs/cognitive-complexity": ["error", 25] },
        },
      ]
    : []),
  ...Object.entries(testRules).map(([key, [rule, options]]) => ({
    files: tests,
    ignores: legacy[key] ?? [],
    rules: { [rule]: options },
  })),
  {
    ...playwright.configs["flat/recommended"],
    files: ["tests/e2e/**/*.ts"],
    ignores: legacy["tests/playwright"] ?? [],
  },
  {
    // In-memory SeriesStore implementations deliberately preserve the async port.
    files: ["packages/backend/src/modules/events/application/series*.test.ts"],
    rules: { "@typescript-eslint/require-await": "off" },
  },
  {
    files: ["**/*.mjs", "**/public/*.js"],
    languageOptions: {
      globals: {
        self: "readonly",
        caches: "readonly",
        fetch: "readonly",
        URL: "readonly",
        Response: "readonly",
      },
    },
  },
  prettier,
];
