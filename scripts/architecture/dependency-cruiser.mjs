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
    "pdf-inspection",
    "primitives",
    "security",
  ],
  announcements: ["access", "auth", "database", "mail", "primitives"],
  // The adapter turns the session actor into a principal, re-checks it inside
  // the write transaction and converts calendar days. These helpers still live
  // in the API root. Remove the entry once the composition root passes them in
  // as ports, as it does for resources. The two `-use-cases` files hold only
  // the types of the ports between modules: confirming a registration starts a
  // membership, and merging people moves registrations. They go away with the
  // ports of the other modules in the API root. `config`, `mail` and
  // `mail-kinds` serve the mail about a place on the waiting list. Remove them
  // once the composition root passes in a mail port.
  registrations: [
    "access",
    "auth",
    "config",
    "database",
    "groups-use-cases",
    // Finds who may be the same as a guest, also for contact requests. Remove
    // it once the composition root passes the search in as a port.
    "known-people",
    "mail",
    "mail-kinds",
    // Port type for creating people who register without an account. Remove it
    // together with "groups-use-cases".
    "people-use-cases",
    "primitives",
    "registrations-use-cases",
  ],
  // Same helpers as for registrations; `mail` runs the daily job. Remove the
  // entry once the composition root passes them in as ports.
  meetings: ["access", "auth", "database", "mail", "primitives"],
  // `mail-kinds` finds the mails of a message in the outbox. Remove it together
  // with `mail`, once the composition root passes in a mail port. `primitives`
  // shortens a person to the name; it goes once that lives in a contract.
  messaging: [
    "access",
    "auth",
    "database",
    "mail",
    "mail-kinds",
    "people-query",
    "primitives",
    "security",
  ],
  administration: [
    "audit-reads",
    "access",
    "auth",
    "database",
    // Port type for the status of guests, which the people module needs.
    // Remove it once ports between modules leave the API root.
    "people-use-cases",
    "security",
  ],
  access: ["access", "auth", "database", "primitives", "security"],
  agenda: [
    "access",
    "agenda-command",
    "auth",
    "database",
    "event-view",
    "service-planning-store",
    "security",
    "song-use-cases",
  ],
  events: [
    "access",
    "auth",
    "config",
    "database",
    "event-view",
    "mail",
    "mail-kinds",
    "personal-service-updates",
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
    // Port type for what a changed membership starts. Remove it with
    // "groups-use-cases", once ports between modules leave the API root.
    "routines-use-cases",
    // Port type for giving away places after a leave. Remove it together with
    // "groups-use-cases", once ports between modules leave the API root.
    "registrations-use-cases",
    "security",
  ],
  people: [
    "audit-reads",
    "account-reads",
    "access",
    "agenda-command",
    "auth",
    "database",
    // Port types for what moves when people are merged. Remove it with
    // "groups-use-cases", once ports between modules leave the API root.
    "followups-use-cases",
    "routines-use-cases",
    "groups-use-cases",
    "service-planning-command",
    "people-query",
    "people-store",
    // Port types for creating guests. Remove it with "groups-use-cases".
    "people-use-cases",
    "primitives",
    // Port types for registrations of merged and archived people. Remove it with
    // "groups-use-cases", once ports between modules leave the API root.
    "registrations-use-cases",
    "security",
  ],
  "event-data": ["access", "auth", "database", "event-view", "security"],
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
    // packages/shared was dissolved (C-14). Contracts, foundation, modules or
    // the app that uses a value own it now; the package must not return.
    forbid(
      "no-shared-package",
      {},
      { path: "(^|/)(packages/shared/|@gemeinde/shared($|/))" },
    ),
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
    ...Object.entries({
      ...transitions,
      followups: [],
      images: [],
      notifications: [],
      posts: [],
      resources: [],
      routines: [],
      wiki: [],
    }).flatMap(([name, dependencies]) => {
      const adapter = "^apps/api/src/infrastructure/" + name + "/";
      const module = backend + "modules/" + name + "/";
      const publicEntry = module + "public\\.(ts|js|d\\.ts)$";
      return [
        forbid(
          name + "-adapters-use-composition-root",
          // The module's composition file wires its adapters.
          { pathNot: ["^apps/api/src/composition/", adapter] },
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
              // Shared helpers for all adapters, not module transitions.
              "^apps/api/src/infrastructure/(write-transaction|use-case-input|stored-secrets)\\.ts$",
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
            pathNot: [module + "(domain|application)/", foundation, contracts],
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
    }),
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
