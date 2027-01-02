import { available } from "./config";
import { createRegistry } from "./command-registry";
import {
  moduleOperations,
  type ModuleOperations,
} from "./composition/operations";
import { recordProvider } from "./composition/record-provider";

const unknownMessage = "Unbekannte Query.";

export const QUERY_REGISTRY = Symbol("query registry");
export type QueryRegistry = ReturnType<typeof createQueries>;

/** Queries of signed-in actors; the use cases check the permissions. */
export function createQueries(modules: ModuleOperations) {
  return createRegistry(
    [
      ...modules.access.queries,
      ...modules.accounts.queries,
      ...modules.administration.queries,
      ...available("agenda", modules.agenda.queries),
      ...available("announcements", modules.announcements.queries),
      ...available("documents", modules.documents.queries),
      ...modules.eventData.queries,
      ...modules.events.queries,
      ...modules.groups.queries,
      ...modules.messaging.queries,
      ...modules.people.queries,
      ...modules.registrations.queries,
      ...modules.meetings.queries,
      ...modules.reports.queries,
      ...modules.posts.queries,
      ...modules.wiki.queries,
      ...modules.followUps.queries,
      ...modules.routines.queries,
      ...modules.newsletters.queries,
      ...modules.images.queries,
      ...modules.notifications.queries,
      ...available("resources", modules.resources.queries),
      ...modules.screens.queries,
      ...modules.servicePlanning.queries,
      ...available("songs", modules.songs.queries),
    ],
    { unknownMessage },
  );
}

export const PUBLIC_QUERY_REGISTRY = Symbol("public query registry");
export type PublicQueryRegistry = ReturnType<typeof createPublicQueries>;

/** Queries without sign-in; links and files are limited per client address. */
export function createPublicQueries(modules: ModuleOperations) {
  return createRegistry(
    [
      ...modules.accounts.publicQueries,
      ...modules.administration.publicQueries,
      ...modules.events.publicQueries,
      ...modules.groups.publicQueries,
      ...available("documents", modules.documents.publicQueries),
      ...modules.registrations.publicQueries,
      ...modules.followUps.publicQueries,
      ...modules.newsletters.publicQueries,
      ...modules.screens.publicQueries,
      ...modules.servicePlanning.publicQueries,
    ],
    { unknownMessage },
  );
}

export const queryRegistryProviders = [
  recordProvider(QUERY_REGISTRY, moduleOperations, createQueries),
  recordProvider(PUBLIC_QUERY_REGISTRY, moduleOperations, createPublicQueries),
];
