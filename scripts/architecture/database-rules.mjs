import { relative } from "node:path";
import { fileURLToPath } from "node:url";

const apiRoot = fileURLToPath(new URL("../../apps/api/src/", import.meta.url));
const rawOperations = new Set([
  "$executeRaw",
  "$executeRawUnsafe",
  "$queryRaw",
  "$queryRawUnsafe",
  "$runCommandRaw",
]);
const databaseScopes = new Set([
  "writeOwned",
  "joinOwnedWrite",
  "readOwned",
  "readClient",
]);

function propertyName(node) {
  return node.type === "Identifier" ? node.name : node.value;
}

const databaseOwnershipRule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      owner: "Nutze den Datenbankkontext des zuständigen Moduls ({{owner}}).",
      prisma: "Erzeuge Prisma-Clients ausschließlich in Database.",
      raw: "Nutze den benannten Datenbankadapter für SQL-Abfragen.",
      client: "Verwende einen modulgebundenen Datenbankkontext.",
    },
  },
  create(context) {
    const file = relative(apiRoot, context.physicalFilename).replaceAll(
      "\\",
      "/",
    );
    const owner =
      /^infrastructure\/([^/]+)\//.exec(file)?.[1] ??
      { "mail.ts": "mail", "seed.ts": "seed", "access.ts": "access" }[file];

    function checkAccess(node, name) {
      if (rawOperations.has(name)) {
        context.report({ node, messageId: "raw" });
      }
      if (name === "client") context.report({ node, messageId: "client" });
      if (name === "agendaIdsForPerson" && owner !== "agenda")
        context.report({ node, messageId: "raw" });
      if (name === "searchSongIndex" && owner !== "songs")
        context.report({ node, messageId: "raw" });
      if (!databaseScopes.has(name)) return;
      const call = node.parent;
      if (
        !owner ||
        call.type !== "CallExpression" ||
        call.callee !== node ||
        call.arguments[0]?.type !== "Literal" ||
        call.arguments[0].value !== owner
      ) {
        context.report({
          node,
          messageId: "owner",
          data: { owner: owner ?? "kein Schreibmodul" },
        });
      }
    }

    return {
      ImportDeclaration(node) {
        if (
          node.source.value === "@prisma/client" &&
          node.importKind !== "type" &&
          node.specifiers.some(
            (specifier) =>
              specifier.type !== "ImportSpecifier" ||
              (specifier.importKind !== "type" &&
                propertyName(specifier.imported) === "PrismaClient"),
          )
        ) {
          context.report({ node, messageId: "prisma" });
        }
      },
      ImportExpression(node) {
        if (node.source.value === "@prisma/client")
          context.report({ node, messageId: "prisma" });
      },
      CallExpression(node) {
        if (
          node.callee.name === "require" &&
          node.arguments[0]?.value === "@prisma/client"
        )
          context.report({ node, messageId: "prisma" });
      },
      MemberExpression(node) {
        checkAccess(node, propertyName(node.property));
      },
      Property(node) {
        if (node.parent.type === "ObjectPattern")
          checkAccess(node, propertyName(node.key));
      },
    };
  },
};

export const databaseOwnershipConfig = {
  files: ["apps/api/src/**/*.ts"],
  ignores: ["apps/api/src/database.ts", "apps/api/src/**/*.test.ts"],
  plugins: {
    architecture: { rules: { "database-ownership": databaseOwnershipRule } },
  },
  rules: { "architecture/database-ownership": "error" },
};
