import {
  wikiCreateAreaCommand,
  wikiCreatePageCommand,
  wikiDeleteAreaCommand,
  wikiDeleteHistoryCommand,
  wikiDeletePageCommand,
  wikiGetPageQuery,
  wikiGetVersionQuery,
  wikiListAreasQuery,
  wikiListGroupsQuery,
  wikiListOptionsQuery,
  wikiListPagesQuery,
  wikiListVersionsQuery,
  wikiRestorePageCommand,
  wikiUpdateAreaCommand,
  wikiUpdatePageCommand,
} from "@gemeinde/contracts/wiki";
import type { Provider } from "@nestjs/common";
import { Access, groupWhere, principal } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createWikiDisclosure,
  createWikiErasure,
} from "../infrastructure/wiki/person-data";
import {
  createWikiUseCases,
  type WikiUseCases,
} from "../infrastructure/wiki/wiki";
import { ownMemberships } from "../primitives";
import { verifyWriteActor } from "../security";
import { recordProvider } from "./record-provider";
import type { ReadableWikiAreas } from "../infrastructure/service-planning/assignment-workflow";
import {
  IMAGE_USAGE,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
  READABLE_WIKI_AREAS,
} from "./tokens";

const WIKI_USE_CASES = Symbol("wiki use cases");
export const WIKI_OPERATIONS = Symbol("wiki operations");

function wikiOperations({ wiki }: { wiki: WikiUseCases }) {
  return {
    commands: [
      operation(wikiCreateAreaCommand, wiki.createArea),
      operation(wikiUpdateAreaCommand, wiki.updateArea),
      operation(wikiDeleteAreaCommand, wiki.deleteArea),
      operation(wikiCreatePageCommand, wiki.createPage),
      operation(wikiUpdatePageCommand, wiki.updatePage),
      operation(wikiRestorePageCommand, wiki.restorePage),
      operation(wikiDeleteHistoryCommand, wiki.deleteHistory),
      operation(wikiDeletePageCommand, wiki.deletePage),
    ],
    queries: [
      operation(wikiListAreasQuery, wiki.listAreas),
      operation(wikiListGroupsQuery, wiki.listGroups),
      operation(wikiListPagesQuery, wiki.listPages),
      operation(wikiListOptionsQuery, wiki.listOptions),
      operation(wikiGetPageQuery, wiki.getPage),
      operation(wikiListVersionsQuery, wiki.listVersions),
      operation(wikiGetVersionQuery, wiki.getVersion),
    ],
  };
}
export type WikiOperations = ReturnType<typeof wikiOperations>;

export const wikiProviders: Provider[] = [
  {
    provide: PERSON_DISCLOSURE.wiki,
    inject: [Database],
    useFactory: createWikiDisclosure,
  },
  {
    provide: PERSON_ERASURE.wiki,
    inject: [Database],
    useFactory: createWikiErasure,
  },
  {
    provide: WIKI_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: (db: Database, auth: Auth, access: Access) =>
      createWikiUseCases(db, {
        verify: (actor) => verifyWriteActor(auth, access, actor),
        principal,
        groupsWith: groupWhere,
        ownMemberships: ({ personId }) => ownMemberships(personId),
      }),
  },
  {
    provide: IMAGE_USAGE.wiki,
    inject: [WIKI_USE_CASES],
    useFactory: (wiki: WikiUseCases) => wiki.imageUsage,
  },
  {
    provide: READABLE_WIKI_AREAS,
    inject: [WIKI_USE_CASES],
    useFactory:
      (wiki: WikiUseCases): ReadableWikiAreas =>
      async (actor) => {
        const areas = await wiki.listAreas(actor, {
          name: "wiki.list-areas.v1",
        });
        return areas.map(({ id }) => id);
      },
  },
  recordProvider(WIKI_OPERATIONS, { wiki: WIKI_USE_CASES }, wikiOperations),
];
