import {
  postsArchiveCommand,
  postsCreateCommand,
  postsDeleteCommand,
  postsGetQuery,
  postsListFeedQuery,
  postsListGroupsQuery,
  postsPublishCommand,
  postsScheduleCommand,
  postsUpdateCommand,
} from "@gemeinde/contracts/posts";
import type { Notifier } from "@gemeinde/contracts/notifications";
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
  createPostImageUsage,
  createPostUseCases,
  type PostUseCases,
} from "../infrastructure/posts/posts";
import type { PostPorts } from "../infrastructure/posts/ports";
import {
  createPostNotifications,
  createPostReleases,
} from "../infrastructure/posts/release";
import { Mail } from "../mail";
import { activeMemberships, ownMemberships } from "../primitives";
import { verifyWriteActor } from "../security";
import { recordProvider } from "./record-provider";
import {
  IMAGE_USAGE,
  NOTIFICATION_SOURCES,
  NOTIFIER,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
} from "./tokens";

const POST_PORTS = Symbol("post ports");
const POST_USE_CASES = Symbol("post use cases");
export const POST_OPERATIONS = Symbol("post operations");

const ownMembershipsOf: PostPorts["ownMemberships"] = ({ personId }) =>
  ownMemberships(personId);

function postOperations({ posts }: { posts: PostUseCases }) {
  return {
    commands: [
      operation(postsCreateCommand, posts.create),
      operation(postsUpdateCommand, posts.update),
      operation(postsScheduleCommand, posts.schedule),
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
    provide: POST_PORTS,
    inject: [Auth, Access, NOTIFIER, Mail],
    useFactory: (
      auth: Auth,
      access: Access,
      notifier: Notifier,
      mail: Mail,
    ): PostPorts => ({
      verify: (actor) => verifyWriteActor(auth, access, actor),
      principal,
      groupsWith: groupWhere,
      ownMemberships: ownMembershipsOf,
      activeMemberships: () => activeMemberships(),
      notifier,
      schedule: (id, at) => mail.schedulePost(id, at),
      announce: (id) => mail.queuePostAnnouncement(id),
    }),
  },
  {
    provide: NOTIFICATION_SOURCES.POST,
    inject: [Database],
    useFactory: (db: Database) =>
      createPostNotifications(db, { ownMemberships: ownMembershipsOf }),
  },
  {
    provide: Symbol("post releases"),
    inject: [Database, POST_PORTS, Mail],
    useFactory: (db: Database, ports: PostPorts, mail: Mail) => ({
      async onApplicationBootstrap() {
        const { release, announce } = createPostReleases(db, ports);
        await mail.postPublications(release);
        await mail.postAnnouncements(announce);
      },
    }),
  },
  {
    provide: POST_USE_CASES,
    inject: [Database, POST_PORTS],
    useFactory: createPostUseCases,
  },
  {
    provide: IMAGE_USAGE.posts,
    inject: [Database, POST_PORTS],
    useFactory: createPostImageUsage,
  },
  recordProvider(POST_OPERATIONS, { posts: POST_USE_CASES }, postOperations),
];
