import { databaseOwnershipConfig } from "./scripts/architecture/database-rules.mjs";
import js from "@eslint/js";
import prettier from "eslint-config-prettier/flat";
import sonarjs from "eslint-plugin-sonarjs";
import ts from "typescript-eslint";
import vue from "eslint-plugin-vue";

const typed = ["**/*.{ts,cts,mts,vue}"];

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

export default [
  {
    ignores: [
      "**/dist/**",
      "**/coverage/**",
      "**/api.generated.ts",
      "**/test-results/**",
      "**/playwright-report/**",
      "**/.vitepress/cache/**",
    ],
  },
  js.configs.recommended,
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
    files: [
      "apps/api/src/infrastructure/people/**/*.ts",
      "apps/api/src/infrastructure/events/**/*.ts",
      "apps/api/src/people-store.ts",
    ],
    rules: {
      // Repeats staticImports: a later block replaces the whole rule.
      "no-restricted-syntax": [
        "error",
        ...staticImports,
        {
          selector:
            "MemberExpression:matches([object.property.name=/^(membership|assignmentAttempt|position)$/], [object.property.value=/^(membership|assignmentAttempt|position)$/]):matches([property.name=/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/], [property.value=/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/])",
          message:
            "Ändere Mitgliedschaften und Dienstzuweisungen über die zuständigen Module.",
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
  {
    files: ["{apps,packages}/*/src/**/*.{ts,vue}"],
    ignores: ["**/*.test.ts"],
    rules: { "sonarjs/cognitive-complexity": ["error", 25] },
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
