import {
  exportPeopleCsv,
  getPersonActivity,
  getPersonDetails,
  getPersonHistory,
  listMailRecipients,
  searchPeople,
  type PeopleFilter,
} from "@gemeinde/backend/people";
import type { Prisma } from "@prisma/client";
import {
  eventWhere,
  groupWhere,
  hasUserMembership,
  personWhere,
  type Actor,
} from "../../access";
import type { AuditReads } from "../../audit-reads";
import type { Database, DatabaseReadClient } from "../../database";
import { groupTarget } from "@gemeinde/backend/groups";
import type { PeopleQueries } from "../../people-query";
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

function people(
  db: DatabaseReadClient,
  actor: Actor,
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
      ...(filters.groupId
        ? [
            {
              memberships: {
                some: { ...activeMemberships(), groupId: filters.groupId },
              },
            },
          ]
        : []),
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

function searchable(db: DatabaseReadClient, actor: Actor) {
  return {
    async loadGroup(id: string) {
      const group = await db.group.findUnique({ where: { id } });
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

async function activity(db: DatabaseReadClient, actor: Actor, id: string) {
  const [memberships, assignments] = await Promise.all([
    db.membership.findMany({
      where: {
        personId: id,
        archivedAt: null,
        group: groupWhere(actor, "group.read"),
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
    }),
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

export function createPeopleQueries(
  database: Database,
  audit: AuditReads,
): PeopleQueries {
  return {
    list: (actor, filter) =>
      searchPeople<ScopedPerson, PersonView>(
        { name: "people.search.v1", filter },
        peopleActor(actor),
        searchable(database.readClient("people"), actor),
      ),
    detail: (actor, personId) => {
      const db = database.readClient("people");
      return getPersonDetails<ScopedPerson, PersonView>(
        { name: "people.get-details.v1", personId },
        peopleActor(actor),
        {
          ...reader(db),
          relationships: (id) => relationships(db, actor, id),
          hasUserMembership: async (id) => !!(await hasUserMembership(db, id)),
          view: filterPerson,
        },
      );
    },
    activity: (actor, personId) => {
      const db = database.readClient("people");
      return getPersonActivity(
        { name: "people.get-activity.v1", personId },
        peopleActor(actor),
        {
          ...reader(db),
          activity: (id) => activity(db, actor, id),
        },
      );
    },
    async history(actor, personId) {
      const db = database.readClient("people");
      const events = await getPersonHistory(
        { name: "people.get-history.v1", personId },
        peopleActor(actor),
        {
          ...reader(db),
          audit: audit.personChanges.bind(audit),
          visibleAuthors: (ids) => visibleAuthors(db, actor, ids),
        },
      );
      return events.map((event) => ({ ...event, at: event.at.toISOString() }));
    },
    exportCsv: (actor, filter) =>
      exportPeopleCsv<ScopedPerson, PersonView>(
        { name: "people.export-csv.v1", filter },
        peopleActor(actor),
        actor.rights.some((right) => right.permission === "person.export"),
        searchable(database.readClient("people"), actor),
      ),
    recipients: (actor, groupId, q) =>
      listMailRecipients<ScopedPerson, PersonView>(
        { name: "people.list-mail-recipients.v1", groupId, q },
        peopleActor(actor),
        searchable(database.readClient("people"), actor),
      ),
  };
}
