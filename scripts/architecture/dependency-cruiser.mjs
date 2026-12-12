const foundation = "^packages/foundation/(src|dist)/";
const contracts = "^packages/contracts/(src|dist)/";
const backend = "^packages/backend/(src|dist)/";
const transitions = {
  audit: ["audit-reads", "database"],
  accounts: [
    "account-reads",
    "access",
    "auth",
    "config",
    "database",
    "mail",
    "mail-kinds",
    "primitives",
  ],
  songs: [
    "access",
    "auth",
    "database",
    "pdf-inspection",
    "security",
    "song-use-cases",
  ],
  documents: [
    "access",
    "auth",
    "database",
    "document-use-cases",
    "pdf-inspection",
    "primitives",
    "security",
  ],
  messaging: [
    "access",
    "auth",
    "database",
    "mail",
    "messaging-use-cases",
    "people-query",
    "security",
  ],
  administration: [
    "audit-reads",
    "access",
    "administration-use-cases",
    "auth",
    "database",
    "security",
  ],
  access: [
    "access",
    "access-use-cases",
    "auth",
    "database",
    "primitives",
    "security",
  ],
  agenda: [
    "access",
    "agenda-command",
    "agenda-query",
    "auth",
    "database",
    "event-view",
    "service-planning-store",
    "security",
    "song-use-cases",
  ],
  events: [
    "access",
    "appointment-command",
    "auth",
    "config",
    "database",
    "event-command",
    "event-query",
    "event-view",
    "mail",
    "mail-kinds",
    "personal-service-updates",
    "planning-catalog-command",
    "security",
    "service-planning-command",
  ],
  groups: [
    "audit-reads",
    "access",
    "auth",
    "database",
    "groups-use-cases",
    "primitives",
    "security",
  ],
  people: [
    "audit-reads",
    "account-reads",
    "access",
    "agenda-command",
    "auth",
    "database",
    "people-command",
    "groups-use-cases",
    "service-planning-command",
    "people-query",
    "people-store",
    "primitives",
    "security",
  ],
  "event-data": [
    "access",
    "auth",
    "database",
    "event-data-use-cases",
    "event-view",
    "security",
  ],
  "service-planning": [
    "access",
    "auth",
    "config",
    "database",
    "event-view",
    "mail",
    "mail-kinds",
    "personal-service-updates",
    "primitives",
    "security",
    "service-planning-command",
    "service-planning-query",
    "service-assignment-record",
    "service-planning-store",
  ],
};

function forbid(name, from, to) {
  return { name, severity: "error", from, to };
}

export default {
  forbidden: [
    forbid("no-cycles", {}, { circular: true }),
    forbid(
      "foundation-is-independent",
      { path: foundation },
      { pathNot: foundation },
    ),
    forbid(
      "contracts-are-transport-neutral",
      { path: contracts },
      {
        pathNot: [contracts, "(^|/)node_modules/zod/"],
      },
    ),
    forbid(
      "web-uses-public-http-contracts",
      { path: "^apps/web/" },
      {
        path: [backend, "^apps/api/"],
      },
    ),
    {
      // Prisma values (clients, errors, SQL helpers) stay in the database
      // layer and the module adapters. Type imports are fine everywhere.
      name: "prisma-values-stay-in-database-layer",
      severity: "error",
      from: {
        path: "^apps/api/src/[^/]+\\.ts$",
        pathNot: "^apps/api/src/database[^/]*\\.ts$",
      },
      to: {
        path: "node_modules/@prisma/client/",
        dependencyTypesNot: ["type-only"],
      },
    },
    forbid(
      "rest-uses-operation-registries",
      { path: "^apps/api/src/[^/]+\\.controller\\.ts$" },
      {
        path: [
          backend,
          "^apps/api/src/(auth|database|[a-z-]+-(command|query|use-cases)|personal-service-updates)\\.ts$",
        ],
      },
    ),
    ...Object.entries({ ...transitions, resources: [] }).flatMap(
      ([name, dependencies]) => {
        const adapter = "^apps/api/src/infrastructure/" + name + "/";
        const module = backend + "modules/" + name + "/";
        const publicEntry = module + "public\\.(ts|js|d\\.ts)$";
        return [
          forbid(
            name + "-adapters-use-composition-root",
            { pathNot: ["^apps/api/src/app\\.ts$", adapter] },
            { path: adapter },
          ),
          forbid(
            name + "-adapters-use-explicit-transition-dependencies",
            { path: adapter },
            {
              path: "^apps/api/src/",
              pathNot: [
                adapter,
                "^apps/api/src/(" + dependencies.join("|") + ")\\.ts$",
                // Shared write check for all adapters, not a module transition.
                "^apps/api/src/infrastructure/write-transaction\\.ts$",
              ],
            },
          ),
          forbid(
            name + "-domain-dependencies",
            { path: module + "domain/" },
            {
              pathNot: [module + "domain/", foundation],
            },
          ),
          forbid(
            name + "-application-dependencies",
            { path: module + "application/" },
            {
              pathNot: [
                module + "(domain|application)/",
                foundation,
                contracts,
              ],
            },
          ),
          forbid(
            name + "-public-entry-only",
            { pathNot: module },
            {
              path: module,
              pathNot: publicEntry,
            },
          ),
        ];
      },
    ),
  ],
  options: {
    doNotFollow: { path: "(^|/)(node_modules|dist)(/|$)" },
    exclude: "\\.test\\.[cm]?[jt]sx?$",
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["types", "import", "require", "default"],
    },
  },
};
