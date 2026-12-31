import {
  exportPeopleCsv,
  getPersonActivity,
  getPersonDetails,
  getPersonHistory,
  listMailRecipients,
  listPersonNames,
  mayExportPeople,
  searchPeople,
  type PeopleFilter,
} from "@gemeinde/backend/people";
import { peopleQuery } from "@gemeinde/contracts/people";
import type { Prisma } from "@prisma/client";
import {
  eventWhere,
  groupWhere,
  hasUserMembership,
  personWhere,
  withoutHiddenUserGroups,
  type Actor,
} from "../../access";
import type { AuditReads } from "../../audit-reads";
import type { Database, DatabaseReadClient } from "../../database";
import { groupTarget } from "@gemeinde/backend/groups";
import {
  loadPerson,
  membershipSelect,
  peopleActor,
  target,
} from "../../people-store";
import {
  activeMemberships,
  dateLabel,
  filterPerson,
  personLabel,
} from "../../primitives";
import type { RecipientReader } from "../../people-query";
import type { UseCaseInput } from "../use-case-input";

type ScopedPerson = NonNullable<Awaited<ReturnType<typeof loadPerson>>> &
  ReturnType<typeof target>;
type PersonView = ReturnType<typeof filterPerson>;

const personOrder = [
  { lastName: "asc" },
  { firstName: "asc" },
  { id: "asc" },
] satisfies Prisma.PersonOrderByWithRelationInput[];
const match = (value: string) => ({
  contains: value.replace(/[\\%_]/g, "\\$&"),
  mode: "insensitive" as const,
});

type SearchRight = {
  permission: "person.read" | "person.export";
  level: number;
};

/** People in the group and with the role, if the filter names any. */
function membershipFilter(
  actor: RecipientReader,
  { groupId, role }: PeopleFilter,
): Prisma.PersonWhereInput[] {
  if (!groupId && !role) return [];
  const some: Prisma.MembershipWhereInput = { ...activeMemberships(), groupId };
  if (role) {
    some.role = { name: role };
    // The filter must not tell who has the role in a hidden group.
    some.group = {
      AND: [groupWhere(actor, "group.read"), withoutHiddenUserGroups(actor)],
    };
  }
  return [{ memberships: { some } }];
}

function people(
  db: DatabaseReadClient,
  actor: RecipientReader,
  filters: PeopleFilter,
  { permission, level }: SearchRight,
) {
  const combined = (classification: number) => ({
    AND: [
      personWhere(actor, "person.read", classification),
      personWhere(actor, permission, classification),
    ],
  });
  const where: Prisma.PersonWhereInput = {
    archivedAt: filters.archived === "true" ? { not: null } : null,
    AND: [
      combined(Math.max(level, filters.campusId || filters.statusId ? 2 : 1)),
      { campusId: filters.campusId, statusId: filters.statusId },
      ...membershipFilter(actor, filters),
    ],
  };
  const q = filters.q;
  if (q) {
    const search: Prisma.PersonWhereInput[] = q.split(/\s+/).map((part) => ({
      OR: [{ firstName: match(part) }, { lastName: match(part) }],
    }));
    where.OR = [
      { AND: search },
      {
        ...combined(3),
        OR: [{ email: match(q) }, { phone: match(q) }, { address: match(q) }],
      },
    ];
  }
  return db.person.findMany({
    where,
    include: {
      memberships: { ...membershipSelect, where: activeMemberships() },
    },
    orderBy: personOrder,
  });
}

function searchable(db: DatabaseReadClient, actor: RecipientReader) {
  return {
    async loadGroup(id: string) {
      const group = await db.group.findFirst({
        where: { id, AND: [withoutHiddenUserGroups(actor)] },
      });
      return group && groupTarget(group);
    },
    async search(
      filters: PeopleFilter,
      permission: SearchRight["permission"],
      level: number,
    ) {
      return (await people(db, actor, filters, { permission, level })).map(
        (person) => ({ ...person, ...target(person) }),
      );
    },
    view: filterPerson,
  };
}

async function relationships(db: DatabaseReadClient, actor: Actor, id: string) {
  const rows = await db.relationship.findMany({
    where: {
      archivedAt: null,
      OR: [
        {
          sourceId: id,
          target: { archivedAt: null, ...personWhere(actor) },
        },
        {
          targetId: id,
          source: { archivedAt: null, ...personWhere(actor) },
        },
      ],
    },
    include: { source: true, target: true },
  });
  return rows.map((row) => ({
    id: row.id,
    source: personLabel(row.source),
    target: personLabel(row.target),
    kind: row.kind,
  }));
}

const visibleMemberships = (db: DatabaseReadClient, actor: Actor, id: string) =>
  db.membership.findMany({
    where: {
      personId: id,
      archivedAt: null,
      group: {
        AND: [groupWhere(actor, "group.read"), withoutHiddenUserGroups(actor)],
      },
    },
    select: {
      id: true,
      state: true,
      validFrom: true,
      validTo: true,
      group: { select: { name: true } },
      role: { select: { name: true } },
    },
    orderBy: [{ group: { name: "asc" } }, { validFrom: "desc" }],
  });

async function activity(db: DatabaseReadClient, actor: Actor, id: string) {
  const [memberships, assignments] = await Promise.all([
    visibleMemberships(db, actor, id),
    db.assignmentAttempt.findMany({
      where: {
        personId: id,
        position: {
          event: eventWhere(actor, "service.read", "service.assign"),
        },
      },
      select: {
        id: true,
        state: true,
        position: {
          select: {
            number: true,
            service: { select: { name: true } },
            event: {
              select: {
                id: true,
                archivedAt: true,
                appointment: {
                  select: { title: true, startsAt: true, archivedAt: true },
                },
                eventGroup: { select: { archivedAt: true } },
              },
            },
          },
        },
      },
      orderBy: [
        { position: { event: { appointment: { startsAt: "desc" } } } },
        { requestedAt: "desc" },
        { id: "asc" },
      ],
    }),
  ]);
  return {
    memberships: memberships.map((membership) => ({
      id: membership.id,
      state: membership.state,
      groupName: membership.group.name,
      roleName: membership.role.name,
      validFrom: dateLabel(membership.validFrom),
      validTo: membership.validTo ? dateLabel(membership.validTo) : null,
    })),
    assignments: assignments.map(({ id, state, position }) => {
      const { event } = position;
      const { title, startsAt } = event.appointment;
      const archived =
        event.archivedAt ||
        event.appointment.archivedAt ||
        event.eventGroup.archivedAt;
      return {
        id,
        state,
        eventId: archived ? null : event.id,
        title,
        startsAt: startsAt.toISOString(),
        serviceName: position.service.name,
        number: position.number,
      };
    }),
  };
}

function visibleAuthors(db: DatabaseReadClient, actor: Actor, ids: string[]) {
  const actorScope = personWhere(actor).OR;
  return db.person.findMany({
    where: {
      id: { in: ids },
      ...(actorScope ? { OR: [{ id: actor.personId }, ...actorScope] } : {}),
    },
    select: { id: true, firstName: true, lastName: true },
  });
}

function reader(db: DatabaseReadClient) {
  return {
    async loadPerson(id: string) {
      const person = await loadPerson(db, id);
      return person && { ...person, ...target(person) };
    },
  };
}

function mailRecipients(
  database: Database,
  reader: RecipientReader,
  query: UseCaseInput<typeof listMailRecipients>,
) {
  const db = database.readClient("people");
  return listMailRecipients<ScopedPerson, PersonView>(
    query,
    peopleActor(reader),
    {
      ...searchable(db, reader),
      async loadView(id) {
        const { accountId } = reader;
        if (!accountId) return null;
        const view = await db.savedView.findFirst({
          where: { id, accountId, archivedAt: null },
          select: { filters: true },
        });
        return view && peopleQuery.parse(view.filters);
      },
    },
  );
}

export function createPeopleQueries(database: Database, audit: AuditReads) {
  return {
    list: (actor: Actor, query: UseCaseInput<typeof searchPeople>) =>
      searchPeople<ScopedPerson, PersonView>(
        query,
        peopleActor(actor),
        searchable(database.readClient("people"), actor),
      ),
    names: (actor: Actor) =>
      listPersonNames({
        visibleNames: (permission) =>
          database.readClient("people").person.findMany({
            where: { archivedAt: null, ...personWhere(actor, permission) },
            select: { id: true, firstName: true, lastName: true },
            orderBy: personOrder,
          }),
      }),
    detail: (actor: Actor, query: UseCaseInput<typeof getPersonDetails>) => {
      const db = database.readClient("people");
      return getPersonDetails<ScopedPerson, PersonView>(
        query,
        peopleActor(actor),
        {
          ...reader(db),
          relationships: (id) => relationships(db, actor, id),
          hasUserMembership: async (id) => !!(await hasUserMembership(db, id)),
          view: filterPerson,
        },
      );
    },
    activity: (actor: Actor, query: UseCaseInput<typeof getPersonActivity>) => {
      const db = database.readClient("people");
      return getPersonActivity(query, peopleActor(actor), {
        ...reader(db),
        activity: (id) => activity(db, actor, id),
      });
    },
    history: async (
      actor: Actor,
      query: UseCaseInput<typeof getPersonHistory>,
    ) => {
      const db = database.readClient("people");
      const events = await getPersonHistory(query, peopleActor(actor), {
        ...reader(db),
        audit: (id) => audit.personChanges(id),
        visibleAuthors: (ids) => visibleAuthors(db, actor, ids),
      });
      return events.map((event) => ({ ...event, at: event.at.toISOString() }));
    },
    exportCsv: (actor: Actor, query: UseCaseInput<typeof exportPeopleCsv>) =>
      exportPeopleCsv<ScopedPerson, PersonView>(
        query,
        peopleActor(actor),
        mayExportPeople(actor.rights),
        {
          ...searchable(database.readClient("people"), actor),
          logExport: (details) =>
            database.writeOwned("people", actor.personId, () =>
              database.logAccess({
                model: "Person",
                operation: "EXPORT",
                recordId: "all",
                details,
              }),
            ),
        },
      ),
    /** Mail recipients for the messaging module, within the actor's scopes. */
    recipients: (
      actor: RecipientReader,
      query: UseCaseInput<typeof listMailRecipients>,
    ) => mailRecipients(database, actor, query),
  };
}
export type PeopleQueries = ReturnType<typeof createPeopleQueries>;
