import { Prisma } from "@prisma/client";

export const modelWriteOwners = {
  Settings: "administration",
  Campus: "administration",
  PersonStatus: "administration",
  Person: "people",
  Relationship: "people",
  SavedView: "people",
  UserAccount: "accounts",
  Session: "accounts",
  AccountToken: "accounts",
  CalendarFeedToken: "accounts",
  RecoveryCode: "accounts",
  RateBucket: "accounts",
  GroupType: "groups",
  GroupRole: "groups",
  Group: "groups",
  GroupStateChange: "groups",
  Membership: "groups",
  EventGroup: "events",
  Venue: "events",
  Appointment: "events",
  AppointmentSeries: "events",
  EventTemplate: "events",
  ChangeNotice: "events",
  EventOutbox: "events",
  SeriesSkip: "events",
  Event: "events",
  Bundle: "access",
  BundleRevision: "access",
  Grant: "access",
  EventType: "event-data",
  EventCustomData: "event-data",
  EventCustomEntry: "event-data",
  ServiceCategory: "service-planning",
  Service: "service-planning",
  Position: "service-planning",
  AssignmentAttempt: "service-planning",
  Absence: "service-planning",
  ServicePreference: "service-planning",
  SwapRequest: "service-planning",
  SwapOffer: "service-planning",
  OutboundMail: "mail",
  MailTemplate: "messaging",
  DocumentSeries: "documents",
  Document: "documents",
  DocumentFile: "documents",
  AuditLog: "audit",
  Song: "songs",
  SongArrangement: "songs",
  SongTag: "songs",
  SongTagAssignment: "songs",
  EventAgenda: "agenda",
  Resource: "resources",
  Booking: "resources",
} as const satisfies Record<Prisma.ModelName, string>;

export type DatabaseWriteOwner =
  Exclude<(typeof modelWriteOwners)[Prisma.ModelName], "audit"> | "seed";

const seedModels = new Set<Prisma.ModelName>([
  "Settings",
  "Bundle",
  "BundleRevision",
  "GroupType",
  "GroupRole",
  "Person",
  "UserAccount",
  "Group",
  "GroupStateChange",
  "Membership",
  "Grant",
]);

const relations = new Map(
  Prisma.dmmf.datamodel.models.map((model) => [
    model.name,
    new Map(
      model.fields
        .filter((field) => field.kind === "object")
        .map((field) => [
          field.name,
          { model: field.type as Prisma.ModelName, many: field.isList },
        ]),
    ),
  ]),
);

type ModelOwner = (typeof modelWriteOwners)[Prisma.ModelName];
export type DatabaseReadOwner = ModelOwner;

export const modelDelegates = new Set(
  Object.keys(modelWriteOwners).map(
    (model) => model.charAt(0).toLowerCase() + model.slice(1),
  ),
);

// Each entry describes the read models needed by the adapter. The owner's
// own models are implicit. Protected account, mail and audit models have no grants.
const crossModuleReads: Partial<
  Record<ModelOwner, readonly Prisma.ModelName[]>
> = {
  access: [
    "Person",
    "Membership",
    "Group",
    "GroupType",
    "GroupRole",
    "GroupStateChange",
    "Campus",
    "EventGroup",
  ],
  accounts: [
    "Person",
    "Membership",
    "Group",
    "GroupType",
    "EventGroup",
    "Event",
    "Appointment",
    "Venue",
    "EventAgenda",
    "Position",
    "AssignmentAttempt",
    "Service",
  ],
  administration: ["Group", "EventGroup"],
  agenda: [
    "Event",
    "EventCustomData",
    "EventType",
    "EventGroup",
    "Appointment",
    "Venue",
    "Person",
    "Membership",
    "Service",
    "ServiceCategory",
    "Group",
    "GroupType",
  ],
  events: [
    "Campus",
    "Position",
    "Service",
    "ServiceCategory",
    "AssignmentAttempt",
    "Person",
    "EventType",
    "Group",
    "Resource",
    "SwapRequest",
    "EventAgenda",
    "Booking",
  ],
  "event-data": [
    "Event",
    "EventGroup",
    "Appointment",
    "Group",
    "GroupType",
    "Campus",
  ],
  groups: ["Campus", "Grant", "Service", "Person"],
  mail: [
    "Person",
    "AssignmentAttempt",
    "Position",
    "Event",
    "EventGroup",
    "Appointment",
    "Service",
    "Venue",
  ],
  people: [
    "Group",
    "GroupType",
    "Membership",
    "GroupRole",
    "Campus",
    "PersonStatus",
    "AssignmentAttempt",
    "Position",
    "Service",
    "Event",
    "EventGroup",
    "Appointment",
  ],
  resources: [
    "Campus",
    "Group",
    "Venue",
    "Event",
    "EventGroup",
    "Appointment",
    "Person",
  ],
  "service-planning": [
    "Group",
    "GroupType",
    "Membership",
    "Person",
    "Event",
    "EventGroup",
    "Appointment",
    "Venue",
    "Settings",
  ],
};

const queryContainers = new Set([
  "where",
  "orderBy",
  "cursor",
  "select",
  "include",
  "omit",
  "_count",
  "having",
  "AND",
  "OR",
  "NOT",
  "is",
  "isNot",
  "some",
  "none",
  "every",
]);

export function assertModelRead(
  owner: DatabaseWriteOwner | "audit" | undefined,
  model: Prisma.ModelName,
  args: unknown,
) {
  const required = modelWriteOwners[model];
  if (
    owner !== required &&
    !(owner === "seed"
      ? seedModels.has(model)
      : owner && crossModuleReads[owner]?.includes(model))
  )
    throw new Error(
      `Database read of ${model} requires the ${required} owner or an explicit read grant`,
    );

  inspectRelations(model, args);

  function inspectRelations(
    current: Prisma.ModelName,
    value: unknown,
    projection = false,
  ) {
    if (Array.isArray(value)) {
      for (const clause of value) inspectRelations(current, clause, projection);
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [field, selection] of Object.entries(value)) {
      const related = relations.get(current)?.get(field);
      if (related && selection !== false && selection !== undefined)
        assertModelRead(owner, related.model, selection);
      else if (field === "_count" && projection && selection === true) {
        for (const relation of relations.get(current)?.values() ?? []) {
          if (relation.many) assertModelRead(owner, relation.model, undefined);
        }
      } else if (queryContainers.has(field))
        inspectRelations(
          current,
          selection,
          field === "select" || field === "include",
        );
    }
  }
}

export function assertModelWrite(
  owner: DatabaseWriteOwner | "audit" | undefined,
  model: Prisma.ModelName,
  args: unknown,
) {
  if (
    owner !== modelWriteOwners[model] &&
    !(owner === "seed" && seedModels.has(model))
  )
    throw new Error(
      `Database write to ${model} requires the ${modelWriteOwners[model]} owner`,
    );

  if (!args || typeof args !== "object") return;
  const mutation = args as {
    data?: unknown;
    create?: unknown;
    update?: unknown;
  };
  for (const data of [mutation.data, mutation.create, mutation.update]) {
    if (
      data &&
      typeof data === "object" &&
      Object.keys(data).some((field) => relations.get(model)?.has(field))
    )
      throw new Error(`Write relations of ${model} through their model owners`);
  }
}
