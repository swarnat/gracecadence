import { z } from "zod";
import { customValue } from "./event-data.js";
import { memberState } from "./groups.js";
import { messageChannel } from "./messaging.js";
import { notificationCategory, notificationMail } from "./notifications.js";
import { personField, relationKind } from "./people.js";
import { postState } from "./posts.js";
import { registrationState } from "./registrations.js";
import { bookingState } from "./resources.js";
import { archiveDate, date, id, instant } from "./scalars.js";
import { preferenceName, swapStatus } from "./service-planning.js";
import { positionState } from "./service-planning-views.js";

const text = z.string();
const optionalText = text.nullable();
/** The service at an event that an entry is about. */
const service = { event: text, startsAt: instant, service: text };

/**
 * Everything the application stores about a person, one list of flat records
 * per kind. Every module fills the lists of its own records. Data about other
 * people stays out, except for names that belong to the record.
 */
export const personData = z.object({
  /** The person and the duplicates merged into them. */
  profiles: z
    .object({
      firstName: text,
      lastName: text,
      birthDate: date.nullable(),
      email: optionalText,
      phone: optionalText,
      address: optionalText,
      campus: optionalText,
      status: optionalText,
      leaderNote: optionalText,
      officeNote: optionalText,
      archivedAt: archiveDate,
    })
    .array(),
  relationships: z
    .object({ person: text, kind: relationKind, archivedAt: archiveDate })
    .array(),
  accounts: z
    .object({
      email: text,
      secondFactor: z.boolean(),
      recoveryCodes: z.number().int(),
      archivedAt: archiveDate,
    })
    .array(),
  sessions: z
    .object({ lastUsedAt: instant, expiresAt: instant, revokedAt: archiveDate })
    .array(),
  accountLinks: z
    .object({
      kind: z.enum(["INVITATION", "RESET"]),
      email: text,
      createdAt: instant,
      expiresAt: instant,
      usedAt: archiveDate,
      revokedAt: archiveDate,
    })
    .array(),
  calendarFeeds: z
    .object({
      eventGroup: optionalText,
      createdAt: instant,
      revokedAt: archiveDate,
    })
    .array(),
  savedViews: z
    .object({ name: text, search: optionalText, archivedAt: archiveDate })
    .array(),
  memberships: z
    .object({
      group: text,
      role: text,
      state: memberState,
      validFrom: date,
      validTo: date.nullable(),
      archivedAt: archiveDate,
    })
    .array(),
  services: z
    .object({
      ...service,
      state: positionState,
      requestedAt: instant,
      answeredAt: archiveDate,
      remindedAt: archiveDate,
    })
    .array(),
  swaps: z
    .object({
      ...service,
      part: z.enum(["OFFERED", "REPLACEMENT", "PROPOSED", "ASKED"]),
      swapStatus,
      answer: z.enum(["ACCEPTED", "DECLINED"]).nullable(),
      createdAt: instant,
    })
    .array(),
  agendaTasks: z
    .object({ event: text, startsAt: instant, item: text, task: text })
    .array(),
  absences: z
    .object({
      from: date,
      through: date,
      reason: optionalText,
      archivedAt: archiveDate,
    })
    .array(),
  preferences: z
    .object({
      service: text,
      preference: preferenceName.nullable(),
      monthlyLimit: z.number().int().nullable(),
    })
    .array(),
  registrations: z
    .object({
      offer: text,
      role: text,
      registrationState,
      submittedAt: instant,
      submittedBy: text,
      answers: z.object({ label: text, value: customValue }).array(),
    })
    .array(),
  /** Registrations the person sent for themselves and for others. */
  submissions: z
    .object({ offer: text, submittedAt: instant, people: text.array() })
    .array(),
  bookings: z
    .object({
      resource: text,
      startsAt: instant,
      endsAt: instant,
      bookingState,
      parts: z.enum(["REQUESTED", "CONTACT", "DECIDED"]).array(),
      purpose: optionalText,
      reason: optionalText,
    })
    .array(),
  posts: z
    .object({
      group: text,
      title: text,
      text,
      postState,
      createdAt: instant,
      publishedAt: archiveDate,
    })
    .array(),
  /** Versions of wiki pages that the person saved. */
  wikiVersions: z
    .object({ area: text, title: text, text, createdAt: instant })
    .array(),
  /** Tasks about the person, and those that they are to take care of. */
  followUps: z
    .object({
      taskPart: z.enum(["ABOUT", "RESPONSIBLE"]),
      title: text,
      createdAt: instant,
      dueOn: date,
      completedAt: archiveDate,
      note: optionalText,
      result: optionalText,
      /** What they agreed to when they asked for contact. */
      consent: optionalText,
    })
    .array(),
  /** Routines that ran for the person, and those that give them tasks. */
  routines: z
    .object({
      taskPart: z.enum(["ABOUT", "RESPONSIBLE"]),
      name: text,
      createdAt: archiveDate,
      outcome: z.enum(["WAITING", "DONE", "SKIPPED"]).nullable(),
    })
    .array(),
  /** Mails and letters that the person sent or got. */
  messages: z
    .object({
      messagePart: z.enum(["SENDER", "RECIPIENT"]),
      channel: messageChannel,
      subject: text,
      createdAt: instant,
    })
    .array(),
  /** Newsletters that the person gets. */
  newsletters: z.object({ name: text, createdAt: instant }).array(),
  /** Contact requests that go to the person. */
  /** Groups whose public contact the person is. */
  groupContacts: z.object({ group: text, nameVisible: z.boolean() }).array(),
  followUpRules: z
    .object({ campus: optionalText, occasion: optionalText })
    .array(),
  notifications: z
    .object({
      category: notificationCategory,
      createdAt: instant,
      readAt: archiveDate,
    })
    .array(),
  notificationSettings: z
    .object({
      category: notificationCategory,
      mail: notificationMail.nullable(),
      push: z.boolean(),
    })
    .array(),
  pushDevices: z.object({ createdAt: instant }).array(),
  /** Earlier values of the profile in the audit log. */
  changes: z
    .object({
      at: instant,
      field: personField,
      before: optionalText,
      after: optionalText,
    })
    .array(),
  /** What the person did is logged with every changed record. */
  activity: z
    .object({ entries: z.number().int(), first: instant, last: instant })
    .array(),
});
export type PersonData = z.infer<typeof personData>;

/** What one module knows about the people. */
export type DisclosureOf<Section extends keyof PersonData> = (
  personIds: string[],
) => Promise<Pick<PersonData, Section>>;

export const disclosure = z.object({
  createdAt: instant,
  person: z.object({ id, firstName: text, lastName: text }),
  data: personData,
});
export type Disclosure = z.infer<typeof disclosure>;

/**
 * Collects everything stored about a person and the duplicates merged into
 * them, for a request under Art. 15 or 20 GDPR. It includes the confidential
 * notes, but no passwords, keys or other credentials. The audit log records
 * who asked and when, hence a command.
 *
 * Rights: `person.disclose`, reading the person and `access.manage` for
 * members of user groups. Errors: `not_found`, `conflict` for a duplicate that
 * was merged into somebody else. One write transaction across all modules, so
 * that the data fits together.
 */
export const peopleDiscloseCommand = z.object({
  name: z.literal("people.disclose.v1"),
  personId: id,
});
export type PeopleDiscloseCommand = z.infer<typeof peopleDiscloseCommand>;
