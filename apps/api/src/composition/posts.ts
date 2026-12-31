import {
  postsArchiveCommand,
  postsCreateCommand,
  postsDeleteCommand,
  postsGetQuery,
  postsListFeedQuery,
  postsListGroupsQuery,
  postsPublishCommand,
  postsUpdateCommand,
} from "@gemeinde/contracts/posts";
import type { Provider } from "@nestjs/common";
import { Access, groupWhere, principal } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createPostDisclosure,
  createPostErasure,
} from "../infrastructure/posts/person-data";
import {
  createPostUseCases,
  type PostUseCases,
} from "../infrastructure/posts/posts";
import { ownMemberships } from "../primitives";
import { verifyWriteActor } from "../security";
import { recordProvider } from "./record-provider";
import { PERSON_DISCLOSURE, PERSON_ERASURE } from "./tokens";

const POST_USE_CASES = Symbol("post use cases");
export const POST_OPERATIONS = Symbol("post operations");

function postOperations({ posts }: { posts: PostUseCases }) {
  return {
    commands: [
      operation(postsCreateCommand, posts.create),
      operation(postsUpdateCommand, posts.update),
      operation(postsPublishCommand, posts.publish),
      operation(postsArchiveCommand, posts.archive),
      operation(postsDeleteCommand, posts.delete),
    ],
    queries: [
      operation(postsListFeedQuery, posts.list),
      operation(postsGetQuery, posts.get),
      operation(postsListGroupsQuery, posts.listGroups),
    ],
  };
}
export type PostOperations = ReturnType<typeof postOperations>;

export const postProviders: Provider[] = [
  {
    provide: PERSON_DISCLOSURE.posts,
    inject: [Database],
    useFactory: createPostDisclosure,
  },
  {
    provide: PERSON_ERASURE.posts,
    inject: [Database],
    useFactory: createPostErasure,
  },
  {
    provide: POST_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: (db: Database, auth: Auth, access: Access) =>
      createPostUseCases(db, {
        verify: (actor) => verifyWriteActor(auth, access, actor),
        principal,
        groupsWith: groupWhere,
        ownMemberships: ({ personId }) => ownMemberships(personId),
      }),
  },
  recordProvider(POST_OPERATIONS, { posts: POST_USE_CASES }, postOperations),
];
