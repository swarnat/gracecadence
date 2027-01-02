import {
  getGroupPublication,
  getPublicGroup,
  listPublicGroups,
  titleImageUses,
  updateGroupPublication,
  type GroupPublicationStore,
} from "@gemeinde/backend/groups";
import type { GroupContactOf } from "@gemeinde/contracts/followups";
import type {
  GroupPublicationInput,
  GroupsGetPublicationQuery,
  GroupsGetPublicQuery,
  GroupsListPublicQuery,
  GroupsReadPublicImageQuery,
  GroupsUpdatePublicationCommand,
  PublicGroup,
  PublicProfile,
} from "@gemeinde/contracts/group-publication";
import type { ImageSize, ImageUsage } from "@gemeinde/contracts/images";
import type { OfferProfiles } from "@gemeinde/contracts/registrations";
import { requireFound } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import { personWhere, principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import { dateObject, dayOf } from "../../primitives";
import type { WriteDeps } from "../write-transaction";
import { groupsWrite } from "./write";

/** Whether the person could open a request. */
type HasAccount = (personId: string) => Promise<boolean>;
const personName = { id: true, firstName: true, lastName: true } as const;
const withProfile = {
  type: { select: { name: true, purpose: true } },
  campus: { select: { id: true, name: true } },
  publication: {
    include: { image: { select: { width: true, height: true } } },
  },
  contact: { include: { person: { select: personName } } },
} satisfies Prisma.GroupInclude;
type ProfiledGroup = Prisma.GroupGetPayload<{ include: typeof withProfile }>;

const publishedGroup: Prisma.GroupWhereInput = {
  state: "ACTIVE",
  type: { purpose: { notIn: ["USER", "OFFER"] } },
  publication: { publishedAt: { not: null } },
};
/** Groups with something public, be it their own page or their offer. */
const visibleGroup = (): Prisma.GroupWhereInput => ({
  state: "ACTIVE",
  OR: [
    publishedGroup,
    {
      type: { purpose: "OFFER" },
      offer: {
        publishedAt: { not: null },
        endsOn: { gte: dateObject(dayOf()) },
      },
    },
  ],
});

const fullName = (person: { firstName: string; lastName: string }) =>
  `${person.firstName} ${person.lastName}`;
const imageOf = ({ publication }: Pick<ProfiledGroup, "publication">) =>
  publication?.imageId && publication.image
    ? {
        id: publication.imageId,
        alt: publication.imageAlt,
        ...publication.image,
      }
    : null;
const profileOf = (group: ProfiledGroup): PublicProfile => ({
  campus: group.campus,
  image: imageOf(group),
  contact: group.contact && {
    groupId: group.id,
    name: group.contact.nameVisible ? fullName(group.contact.person) : null,
  },
});

function load(db: Pick<DatabaseReadClient, "group">, hasAccount: HasAccount) {
  return async (groupId: string) => {
    const group = await db.group.findUnique({
      where: { id: groupId },
      include: withProfile,
    });
    if (!group) return null;
    const { publication, contact } = group;
    return {
      id: group.id,
      campusId: group.campusId,
      state: group.state,
      purpose: group.type.purpose,
      publication: {
        revision: publication?.revision ?? 0,
        published: !!publication?.publishedAt,
        description: publication?.description ?? "",
        meetingTimes: publication?.meetingTimes ?? "",
        image: imageOf(group),
        contact: contact && {
          person: contact.person,
          nameVisible: contact.nameVisible,
          reachable: await hasAccount(contact.personId),
        },
      },
    };
  };
}

/** A new record per person, so that erasing one leaves no trace of them. */
async function saveContact(
  tx: Prisma.TransactionClient,
  groupId: string,
  contact: GroupPublicationInput["contact"],
) {
  const present = await tx.groupContact.findUnique({ where: { groupId } });
  if (contact && present?.personId === contact.personId) {
    await tx.groupContact.update({
      where: { groupId },
      data: { nameVisible: contact.nameVisible },
    });
    return;
  }
  await tx.groupContact.deleteMany({ where: { groupId } });
  if (contact) await tx.groupContact.create({ data: { groupId, ...contact } });
}

function store(
  tx: Prisma.TransactionClient,
  actor: Actor,
  hasAccount: HasAccount,
): GroupPublicationStore {
  return {
    load: load(tx, hasAccount),
    ownsImage: async (groupId, id) =>
      !!(await tx.image.findFirst({
        where: { id, groupId },
        select: { id: true },
      })),
    mayBeContact: async (id) =>
      !!(await tx.person.findFirst({
        where: {
          id,
          archivedAt: null,
          // The same people that the dialog offers, including oneself.
          AND: id === actor.personId ? [] : [personWhere(actor, "person.read")],
        },
        select: { id: true },
      })) && (await hasAccount(id)),
    async save(groupId, input) {
      const { published, description, meetingTimes, image, contact } = input;
      const present = await tx.groupPublication.findUnique({
        where: { groupId },
        select: { publishedAt: true },
      });
      const data = {
        description,
        meetingTimes,
        imageId: image?.id ?? null,
        imageAlt: image?.alt ?? "",
        publishedAt: published ? (present?.publishedAt ?? new Date()) : null,
      };
      await tx.groupPublication.upsert({
        where: { groupId },
        update: { ...data, revision: { increment: 1 } },
        create: { groupId, ...data, revision: 1 },
      });
      await saveContact(tx, groupId, contact);
    },
  };
}

/** Changes what the public sees of a group. */
export function createGroupPublication(
  db: Database,
  auth: Auth,
  access: Access,
  hasAccount: HasAccount,
) {
  const deps: WriteDeps = { db, auth, access };
  return {
    update: (actor: Actor, command: GroupsUpdatePublicationCommand) =>
      updateGroupPublication(principal(actor), command, {
        inTransaction: (work) =>
          groupsWrite(deps, actor, (tx) => work(store(tx, actor, hasAccount))),
      }),
    get: (actor: Actor, query: GroupsGetPublicationQuery) =>
      getGroupPublication(principal(actor), query, {
        load: load(db.readClient("groups"), hasAccount),
      }),
  };
}
export type GroupPublicationUseCases = ReturnType<
  typeof createGroupPublication
>;

/** What anybody may read without signing in. */
export function createPublicGroups(
  db: Database,
  files: {
    read: (id: string, size: ImageSize) => Promise<Uint8Array | null>;
  },
) {
  const { group } = db.readClient("groups");
  const port = {
    async published({
      id,
      take,
    }: {
      id?: string;
      take?: number;
    }): Promise<PublicGroup[]> {
      const groups = await group.findMany({
        where: { ...publishedGroup, id },
        take,
        include: withProfile,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return groups.map((found) => ({
        ...profileOf(found),
        id: found.id,
        name: found.name,
        type: found.type.name,
        description: found.publication?.description ?? "",
        meetingTimes: found.publication?.meetingTimes ?? "",
      }));
    },
  };
  return {
    list: (query: GroupsListPublicQuery) => listPublicGroups(query, port),
    get: (query: GroupsGetPublicQuery) => getPublicGroup(query, port),
    readImage: async ({ imageId, size }: GroupsReadPublicImageQuery) => {
      requireFound(
        await group.findFirst({
          where: { AND: [visibleGroup(), { publication: { imageId } }] },
          select: { id: true },
        }),
      );
      return requireFound(await files.read(imageId, size));
    },
  };
}
export type PublicGroups = ReturnType<typeof createPublicGroups>;

/** Campus, image and contact of groups whose offer is shown. */
export const createGroupProfiles =
  (db: Database): OfferProfiles =>
  async (groupIds) => {
    const groups = await db.readClient("groups").group.findMany({
      where: { id: { in: groupIds } },
      include: withProfile,
    });
    return new Map(groups.map((group) => [group.id, profileOf(group)]));
  };

export const createGroupContact =
  (db: Database): GroupContactOf =>
  async (groupId) => {
    const group = await db.readClient("groups").group.findFirst({
      where: { AND: [visibleGroup(), { id: groupId }] },
      select: {
        name: true,
        campusId: true,
        contact: { select: { personId: true } },
      },
    });
    return group?.contact
      ? {
          name: group.name,
          campusId: group.campusId,
          personId: group.contact.personId,
        }
      : null;
  };

/** Title images, for the warning before somebody deletes one. */
export function createTitleImageUsage(db: Database): ImageUsage {
  const { group } = db.readClient("groups");
  const used = (imageId: string) => ({ publication: { imageId } });
  return {
    readable: async (_, imageId) =>
      !!(await group.findFirst({
        where: { AND: [visibleGroup(), used(imageId)] },
        select: { id: true },
      })),
    async uses(actor, imageId) {
      const groups = await group.findMany({
        where: used(imageId),
        include: { type: { select: { purpose: true } } },
      });
      const visible = new Set(
        (
          await group.findMany({
            where: { AND: [visibleGroup(), used(imageId)] },
            select: { id: true },
          })
        ).map(({ id }) => id),
      );
      return titleImageUses(
        principal(actor),
        groups.map(({ id, name, campusId, type }) => ({
          id,
          name,
          campusId,
          purpose: type.purpose,
          visible: visible.has(id),
        })),
      );
    },
  };
}
