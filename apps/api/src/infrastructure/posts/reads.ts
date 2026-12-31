import type { PostReads } from "@gemeinde/backend/posts";
import {
  postEditorPermissions,
  postPermissions,
} from "@gemeinde/contracts/access";
import type { PostState } from "@gemeinde/contracts/posts";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { Prisma } from "@prisma/client";
import { richText } from "@gemeinde/contracts/rich-text";
import type { PostPorts, Reader, Tx } from "./ports";

const named = {
  select: { id: true, name: true },
  orderBy: [{ name: "asc" }, { id: "asc" }],
} satisfies Prisma.GroupType$rolesArgs;
const groupSelect = {
  id: true,
  name: true,
  campusId: true,
  state: true,
  type: { select: { purpose: true, roles: named } },
} satisfies Prisma.GroupSelect;
const postSelect = {
  id: true,
  revision: true,
  title: true,
  text: true,
  state: true,
  publishedAt: true,
  publishAt: true,
  editedAt: true,
  author: { select: { firstName: true, lastName: true } },
  group: { select: groupSelect },
  roles: {
    select: { role: { select: { id: true, name: true } } },
    orderBy: { role: { name: "asc" } },
  },
} satisfies Prisma.PostSelect;

type MemberRole = { groupId: string; roleId: string };

function groupRow(
  {
    type: { purpose, roles },
    ...group
  }: Prisma.GroupGetPayload<{ select: typeof groupSelect }>,
  memberRoles: readonly MemberRole[],
) {
  return {
    ...group,
    purpose,
    roles,
    memberRoleIds: memberRoles
      .filter(({ groupId }) => groupId === group.id)
      .map(({ roleId }) => roleId),
  };
}

function postRow(
  {
    author,
    group,
    roles,
    text,
    ...post
  }: Prisma.PostGetPayload<{ select: typeof postSelect }>,
  memberRoles: readonly MemberRole[],
) {
  return {
    ...post,
    text: richText.parse(text),
    author: author && `${author.firstName} ${author.lastName}`,
    group: groupRow(group, memberRoles),
    roles: roles.map(({ role }) => role),
  };
}

/** The order in which each list is read. */
const orderOf = {
  DRAFT: { createdAt: "desc" },
  SCHEDULED: { publishAt: "asc" },
  PUBLISHED: { publishedAt: "desc" },
  ARCHIVED: { publishedAt: "desc" },
} satisfies Record<PostState, Prisma.PostOrderByWithRelationInput>;

/** Records as the actor sees them, for the rules of the use cases. */
export function postRecords(
  tx: Tx,
  ports: Pick<PostPorts, "ownMemberships">,
  reader: Reader,
) {
  const memberRoles = () =>
    tx.membership.findMany({
      where: ports.ownMemberships(reader),
      select: { groupId: true, roleId: true },
    });
  return {
    memberRoles,
    async group(id: string) {
      const row = await tx.group.findUnique({
        where: { id },
        select: groupSelect,
      });
      return row && groupRow(row, await memberRoles());
    },
    async posts(where: Prisma.PostWhereInput) {
      const [rows, roles] = await Promise.all([
        tx.post.findMany({
          where,
          select: postSelect,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        }),
        memberRoles(),
      ]);
      return rows.map((row) => postRow(row, roles));
    },
    async post(id: string) {
      const row = await tx.post.findUnique({
        where: { id },
        select: postSelect,
      });
      return row && postRow(row, await memberRoles());
    },
  };
}

export function postReads(
  tx: Tx,
  ports: PostPorts,
  actor: AccountActor,
): PostReads {
  const records = postRecords(tx, ports, actor);
  /** Narrows the list as far as the database can; the use case checks again. */
  function visible(
    state: PostState,
    memberRoles: readonly MemberRole[],
  ): Prisma.PostWhereInput {
    const published = state === "PUBLISHED";
    const reach = (published ? postPermissions : postEditorPermissions).map(
      (permission) => ports.groupsWith(actor, permission),
    );
    // A global right has no condition. Prisma would match nothing for an `OR`
    // that holds only empty conditions.
    if (reach.some((where) => !Object.keys(where).length)) return {};
    const byRight = reach.map((group) => ({ group }));
    if (!published) return { OR: byRight };
    const byMembership = memberRoles.map(({ groupId, roleId }) => ({
      groupId,
      OR: [{ roles: { none: {} } }, { roles: { some: { roleId } } }],
    }));
    return { OR: [...byRight, ...byMembership] };
  }
  return {
    loadPost: (id) => records.post(id),
    async listPosts({ state, groupId, mine, offset, limit }) {
      const memberRoles = await records.memberRoles();
      const rows = await tx.post.findMany({
        where: {
          state,
          groupId,
          group: {
            type: { purpose: { not: "USER" } },
            ...(!groupId && { state: { not: "ARCHIVED" } }),
            ...(mine && {
              id: { in: memberRoles.map((member) => member.groupId) },
            }),
          },
          ...visible(state, memberRoles),
        },
        select: postSelect,
        orderBy: [orderOf[state], { id: "asc" }],
        skip: offset,
        take: limit,
      });
      return rows.map((row) => postRow(row, memberRoles));
    },
    postsWithImage: (imageId) =>
      records.posts({ images: { some: { imageId } } }),
    async listGroups() {
      const [groups, memberRoles] = await Promise.all([
        tx.group.findMany({
          where: ports.groupsWith(actor, "post.edit"),
          select: groupSelect,
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
        records.memberRoles(),
      ]);
      return groups.map((group) => groupRow(group, memberRoles));
    },
  };
}
