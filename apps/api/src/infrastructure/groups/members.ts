import { principal, type Actor } from "../../access";
import type { AuditReads } from "../../audit-reads";
import type { DatabaseReadClient } from "../../database";
import {
  activeMemberships,
  berlinDayEnd,
  dateLabel,
  dayOf,
  personLabel,
} from "../../primitives";
import type { Member } from "./transactions";

export function member(record: Member) {
  return {
    id: record.id,
    personId: record.personId,
    roleId: record.roleId,
    role: record.role,
    state: record.state,
    validFrom: dateLabel(record.validFrom),
    validTo: record.validTo ? dateLabel(record.validTo) : null,
    person: personLabel(record.person),
  };
}

export function membershipReader(
  db: DatabaseReadClient,
  audit: AuditReads,
  actor: Actor,
) {
  return {
    load: (id: string) =>
      db.group.findUnique({
        where: { id },
        select: {
          id: true,
          campusId: true,
          type: { select: { purpose: true } },
        },
      }),
    async list(
      groupId: string,
      { at, history }: { at?: string; history: boolean },
    ) {
      const where = history ? { archivedAt: null } : activeMemberships(at);
      const historicAt =
        !history && at && at < dayOf() ? berlinDayEnd(at) : null;
      const members = await db.membership.findMany({
        where: {
          groupId,
          ...where,
          person: history || historicAt ? undefined : { archivedAt: null },
        },
        include: { person: true, role: true },
        orderBy: [
          { person: { lastName: "asc" } },
          { person: { firstName: "asc" } },
          { validFrom: "desc" },
        ],
      });
      const archived = historicAt
        ? await audit.archivedPeopleAt(
            members.map((membership) => membership.person),
            historicAt,
          )
        : new Set<string>();
      return members
        .filter(({ personId }) => !archived.has(personId))
        .filter(
          ({ person }) =>
            !person.archivedAt ||
            principal(actor).allows("person.archive", {
              campusId: person.campusId,
              groupIds: historicAt ? [groupId] : [],
            }),
        )
        .map(member);
    },
  };
}
