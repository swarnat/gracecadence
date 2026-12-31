import { Prisma } from "@prisma/client";

const eventData = "event-data";
const servicePlanning = "service-planning";

export const modelWriteOwners = {
  PluginState: "plugins",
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
  EventType: eventData,
  EventCustomData: eventData,
  EventCustomEntry: eventData,
  ServiceCategory: servicePlanning,
  Service: servicePlanning,
  Position: servicePlanning,
  AssignmentAttempt: servicePlanning,
  Absence: servicePlanning,
  ServicePreference: servicePlanning,
  SwapRequest: servicePlanning,
  SwapOffer: servicePlanning,
  OutboundMail: "mail",
  MailTemplate: "messaging",
  DocumentSeries: "documents",
  Document: "documents",
  DocumentFile: "documents",
  Announcement: "announcements",
  AuditLog: "audit",
  Song: "songs",
  SongArrangement: "songs",
  SongTag: "songs",
  SongTagAssignment: "songs",
  EventAgenda: "agenda",
  Offer: "registrations",
  OfferRole: "registrations",
  OfferField: "registrations",
  RegistrationBundle: "registrations",
  Registration: "registrations",
  GuestRegistration: "registrations",
  RegistrationOutbox: "registrations",
  Meeting: "meetings",
  MeetingSeries: "meetings",
  MeetingSeriesResource: "meetings",
  Post: "posts",
  PostRole: "posts",
  PostImage: "posts",
  WikiArea: "wiki",
  WikiCategory: "wiki",
  WikiPage: "wiki",
  WikiVersion: "wiki",
  WikiPageImage: "wiki",
  Notification: "notifications",
  NotificationPreference: "notifications",
  PushSubscription: "notifications",
  Image: "images",
  ImageFolder: "images",
  Resource: "resources",
  Booking: "resources",
} as const satisfies Record<Prisma.ModelName, string>;

/**
 * Personal data that can be deleted for good. The audit log then loses the
 * contents of all entries about the record, see database-audit.ts.
 */
const erasableModels: ReadonlySet<Prisma.ModelName> = new Set([
  "Person",
  "Relationship",
  "SavedView",
  "UserAccount",
  "Session",
  "AccountToken",
  "CalendarFeedToken",
  "RecoveryCode",
  "Membership",
  "AssignmentAttempt",
  "Absence",
  "ServicePreference",
  "SwapRequest",
  "SwapOffer",
  "RegistrationBundle",
  "Registration",
  "GuestRegistration",
  "RegistrationOutbox",
  "Post",
  "PostRole",
  "PostImage",
  "WikiArea",
  "WikiCategory",
  "WikiPage",
  "WikiVersion",
  "WikiPageImage",
  "Image",
  "ImageFolder",
  "Notification",
  "NotificationPreference",
  "PushSubscription",
]);
/**
 * Models whose records are deleted while the audit log keeps them.
 * Announcements carry the day of their deletion. Models in neither list are
 * archived instead.
 */
const deletableModels: ReadonlySet<Prisma.ModelName> = new Set([
  "Announcement",
]);

export const isErasable = (model: Prisma.ModelName) =>
  erasableModels.has(model);

export function assertModelDelete(model: Prisma.ModelName, operation: string) {
  if (isErasable(model)) return;
  if (!deletableModels.has(model))
    throw new Error("Use archival for database records");
  // One record at a time, so that the audit log names each of them.
  if (operation !== "delete") throw new Error("Use audited write operations");
}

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

/** Prisma delegate name of a model, e.g. `documentFile` for `DocumentFile`. */
export function delegateName(model: string) {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

export const modelDelegates = new Set(
  Object.keys(modelWriteOwners).map(delegateName),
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
    "Meeting",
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
  [eventData]: [
    "Event",
    "EventGroup",
    "Appointment",
    "Group",
    "GroupType",
    "Campus",
  ],
  groups: [
    "Campus",
    "Grant",
    "Service",
    "Person",
    "Offer",
    "Post",
    "Image",
    "WikiArea",
  ],
  mail: ["Person"],
  meetings: [
    "Group",
    "GroupType",
    "Membership",
    "Event",
    "EventGroup",
    "Appointment",
    "Resource",
    "Booking",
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
  images: ["Group", "GroupType"],
  notifications: ["Person", "UserAccount"],
  posts: ["Group", "GroupType", "GroupRole", "Image", "Membership", "Person"],
  wiki: ["Group", "GroupType", "Image", "Membership", "Person"],
  registrations: [
    "Group",
    "GroupType",
    "GroupRole",
    "Membership",
    "Person",
    "PersonStatus",
    "Relationship",
    "Settings",
  ],
  resources: [
    "Campus",
    "Group",
    "GroupType",
    "Venue",
    "Event",
    "EventGroup",
    "Appointment",
    "Person",
    "Meeting",
    // Members see what their own group meets for in the occupancy plan.
    "Membership",
  ],
  [servicePlanning]: [
    "Group",
    "GroupType",
    "Membership",
    "Person",
    "Event",
    "EventGroup",
    "Appointment",
    "Venue",
    "Settings",
    "WikiPage",
    "WikiArea",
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

type AccessOwner = DatabaseWriteOwner | "audit" | undefined;

function mayRead(owner: AccessOwner, model: Prisma.ModelName) {
  if (owner === modelWriteOwners[model]) return true;
  if (owner === "seed") return seedModels.has(model);
  return !!owner && !!crossModuleReads[owner]?.includes(model);
}

export function assertModelRead(
  owner: AccessOwner,
  model: Prisma.ModelName,
  args: unknown,
) {
  if (!mayRead(owner, model))
    throw new Error(
      `Database read of ${model} requires the ${modelWriteOwners[model]} owner or an explicit read grant`,
    );
  inspectRelations(owner, model, args);
}

function assertCountedRelations(owner: AccessOwner, model: Prisma.ModelName) {
  for (const relation of relations.get(model)?.values() ?? []) {
    if (relation.many) assertModelRead(owner, relation.model, undefined);
  }
}

/** Checks every relation that a query selects, filters or counts. */
function inspectRelations(
  owner: AccessOwner,
  current: Prisma.ModelName,
  value: unknown,
  projection = false,
) {
  if (Array.isArray(value)) {
    for (const clause of value)
      inspectRelations(owner, current, clause, projection);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [field, selection] of Object.entries(value)) {
    const related = relations.get(current)?.get(field);
    if (related && selection !== false && selection !== undefined)
      assertModelRead(owner, related.model, selection);
    else if (field === "_count" && projection && selection === true)
      assertCountedRelations(owner, current);
    else if (queryContainers.has(field))
      inspectRelations(
        owner,
        current,
        selection,
        field === "select" || field === "include",
      );
  }
}

export function assertModelWrite(
  owner: AccessOwner,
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
