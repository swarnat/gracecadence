import {
  accessExplainQuery,
  accessGrantsArchiveCommand,
  accessGrantsCreateCommand,
  accessGrantsListQuery,
  accessGrantsReplaceCommand,
  roleBundlesArchiveCommand,
  roleBundlesCreateCommand,
  roleBundlesListQuery,
  roleBundlesRestoreCommand,
  roleBundlesUpdateCommand,
} from "@gemeinde/contracts/access";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createAccessUseCases,
  type AccessUseCases,
} from "../infrastructure/access/use-cases";
import { recordProvider } from "./record-provider";

const ACCESS_USE_CASES = Symbol("access use cases");
export const ACCESS_OPERATIONS = Symbol("access operations");

function accessOperations({ access }: { access: AccessUseCases }) {
  return {
    commands: [
      operation(roleBundlesCreateCommand, access.changeBundle),
      operation(roleBundlesUpdateCommand, access.changeBundle),
      operation(roleBundlesArchiveCommand, access.changeBundle),
      operation(roleBundlesRestoreCommand, access.changeBundle),
      operation(accessGrantsCreateCommand, access.changeGrant),
      operation(accessGrantsReplaceCommand, access.changeGrant),
      operation(accessGrantsArchiveCommand, access.changeGrant),
    ],
    queries: [
      operation(roleBundlesListQuery, access.listBundles),
      operation(accessGrantsListQuery, access.listGrants),
      operation(accessExplainQuery, access.explain),
    ],
  };
}
export type AccessOperations = ReturnType<typeof accessOperations>;

export const accessProviders: Provider[] = [
  {
    provide: ACCESS_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: createAccessUseCases,
  },
  recordProvider(
    ACCESS_OPERATIONS,
    { access: ACCESS_USE_CASES },
    accessOperations,
  ),
];
