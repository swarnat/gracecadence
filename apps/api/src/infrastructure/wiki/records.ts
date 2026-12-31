import type { WikiGroup } from "@gemeinde/backend/wiki";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { Prisma } from "@prisma/client";
import type { Tx, WikiPorts } from "./ports";

const groupSelect = {
  id: true,
  name: true,
  campusId: true,
  state: true,
  type: { select: { purpose: true } },
} satisfies Prisma.GroupSelect;
const areaSelect = {
  id: true,
  name: true,
  revision: true,
  group: { select: groupSelect },
  categories: {
    select: { id: true, name: true },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  },
  _count: { select: { pages: true } },
} satisfies Prisma.WikiAreaSelect;

/** Reads areas and groups as the rules need them for the actor. */
export function wikiRecords(
  tx: Tx,
  ports: Pick<WikiPorts, "ownMemberships">,
  actor: AccountActor,
) {
  async function ownGroups() {
    const memberships = await tx.membership.findMany({
      where: ports.ownMemberships(actor),
      select: { groupId: true },
    });
    return new Set(memberships.map(({ groupId }) => groupId));
  }
  const groupRow = (
    {
      type: { purpose },
      ...group
    }: Prisma.GroupGetPayload<{ select: typeof groupSelect }>,
    own: ReadonlySet<string>,
  ): WikiGroup => ({ ...group, purpose, isMember: own.has(group.id) });
  return {
    async groups(where: Prisma.GroupWhereInput) {
      const own = await ownGroups();
      const rows = await tx.group.findMany({
        where,
        select: groupSelect,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return rows.map((row) => groupRow(row, own));
    },
    async areas(where?: Prisma.WikiAreaWhereInput) {
      const own = await ownGroups();
      const rows = await tx.wikiArea.findMany({
        where,
        select: areaSelect,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return rows.map(({ group, _count, ...area }) => ({
        ...area,
        pages: _count.pages,
        group: group && groupRow(group, own),
      }));
    },
  };
}
