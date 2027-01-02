import type { PublicEvent } from "@gemeinde/contracts/event-publication";
import {
  screensCreateCommand,
  screensListQuery,
  screensReadImageQuery,
  screensRevokeCommand,
  screensUpdateCommand,
  screensViewQuery,
  type Screen,
  type ScreenInput,
  type ScreenIssued,
  type ScreensCreateCommand,
  type ScreensListQuery,
  type ScreensReadImageQuery,
  type ScreensRevokeCommand,
  type ScreensUpdateCommand,
  type ScreensViewQuery,
  type ScreenView,
} from "@gemeinde/contracts/screens";
import {
  assertWritable,
  parishDay,
  parseInput,
  requireAllowed,
  requireFound,
  shiftDay,
  type Clock,
  type Principal,
} from "@gemeinde/foundation";

export type StoredScreen = Omit<Screen, "createdAt"> & { createdAt: Date };
type ScreenActor = {
  simulation: boolean;
  /** Null stands for all campuses together. */
  canPublish(campusId: string | null): boolean;
  canShowAnnouncements: boolean;
};

/** Screens show what is public, and announcements only with their own right. */
export function screenActor(
  principal: Principal<
    "public.publish" | "announcement.manage",
    { campusId?: string }
  >,
  announcementsEnabled: boolean,
): ScreenActor {
  return {
    simulation: principal.simulation,
    canPublish: (campusId) =>
      principal.allows("public.publish", campusId ? { campusId } : undefined),
    canShowAnnouncements:
      announcementsEnabled && principal.allows("announcement.manage"),
  };
}

export interface ScreenStore {
  /** A screen whose link is still valid. */
  find(id: string): Promise<StoredScreen | null>;
  campusExists(id: string): Promise<boolean>;
  create(input: ScreenInput): Promise<{ screen: StoredScreen; token: string }>;
  update(id: string, input: ScreenInput): Promise<StoredScreen>;
  revoke(id: string): Promise<void>;
}
interface ScreenPort {
  inTransaction<T>(work: (store: ScreenStore) => Promise<T>): Promise<T>;
}
/** What other modules offer for the foyer. */
export interface ScreenContent extends Clock {
  findByToken(token: string): Promise<StoredScreen | null>;
  /** Published events from today on, for one campus or all of them. */
  events(campusId: string | null): Promise<PublicEvent[]>;
  /** Missing while the announcements are switched off. */
  announcements?: {
    list(): Promise<ScreenView["announcements"]>;
    image(
      id: string,
    ): Promise<{ content: Uint8Array<ArrayBuffer>; mediaType: string } | null>;
  };
}

const view = ({ createdAt, ...screen }: StoredScreen): Screen => ({
  ...screen,
  createdAt: createdAt.toISOString(),
});

async function assertSettings(
  actor: ScreenActor,
  store: ScreenStore,
  input: ScreenInput,
  present?: StoredScreen,
) {
  requireAllowed(actor.canPublish(input.campusId));
  if (input.announcements && !present?.announcements)
    requireAllowed(actor.canShowAnnouncements);
  if (input.campusId && input.campusId !== present?.campusId)
    requireFound((await store.campusExists(input.campusId)) || null);
}

async function permitted(actor: ScreenActor, store: ScreenStore, id: string) {
  const screen = requireFound(await store.find(id));
  requireAllowed(actor.canPublish(screen.campusId));
  return screen;
}

export async function createScreen(
  actor: ScreenActor,
  command: ScreensCreateCommand,
  port: ScreenPort,
): Promise<ScreenIssued> {
  assertWritable(actor);
  const { input } = parseInput(screensCreateCommand, command);
  return port.inTransaction(async (store) => {
    await assertSettings(actor, store, input);
    const { screen, token } = await store.create(input);
    return { screen: view(screen), token };
  });
}

export async function updateScreen(
  actor: ScreenActor,
  command: ScreensUpdateCommand,
  port: ScreenPort,
) {
  assertWritable(actor);
  const { screenId, input } = parseInput(screensUpdateCommand, command);
  return port.inTransaction(async (store) => {
    const present = await permitted(actor, store, screenId);
    await assertSettings(actor, store, input, present);
    return view(await store.update(screenId, input));
  });
}

export async function revokeScreen(
  actor: ScreenActor,
  command: ScreensRevokeCommand,
  port: ScreenPort,
) {
  assertWritable(actor);
  const { screenId } = parseInput(screensRevokeCommand, command);
  await port.inTransaction(async (store) => {
    await permitted(actor, store, screenId);
    await store.revoke(screenId);
  });
  return { ok: true as const };
}

export async function listScreens(
  actor: ScreenActor,
  query: ScreensListQuery,
  list: () => Promise<StoredScreen[]>,
) {
  parseInput(screensListQuery, query);
  return (await list())
    .filter(({ campusId }) => actor.canPublish(campusId))
    .map(view);
}

export async function viewScreen(
  query: ScreensViewQuery,
  content: ScreenContent,
): Promise<ScreenView> {
  const { token } = parseInput(screensViewQuery, query);
  const screen = requireFound(await content.findByToken(token));
  const lastDay = shiftDay(parishDay(content.now()), screen.days - 1);
  const events = await content.events(screen.campusId);
  return {
    events: events.filter(
      ({ startsAt }) => parishDay(new Date(startsAt)) <= lastDay,
    ),
    announcements:
      (screen.announcements && (await content.announcements?.list())) || [],
  };
}

export async function readScreenImage(
  query: ScreensReadImageQuery,
  content: ScreenContent,
) {
  const { token, announcementId } = parseInput(screensReadImageQuery, query);
  const screen = requireFound(await content.findByToken(token));
  return requireFound(
    (screen.announcements &&
      (await content.announcements?.image(announcementId))) ||
      null,
  );
}
