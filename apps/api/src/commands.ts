import { assertWritable } from "@gemeinde/foundation";
import { createRegistry } from "./command-registry";
import {
  moduleOperations,
  type ModuleOperations,
} from "./composition/operations";
import { recordProvider } from "./composition/record-provider";

export const COMMAND_REGISTRY = Symbol("command registry");
export type CommandRegistry = ReturnType<typeof createCommands>;

/** Commands of signed-in actors; a permission simulation may not write. */
export function createCommands(modules: ModuleOperations) {
  return createRegistry(
    [
      ...modules.access.commands,
      ...modules.accounts.commands,
      ...modules.administration.commands,
      ...modules.agenda.commands,
      ...modules.documents.commands,
      ...modules.eventData.commands,
      ...modules.events.commands,
      ...modules.groups.commands,
      ...modules.messaging.commands,
      ...modules.people.commands,
      ...modules.resources.commands,
      ...modules.servicePlanning.commands,
      ...modules.songs.commands,
    ],
    { authorize: assertWritable, unknownMessage: "Unbekannter Command." },
  );
}

export const commandRegistryProvider = recordProvider(
  COMMAND_REGISTRY,
  moduleOperations,
  createCommands,
);
