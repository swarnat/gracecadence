import { Prisma } from "@prisma/client";

/**
 * How the audit log records writes to one model.
 *
 * - `audited: false` keeps the model out of the audit log.
 * - `select` lists the only fields a snapshot contains. Use it to keep large
 *   or binary columns out of the log.
 * - `redact` replaces a field with a marker. The log still shows whether the
 *   field was set.
 * - `visible` names fields that look sensitive but are deliberately logged in
 *   plain text.
 *
 * database-audit-policy.test.ts checks that every Json or Bytes field and
 * every field with a credential-like name is covered by one of these lists.
 */
export type ModelAuditPolicy = {
  audited?: false;
  select?: Readonly<Record<string, true>>;
  redact?: readonly string[];
  visible?: readonly string[];
};

/** The digest of a secret link or sign-in. */
const accountDigest = { redact: ["digest"] } as const;

export const auditPolicy = {
  PluginState: { redact: ["data"] },
  Settings: {},
  Campus: {},
  PersonStatus: {},
  Person: {},
  Relationship: {},
  SavedView: { visible: ["filters"] },
  UserAccount: {
    redact: ["passwordHash", "totpSecret", "totpPending", "totpStep"],
  },
  Session: accountDigest,
  AccountToken: accountDigest,
  CalendarFeedToken: accountDigest,
  RecoveryCode: accountDigest,
  RateBucket: { audited: false },
  GroupType: {},
  GroupRole: {},
  Group: {},
  GroupStateChange: {},
  GroupPublication: {},
  GroupContact: {},
  Membership: {},
  EventGroup: {},
  Venue: {},
  Appointment: {},
  AppointmentSeries: { visible: ["rule"] },
  EventTemplate: { visible: ["services"] },
  ChangeNotice: { visible: ["previous", "next"] },
  EventOutbox: { visible: ["payload"] },
  SeriesSkip: {},
  EventPublication: {},
  SeriesPublication: {},
  Meeting: {},
  MeetingSeries: { visible: ["rule"] },
  MeetingSeriesResource: {},
  Event: {},
  Bundle: { visible: ["entries"] },
  BundleRevision: { visible: ["entries"] },
  Grant: {},
  FactKind: {},
  EventType: {
    redact: ["eventFields", "entryFields", "agendaTemplate", "agendaBlocks"],
  },
  EventCustomData: { redact: ["values"] },
  EventCustomEntry: { redact: ["title", "values"] },
  ServiceCategory: {},
  Service: {},
  Position: {},
  AssignmentAttempt: accountDigest,
  Absence: { redact: ["reason"] },
  ServicePreference: {},
  SwapRequest: {},
  SwapOffer: accountDigest,
  OutboundMail: { redact: ["encrypted"] },
  MailTemplate: {},
  SentMessage: { redact: ["subject", "text"] },
  // The message itself is the log of its recipients.
  SentMessageRecipient: { audited: false },
  LetterFile: { select: { id: true, messageId: true, createdAt: true } },
  DocumentSeries: {},
  Document: {},
  DocumentFile: {
    select: {
      id: true,
      documentId: true,
      kind: true,
      mediaType: true,
      size: true,
      checksum: true,
    },
  },
  Announcement: {
    select: {
      id: true,
      fileName: true,
      deleteOn: true,
      mediaType: true,
      size: true,
      createdAt: true,
    },
  },
  AuditLog: { audited: false },
  Song: {
    select: {
      id: true,
      fileName: true,
      title: true,
      author: true,
      melody: true,
      youtubeUrl: true,
      spotifyUrl: true,
      songSelectUrl: true,
    },
  },
  SongArrangement: {
    select: {
      id: true,
      songId: true,
      name: true,
      defaultKey: true,
      songBeamerVariant: true,
      verseOrder: true,
      scoreSize: true,
      scoreChecksum: true,
      archivedAt: true,
    },
    visible: ["verseOrder"],
  },
  SongTag: {},
  SongTagAssignment: {},
  EventAgenda: { redact: ["items"] },
  Offer: {},
  OfferRole: {},
  OfferField: { visible: ["defaultValue"] },
  RegistrationBundle: {},
  Registration: { redact: ["values"] },
  GuestRegistration: { redact: ["digest", "details"] },
  RegistrationOutbox: { visible: ["payload"] },
  Post: { redact: ["title", "text"] },
  PostRole: {},
  PostImage: {},
  FollowUp: {},
  ContactForm: {},
  ContactOccasion: {},
  ContactRoute: {},
  // Who is responsible must not outlive the deletion of the person.
  Routine: { redact: ["responsibleId"] },
  RoutineRun: {},
  WikiArea: {},
  WikiCategory: {},
  Newsletter: {},
  NewsletterSubscription: { redact: ["token", "email"] },
  NewsletterIssue: { redact: ["text"] },
  NewsletterIssueImage: {},
  WikiPage: { redact: ["title", "text", "plain"] },
  WikiVersion: { redact: ["title", "text"] },
  WikiPageImage: {},
  // They follow from other changes that are logged themselves.
  Notification: { audited: false },
  NotificationPreference: {},
  PushSubscription: { audited: false },
  Image: { redact: ["name"] },
  ImageFolder: { redact: ["name"] },
  EmbedOrigin: {},
  Screen: accountDigest,
  // Derived from other records; the closing itself says when.
  MetricClosing: { audited: false },
  MetricValue: { audited: false },
  Resource: {},
  Booking: { redact: ["purpose"] },
} as const satisfies Record<Prisma.ModelName, ModelAuditPolicy>;

const policies: Record<Prisma.ModelName, ModelAuditPolicy> = auditPolicy;

const REDACTED = "[geschützt]";

/** JSON replacer that keeps BigInt columns serialisable. */
function jsonSafe(_key: string, value: unknown) {
  return typeof value === "bigint" ? value.toString() : value;
}

export function isAudited(model: Prisma.ModelName) {
  return policies[model].audited !== false;
}

export function auditSelect(model: Prisma.ModelName) {
  return policies[model].select;
}

/** The audit log entry for one record, with protected fields replaced. */
export function auditSnapshot(
  model: Prisma.ModelName,
  record?: Record<string, unknown>,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (!record) return Prisma.DbNull;
  const redacted = new Set(policies[model].redact);
  const parsed: unknown = JSON.parse(
    JSON.stringify(record, (key, value: unknown) => {
      if (redacted.has(key)) return value == null ? null : REDACTED;
      return jsonSafe(key, value);
    }),
  );
  // JSON.parse of a serialised object yields a JSON value.
  return parsed as Prisma.InputJsonValue;
}

/** Whether two snapshots of the same record hold the same values. */
export function sameRecord(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
) {
  return JSON.stringify(previous, jsonSafe) === JSON.stringify(next, jsonSafe);
}
