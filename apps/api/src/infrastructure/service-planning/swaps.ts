import {
  approveSwap,
  expireSwap,
  listMySwaps,
  listSwapCandidates,
  listSwapsAwaitingApproval,
  previewSwapLink,
  proposeSwap,
  respondToSwap,
  type SwapPort,
  type SwapReader,
} from "@gemeinde/backend/service-planning";
import type { Access, Actor } from "../../access";
import type { Auth } from "../../auth";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { swapOfferMail } from "../../mail-kinds";
import type { PersonalServiceUpdates } from "../../personal-service-updates";
import { personLabel } from "../../primitives";
import type {
  swapCommands,
  swapQueries,
} from "@gemeinde/contracts/service-planning";
import type { z } from "zod";
import type { WriteDeps } from "../write-transaction";
import { reader } from "./swap-reader";
import { swapActor, view, type Candidate, type Swap } from "./swap-state";
import { swapTransaction, type SwapDeps } from "./swap-transaction";
import { servicePlanningWrite } from "./write";

type Deps = SwapDeps & WriteDeps;
type Command<Kind extends keyof typeof swapCommands> = z.output<
  (typeof swapCommands)[Kind]
>;
type Query<Kind extends keyof typeof swapQueries> = z.output<
  (typeof swapQueries)[Kind]
>;

const now = () => new Date();

function readPort(db: Database) {
  return {
    now,
    read: <T>(work: (reader: SwapReader<Swap, Candidate>) => Promise<T>) =>
      work(reader(db.readClient("service-planning"))),
  };
}

/** The swap port; without an actor the answer link or the expiry job writes. */
function port(deps: Deps, actor: Actor | null): SwapPort<Swap> {
  return {
    ...readPort(deps.db),
    inTransaction: (work) =>
      servicePlanningWrite(deps, actor, (tx) =>
        work(swapTransaction(tx, deps)),
      ),
  };
}

async function candidates(deps: Deps, actor: Actor, positionId: string) {
  const people = await listSwapCandidates(
    swapActor(actor),
    positionId,
    readPort(deps.db),
  );
  return people.map(personLabel);
}

async function previewLink(deps: Deps, token: string) {
  const { swap, canRespond } = await previewSwapLink(token, readPort(deps.db));
  return view(swap, canRespond);
}

async function mine(deps: Deps, actor: Actor) {
  const swaps = await listMySwaps(swapActor(actor), readPort(deps.db));
  return swaps.map(({ swap, canRespond }) => view(swap, canRespond));
}

async function pending(deps: Deps, actor: Actor, eventId: string) {
  const swaps = await listSwapsAwaitingApproval(
    swapActor(actor),
    eventId,
    readPort(deps.db),
  );
  return swaps.map((swap) => view(swap));
}

/** Positional parameters, because Nest injects the factory dependencies. */
type SwapInjections = [
  db: Database,
  auth: Auth,
  access: Access,
  config: AppConfig,
  mail: Mail,
  updates: PersonalServiceUpdates,
];

export function createSwapUseCases(
  ...[db, auth, access, config, mail, updates]: SwapInjections
) {
  const deps: Deps = { db, auth, access, config, mail, updates };
  return {
    candidates: (actor: Actor, { positionId }: Query<"candidates">) =>
      candidates(deps, actor, positionId),
    propose: async (actor: Actor, { positionId, input }: Command<"propose">) =>
      view(
        await proposeSwap(
          swapActor(actor),
          positionId,
          input.personId,
          port(deps, actor),
        ),
      ),
    respond: async (actor: Actor, { swapId, answer }: Command<"respond">) =>
      view(
        await respondToSwap(
          { swapId, actor: swapActor(actor) },
          answer,
          port(deps, actor),
        ),
      ),
    /** Answers through the mailed link; the caller limits the attempts. */
    respondLink: async ({ token, answer }: Command<"respondLink">) =>
      view(await respondToSwap({ token }, answer, port(deps, null))),
    /** Shows the swap behind a mailed link; the caller limits the attempts. */
    previewLink: ({ token }: Query<"preview">) => previewLink(deps, token),
    approve: async (actor: Actor, { swapId, approve }: Command<"approve">) =>
      view(
        await approveSwap(swapActor(actor), swapId, approve, port(deps, actor)),
      ),
    mine: (actor: Actor) => mine(deps, actor),
    pending: (actor: Actor, { eventId }: Query<"pending">) =>
      pending(deps, actor, eventId),
    expire: (id: string) => expireSwap(id, port(deps, null)),
  };
}
export type SwapUseCases = ReturnType<typeof createSwapUseCases>;

/** A swap offer is mailed while it is unanswered and the swap still open. */
export function registerSwapMailCheck(db: Database, mail: Mail) {
  mail.registerDeliveryCheck(
    swapOfferMail,
    async ({ offerId }, { to }, now) =>
      !!(await db.readClient("service-planning").swapOffer.findFirst({
        where: {
          id: offerId,
          answer: null,
          person: { archivedAt: null, email: to },
          swap: {
            status: "OFFERED",
            expiresAt: { gt: now },
            position: {
              state: "SWAP_PENDING",
              archivedAt: null,
              event: {
                archivedAt: null,
                eventGroup: { archivedAt: null },
                appointment: { archivedAt: null, startsAt: { gt: now } },
              },
            },
          },
        },
        select: { id: true },
      })),
  );
}
