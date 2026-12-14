import { createRegistry } from "./command-registry";
import {
  moduleOperations,
  type ModuleOperations,
} from "./composition/operations";
import { recordProvider } from "./composition/record-provider";

export const CREDENTIAL_COMMANDS = Symbol("credential commands");
export type CredentialCommands = ReturnType<typeof createCredentialCommands>;

/**
 * Commands that prove an identity by a password or a mailed link instead of
 * a session: sign-in, password reset, invitations and answer links.
 */
export function createCredentialCommands(modules: ModuleOperations) {
  return createRegistry(
    [...modules.accounts.credentials, ...modules.servicePlanning.credentials],
    { unknownMessage: "Unbekannter Command." },
  );
}

export const credentialCommandsProvider = recordProvider(
  CREDENTIAL_COMMANDS,
  moduleOperations,
  createCredentialCommands,
);
