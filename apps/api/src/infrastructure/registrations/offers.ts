import {
  createOffer,
  listOffers,
  listOfferTypes,
  publishOffer,
  recordAttendance,
  updateOffer,
  type OfferReads,
  type OfferTransaction,
} from "@gemeinde/backend/registrations";
import type {
  OfferInput,
  OffersCreateCommand,
  OffersListQuery,
  OffersPublishCommand,
  OffersRecordAttendanceCommand,
  OffersUpdateCommand,
  OfferTypesListQuery,
} from "@gemeinde/contracts/registrations";
import type { Prisma } from "@prisma/client";
import { principal, scopesFor, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import { dateLabel, dateObject, dayOf } from "../../primitives";
import type { PlaceAssignment } from "../../registrations-use-cases";
import type { WriteDeps } from "../write-transaction";
import { registrationsWrite } from "./write";

export const offerSelect = {
  id: true,
  startsOn: true,
  endsOn: true,
  deadline: true,
  capacity: true,
  approval: true,
  strictOrder: true,
  minAge: true,
  maxAge: true,
  description: true,
  publishedAt: true,
  attended: true,
  revision: true,
  roles: { where: { occupies: true }, select: { roleId: true } },
} satisfies Prisma.OfferSelect;
const groupSelect = {
  id: true,
  campusId: true,
  state: true,
  type: { select: { purpose: true, roles: { select: { id: true } } } },
  offer: { select: { id: true, revision: true, startsOn: true } },
} satisfies Prisma.GroupSelect;

export const rolesByName = {
  select: { id: true, name: true },
  orderBy: { name: "asc" },
} satisfies Prisma.GroupType$rolesArgs;

export function offerView({
  startsOn,
  endsOn,
  deadline,
  publishedAt,
  roles,
  ...offer
}: Prisma.OfferGetPayload<{ select: typeof offerSelect }>) {
  return {
    ...offer,
    published: publishedAt !== null,
    startsOn: dateLabel(startsOn),
    endsOn: dateLabel(endsOn),
    deadline: dateLabel(deadline),
    occupyingRoleIds: roles.map(({ roleId }) => roleId),
  };
}

function offerData(input: OfferInput) {
  return {
    startsOn: dateObject(input.startsOn),
    endsOn: dateObject(input.endsOn),
    deadline: dateObject(input.deadline),
    capacity: input.capacity,
    approval: input.approval,
    strictOrder: input.strictOrder,
    minAge: input.minAge,
    maxAge: input.maxAge,
    description: input.description,
  };
}

/** Makes `roleIds` the roles that take a place and clears all others. */
async function saveRoles(
  tx: Prisma.TransactionClient,
  offerId: string,
  roleIds: readonly string[],
) {
  await tx.offerRole.updateMany({
    where: { offerId, roleId: { notIn: [...roleIds] }, occupies: true },
    data: { occupies: false },
  });
  for (const roleId of new Set(roleIds))
    await tx.offerRole.upsert({
      where: { offerId_roleId: { offerId, roleId } },
      update: { occupies: true },
      create: { offerId, roleId, occupies: true },
    });
}

/** Loads what the use cases check before they change an offer. */
export async function loadOfferableGroup(
  db: DatabaseReadClient,
  where: Prisma.GroupWhereInput,
) {
  const group = await db.group.findFirst({ where, select: groupSelect });
  if (!group) return null;
  const { type, offer, ...rest } = group;
  return {
    ...rest,
    offer: offer && { ...offer, startsOn: dateLabel(offer.startsOn) },
    purpose: type.purpose,
    roleIds: type.roles.map(({ id }) => id),
  };
}

function store(
  tx: Prisma.TransactionClient,
  assignPlaces: PlaceAssignment,
): OfferTransaction {
  const load = async (id: string) =>
    offerView(
      await tx.offer.findUniqueOrThrow({
        where: { id },
        select: offerSelect,
      }),
    );
  async function saved(id: string, roleIds: readonly string[]) {
    await saveRoles(tx, id, roleIds);
    return load(id);
  }
  return {
    loadGroup: (id) => loadOfferableGroup(tx, { id }),
    loadGroupOfOffer: (id) => loadOfferableGroup(tx, { offer: { id } }),
    async create(groupId, input) {
      const { id } = await tx.offer.create({
        data: { ...offerData(input), groupId },
      });
      return saved(id, input.occupyingRoleIds);
    },
    async update(id, input) {
      await tx.offer.update({
        where: { id },
        data: { ...offerData(input), revision: { increment: 1 } },
      });
      return saved(id, input.occupyingRoleIds);
    },
    async setPublished(id, published) {
      // Publishing again keeps the time of the first call.
      await tx.offer.updateMany({
        where: { id, publishedAt: published ? null : { not: null } },
        data: { publishedAt: published ? new Date() : null },
      });
      return load(id);
    },
    async recordAttendance(id, attended) {
      await tx.offer.update({
        where: { id },
        data: { attended, revision: { increment: 1 } },
      });
      return load(id);
    },
    assignPlaces: (groupId) => assignPlaces({ groupId }),
  };
}

function reads(db: Database): OfferReads {
  return {
    async listGroups(id) {
      const groups = await db.readClient("registrations").group.findMany({
        where: { id, type: { purpose: "OFFER" }, state: { not: "ARCHIVED" } },
        select: {
          id: true,
          name: true,
          campusId: true,
          state: true,
          type: { select: { id: true, name: true, roles: rolesByName } },
          offer: { select: offerSelect },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return groups.map(({ type: { roles, ...type }, offer, ...group }) => ({
        ...group,
        type,
        roles,
        offer: offer && offerView(offer),
      }));
    },
    listTypes: () =>
      db.readClient("registrations").groupType.findMany({
        where: { purpose: "OFFER" },
        select: { id: true, name: true, roles: rolesByName },
        orderBy: { name: "asc" },
      }),
  };
}

export function createOfferUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  assignPlaces: PlaceAssignment,
) {
  const deps: WriteDeps = { db, auth, access };
  const read = reads(db);
  const writes = (actor: Actor) => ({
    inTransaction: <T>(work: (tx: OfferTransaction) => Promise<T>) =>
      registrationsWrite(deps, actor, (tx) => work(store(tx, assignPlaces))),
  });
  return {
    create: (actor: Actor, command: OffersCreateCommand) =>
      createOffer(principal(actor), command, writes(actor)),
    update: (actor: Actor, command: OffersUpdateCommand) =>
      updateOffer(principal(actor), command, writes(actor)),
    publish: (actor: Actor, command: OffersPublishCommand) =>
      publishOffer(principal(actor), command, writes(actor)),
    recordAttendance: (actor: Actor, command: OffersRecordAttendanceCommand) =>
      recordAttendance(principal(actor), command, {
        ...writes(actor),
        today: () => dayOf(),
      }),
    list: (actor: Actor, query: OffersListQuery) =>
      listOffers(principal(actor), query, read),
    listTypes: (actor: Actor, query: OfferTypesListQuery) =>
      listOfferTypes(
        {
          managesAnyOffers: scopesFor(actor, "registration.manage").length > 0,
        },
        query,
        read,
      ),
  };
}
export type OfferUseCases = ReturnType<typeof createOfferUseCases>;
