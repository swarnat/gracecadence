import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import type { Database } from "../../database";
import { dateLabel, instantLabel } from "../../primitives";

export const createMembershipDisclosure =
  (db: Database): DisclosureOf<"memberships" | "groupContacts"> =>
  async (personIds) => {
    const memberships = await db.readClient("groups").membership.findMany({
      where: { personId: { in: personIds } },
      select: {
        group: { select: { name: true } },
        role: { select: { name: true } },
        state: true,
        validFrom: true,
        validTo: true,
        archivedAt: true,
      },
      orderBy: { validFrom: "desc" },
    });
    const contacts = await db.readClient("groups").groupContact.findMany({
      where: { personId: { in: personIds } },
      select: { group: { select: { name: true } }, nameVisible: true },
      orderBy: { groupId: "asc" },
    });
    return {
      groupContacts: contacts.map(({ group, nameVisible }) => ({
        group: group.name,
        nameVisible,
      })),
      memberships: memberships.map(
        ({ group, role, state, validFrom, validTo, archivedAt }) => ({
          group: group.name,
          role: role.name,
          state,
          validFrom: dateLabel(validFrom),
          validTo: validTo && dateLabel(validTo),
          archivedAt: instantLabel(archivedAt),
        }),
      ),
    };
  };
