import { accessOperation } from "@gemeinde/contracts/administration";
import {
  personFields,
  type PeopleQuery,
  type PersonField,
  type PersonInput,
} from "@gemeinde/contracts/people";
import {
  assertWritable,
  csvText,
  keysOf,
  requireAllowed,
  requirePermission,
  UseCaseError,
} from "@gemeinde/foundation";
import { relationshipOf } from "../domain/relationship.js";
import {
  find,
  type Actor,
  type PersonScope,
  type PersonState,
} from "./people.js";

type Query<Name extends PeopleQuery["name"]> = Extract<
  PeopleQuery,
  { name: Name }
>;
export type PeopleFilter = Query<"people.search.v1">["filter"];
const fields = keysOf(personFields);
const personRead = "person.read";
type PersonLabel = { id: string; firstName: string; lastName: string };
type Relationship = {
  id: string;
  person: PersonLabel;
  kind: "SPOUSE" | "PARENT" | "CHILD";
};

type VisiblePerson = PersonLabel & { archivedAt: Date | null };
type VisibleRow = PersonState;
interface SearchPort<Person extends VisibleRow, View extends VisiblePerson> {
  loadGroup(id: string): Promise<PersonScope | null>;
  search(
    filters: PeopleFilter,
    access: "person.read" | "person.export",
    level: number,
  ): Promise<Person[]>;
  view(person: Person, level: number): View;
}

function level(
  actor: Actor,
  person: PersonScope,
  permission: "person.read" | "person.edit" | "person.export" = personRead,
) {
  return (
    [5, 4, 3, 2, 1].find((classification) =>
      actor.allows(permission, person, classification),
    ) ?? 0
  );
}

async function search<Person extends VisibleRow, View extends VisiblePerson>(
  actor: Actor,
  filter: PeopleFilter,
  port: SearchPort<Person, View>,
  {
    permission = personRead,
    minimum = 1,
  }: { permission?: "person.read" | "person.export"; minimum?: number } = {},
) {
  if (filter.archived === "true") requirePermission(actor, "person.archive");
  if (filter.groupId) {
    const group = await port.loadGroup(filter.groupId);
    if (!group) throw UseCaseError.notFound();
    requirePermission(actor, "group.read", group);
  }
  return port.search(filter, permission, minimum);
}

export async function searchPeople<
  Person extends VisibleRow,
  View extends VisiblePerson,
>(
  query: Query<"people.search.v1">,
  actor: Actor,
  port: SearchPort<Person, View>,
) {
  return (await search(actor, query.filter, port)).flatMap((person) => {
    const visible = level(actor, person);
    return visible ? [port.view(person, visible)] : [];
  });
}

export function listPersonNames(port: {
  /** Active people within the scopes of the right, only by name. */
  visibleNames(permission: typeof personRead): Promise<PersonLabel[]>;
}) {
  return port.visibleNames(personRead);
}

export async function getPersonDetails<
  Person extends VisibleRow,
  View extends VisiblePerson,
>(
  query: Query<"people.get-details.v1">,
  actor: Actor,
  port: {
    loadPerson(id: string): Promise<Person | null>;
    relationships(id: string): Promise<
      {
        id: string;
        source: PersonLabel;
        target: PersonLabel;
        kind: Relationship["kind"];
      }[]
    >;
    hasUserMembership(id: string): Promise<boolean>;
    view(person: Person, classification: number): View;
  },
) {
  const { personId } = query;
  const person = await find(port, actor, personId);
  const visible = level(actor, person);
  const relationships = visible < 2 ? [] : await port.relationships(personId);
  const editable = person.archivedAt ? 0 : level(actor, person, "person.edit");
  const canManageIdentity =
    actor.allows("access.manage") || !(await port.hasUserMembership(personId));
  return {
    ...port.view(person, visible),
    relationships: relationships.map((link): Relationship => ({
      id: link.id,
      ...relationshipOf(link, (id) => id === personId),
    })),
    editableFields: fields.filter(
      (field) =>
        personFields[field] <= Math.min(editable, visible) &&
        (field !== "email" || canManageIdentity),
    ),
    canInvite:
      canManageIdentity &&
      !person.archivedAt &&
      visible >= 3 &&
      actor.allows("person.invite", person),
    canArchive:
      canManageIdentity &&
      !person.mergedIntoId &&
      actor.allows("person.archive"),
    canDelete:
      canManageIdentity && !!person.archivedAt && actor.allows("person.delete"),
    canDisclose:
      canManageIdentity &&
      !person.mergedIntoId &&
      actor.allows("person.disclose"),
  };
}

export async function getPersonActivity<Activity>(
  query: Query<"people.get-activity.v1">,
  actor: Actor,
  port: {
    loadPerson(id: string): Promise<PersonState | null>;
    activity(id: string): Promise<Activity>;
  },
) {
  await find(port, actor, query.personId);
  return port.activity(query.personId);
}

type AuditEntry = {
  actorId: string | null;
  operation: string;
  before: unknown;
  after: unknown;
};
export async function getPersonHistory<Audit extends AuditEntry>(
  query: Query<"people.get-history.v1">,
  actor: Actor,
  port: {
    loadPerson(id: string): Promise<PersonState | null>;
    audit(id: string): Promise<Audit[]>;
    visibleAuthors(ids: string[]): Promise<PersonLabel[]>;
  },
) {
  const person = await find(port, actor, query.personId);
  const visible = level(actor, person);
  const audit = await port.audit(query.personId);
  const ids = [
    ...new Set(
      audit.flatMap((event) => (event.actorId ? [event.actorId] : [])),
    ),
  ];
  const names = new Map(
    (await port.visibleAuthors(ids)).map((author) => [
      author.id,
      author.firstName + " " + author.lastName,
    ]),
  );
  function hide(data: unknown) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    return Object.fromEntries(
      Object.entries(data).filter(
        ([field]) =>
          field === "archivedAt" ||
          (Object.hasOwn(personFields, field) &&
            personFields[field as PersonField] <= visible),
      ),
    );
  }
  return audit
    .map((event) => ({
      ...event,
      actorId: event.actorId && names.has(event.actorId) ? event.actorId : null,
      actorHidden: !!event.actorId && !names.has(event.actorId),
      actor: event.actorId ? names.get(event.actorId) : undefined,
      before: hide(event.before),
      after: hide(event.after),
    }))
    .filter(
      (event) =>
        accessOperation.safeParse(event.operation).success ||
        JSON.stringify(event.before) !== JSON.stringify(event.after),
    );
}

export async function exportPeopleCsv<
  Person extends VisibleRow,
  View extends VisiblePerson,
>(
  query: Query<"people.export-csv.v1">,
  actor: Actor,
  canExport: boolean,
  port: SearchPort<Person, View> & {
    /** Records in the audit log what the actor took along. */
    logExport(details: { records: number; fields: string[] }): Promise<void>;
  },
) {
  // The log would name the simulated person.
  assertWritable(actor);
  requireAllowed(canExport);
  const records = (
    await search(actor, query.filter, port, { permission: "person.export" })
  ).flatMap((person) => {
    const visible = Math.min(
      level(actor, person),
      level(actor, person, "person.export"),
    );
    return visible ? [port.view(person, visible)] : [];
  });
  const columns = fields.filter((field) =>
    records.some((record) => Object.hasOwn(record, field)),
  );
  await port.logExport({ records: records.length, fields: columns });
  return csvText([
    columns,
    ...records.map((row) =>
      columns.map((field) => (row as Partial<PersonInput>)[field] ?? ""),
    ),
  ]);
}

/** Contact data belongs to this level. */
const contactLevel = { minimum: personFields.email };

export async function listMailRecipients<
  Person extends VisibleRow,
  View extends VisiblePerson,
>(
  query: Query<"people.list-mail-recipients.v1">,
  actor: Actor,
  port: SearchPort<Person, View> & {
    /** The filter of a view that the actor saved. */
    loadView(id: string): Promise<PeopleFilter | null>;
  },
) {
  const { filter, viewId, letters } = query;
  let people = await search(actor, filter, port, contactLevel);
  if (viewId) {
    const view = await port.loadView(viewId);
    if (!view) throw UseCaseError.notFound();
    // Nobody writes to archived people, whatever the view shows.
    const viewed = { ...view, archived: undefined };
    const matches = await search(actor, viewed, port, contactLevel);
    const ids = new Set(matches.map(({ id }) => id));
    people = people.filter(({ id }) => ids.has(id));
  }
  return people.flatMap((person) => {
    const visible = level(actor, person);
    if (
      (!person.email && !letters) ||
      visible < contactLevel.minimum ||
      !actor.allows("mail.send", person)
    )
      return [];
    const { id, firstName, lastName, email } = person;
    return [
      {
        id,
        firstName,
        lastName,
        email,
        fields: port.view(person, visible),
      },
    ];
  });
}
