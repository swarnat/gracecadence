import {
  createScreen,
  listScreens,
  readScreenImage,
  revokeScreen,
  screenActor,
  updateScreen,
  viewScreen,
  type ScreenContent,
  type ScreenStore,
} from "@gemeinde/backend/screens";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  ScreensCreateCommand,
  ScreensListQuery,
  ScreensReadImageQuery,
  ScreensRevokeCommand,
  ScreensUpdateCommand,
  ScreensViewQuery,
} from "@gemeinde/contracts/screens";
import { systemClock } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;
/** What the composition root wires in for the screens. */
export type ScreenPorts = {
  db: {
    readOwned<T>(owner: "screens", work: (tx: Tx) => Promise<T>): Promise<T>;
    writeOwned<T>(
      owner: "screens",
      actorId: string | null,
      work: (tx: Tx) => Promise<T>,
      verify?: () => Promise<void>,
    ): Promise<T>;
  };
  verify(actor: AccountActor): () => Promise<void>;
  principal(actor: AccountActor): Parameters<typeof screenActor>[0];
  /** Issues the secret of a link, of which only the digest is stored. */
  newToken(): string;
  digest(token: string): string;
  events: ScreenContent["events"];
  /** Missing while the announcements are switched off. */
  announcements: ScreenContent["announcements"];
};

const valid = { revokedAt: null };
const fields = {
  id: true,
  name: true,
  campusId: true,
  campus: { select: { name: true } },
  days: true,
  announcements: true,
  createdAt: true,
} satisfies Prisma.ScreenSelect;

function store(tx: Tx, ports: ScreenPorts): ScreenStore {
  return {
    find: (id) =>
      tx.screen.findFirst({ where: { id, ...valid }, select: fields }),
    campusExists: async (id) =>
      !!(await tx.campus.findFirst({
        where: { id, archivedAt: null },
        select: { id: true },
      })),
    async create(input) {
      const token = ports.newToken();
      const screen = await tx.screen.create({
        data: { ...input, digest: ports.digest(token) },
        select: fields,
      });
      return { screen, token };
    },
    update: (id, data) =>
      tx.screen.update({ where: { id }, data, select: fields }),
    async revoke(id) {
      await tx.screen.update({
        where: { id },
        data: { revokedAt: new Date() },
      });
    },
  };
}

export function createScreenUseCases(ports: ScreenPorts) {
  const { db } = ports;
  const capabilities = (actor: AccountActor) =>
    screenActor(ports.principal(actor), !!ports.announcements);
  const port = (actor: AccountActor) => ({
    inTransaction: <T>(work: (store: ScreenStore) => Promise<T>) =>
      db.writeOwned(
        "screens",
        actor.personId,
        (tx) => work(store(tx, ports)),
        ports.verify(actor),
      ),
  });
  const content: ScreenContent = {
    ...systemClock,
    findByToken: (token) =>
      db.readOwned("screens", (tx) =>
        tx.screen.findFirst({
          where: { digest: ports.digest(token), ...valid },
          select: fields,
        }),
      ),
    events: ports.events,
    announcements: ports.announcements,
  };
  const all = () =>
    db.readOwned("screens", (tx) =>
      tx.screen.findMany({
        where: valid,
        select: fields,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
    );
  return {
    create: (actor: AccountActor, command: ScreensCreateCommand) =>
      createScreen(capabilities(actor), command, port(actor)),
    update: (actor: AccountActor, command: ScreensUpdateCommand) =>
      updateScreen(capabilities(actor), command, port(actor)),
    revoke: (actor: AccountActor, command: ScreensRevokeCommand) =>
      revokeScreen(capabilities(actor), command, port(actor)),
    list: (actor: AccountActor, query: ScreensListQuery) =>
      listScreens(capabilities(actor), query, all),
    view: (query: ScreensViewQuery) => viewScreen(query, content),
    image: (query: ScreensReadImageQuery) => readScreenImage(query, content),
  };
}
export type ScreenUseCases = ReturnType<typeof createScreenUseCases>;
