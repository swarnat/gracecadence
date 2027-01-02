import {
  screensCreateCommand,
  screensListQuery,
  screensReadImageQuery,
  screensRevokeCommand,
  screensUpdateCommand,
  screensViewQuery,
} from "@gemeinde/contracts/screens";
import type { Provider } from "@nestjs/common";
import { Access, principal } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { features } from "../config";
import { Database } from "../database";
import {
  createScreenUseCases,
  type ScreenPorts,
  type ScreenUseCases,
} from "../infrastructure/screens/screens";
import { digest, newToken } from "../primitives";
import { limited, rateLimits, type PublicContext } from "../rate-limits";
import { verifyWriteActor } from "../security";
import { recordProvider } from "./record-provider";
import { ANNOUNCEMENT_SLIDES, PUBLISHED_EVENTS } from "./tokens";

const SCREEN_USE_CASES = Symbol("screen use cases");
export const SCREEN_OPERATIONS = Symbol("screen operations");

function screenOperations({
  screens,
  auth,
}: {
  screens: ScreenUseCases;
  auth: Auth;
}) {
  /** Whoever has the link may read, limited per client address. */
  const byLink = <Query, Result>(read: (query: Query) => Promise<Result>) =>
    limited(
      auth.rateLimit,
      rateLimits.screen,
      (_: PublicContext, query: Query) => read(query),
    );
  return {
    commands: [
      operation(screensCreateCommand, screens.create),
      operation(screensUpdateCommand, screens.update),
      operation(screensRevokeCommand, screens.revoke),
    ],
    queries: [operation(screensListQuery, screens.list)],
    publicQueries: [
      operation(screensViewQuery, byLink(screens.view)),
      operation(screensReadImageQuery, byLink(screens.image)),
    ],
  };
}
export type ScreenOperations = ReturnType<typeof screenOperations>;

export const screenProviders: Provider[] = [
  recordProvider(
    SCREEN_USE_CASES,
    {
      db: Database,
      auth: Auth,
      access: Access,
      events: PUBLISHED_EVENTS,
      slides: ANNOUNCEMENT_SLIDES,
    },
    ({
      db,
      auth,
      access,
      events,
      slides,
    }: {
      db: Database;
      auth: Auth;
      access: Access;
      events: ScreenPorts["events"];
      slides: ScreenPorts["announcements"];
    }) =>
      createScreenUseCases({
        db,
        principal,
        verify: (actor) => verifyWriteActor(auth, access, actor),
        newToken,
        digest,
        events,
        announcements: features.modules.announcements ? slides : undefined,
      }),
  ),
  recordProvider(
    SCREEN_OPERATIONS,
    { screens: SCREEN_USE_CASES, auth: Auth },
    screenOperations,
  ),
];
