import { available } from "./config";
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
      ...available("agenda", modules.agenda.commands),
      ...available("announcements", modules.announcements.commands),
      ...available("documents", modules.documents.commands),
      ...modules.eventData.commands,
      ...modules.events.commands,
      ...modules.groups.commands,
      ...modules.messaging.commands,
      ...modules.people.commands,
      ...modules.registrations.commands,
      ...modules.meetings.commands,
      ...modules.posts.commands,
      ...modules.wiki.commands,
      ...modules.followUps.commands,
      ...modules.routines.commands,
      ...modules.newsletters.commands,
      ...modules.images.commands,
      ...modules.notifications.commands,
      ...available("resources", modules.resources.commands),
      ...modules.screens.commands,
      ...modules.servicePlanning.commands,
      ...available("songs", modules.songs.commands),
    ],
    { authorize: assertWritable, unknownMessage: "Unbekannter Command." },
  );
}

export const commandRegistryProvider = recordProvider(
  COMMAND_REGISTRY,
  moduleOperations,
  createCommands,
);
