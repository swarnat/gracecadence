import type { PublicAreaKey } from "@gemeinde/contracts/public-pages";
import type {
  MetricSourceKey,
  UsageListKey,
} from "@gemeinde/contracts/reports";

/** Ports that one module offers another; the provider lives with its module. */
export const AGENDA_CHANGE_TASKS = Symbol("agenda change tasks");
export const ASSIGNMENT_CHANGE_PREVIEW = Symbol("assignment change preview");
export const EVENT_RESOURCE_BOOKINGS = Symbol("event resource bookings");
export const MEETING_RESOURCE_BOOKINGS = Symbol("meeting resource bookings");
export const PEOPLE_QUERIES = Symbol("people queries");

/** The areas of the wiki that the actor may read, by id. */
export const READABLE_WIKI_AREAS = Symbol("readable wiki areas");

/** Counts the numbers of the reports from the records of each module. */
export const METRIC_SOURCES = {
  services: Symbol("service metrics"),
  registrations: Symbol("registration metrics"),
  membershipChanges: Symbol("membership change metrics"),
  members: Symbol("member metrics"),
  people: Symbol("people metrics"),
} as const satisfies Record<MetricSourceKey, symbol>;

/** Numbers that people enter for events and offers. */
export const FACT_SOURCES = {
  events: Symbol("event facts"),
  offers: Symbol("offer attendance"),
} as const;

/** What was used how often or how long; null while an area is off. */
export const USAGE_SOURCES = {
  songs: Symbol("song use"),
  resources: Symbol("resource use"),
} as const satisfies Record<UsageListKey, symbol>;

/** Tells for each public page whether it has something to show. */
export const PUBLIC_AREAS = {
  events: Symbol("public events available"),
  offers: Symbol("public offers available"),
  newsletters: Symbol("public newsletters available"),
  contact: Symbol("contact form available"),
} as const satisfies Record<PublicAreaKey, symbol>;

/** What the screens in the foyer show. */
export const PUBLISHED_EVENTS = Symbol("published events");
export const ANNOUNCEMENT_SLIDES = Symbol("announcement slides");

/** Areas whose texts show images from the image folders. */
export const IMAGE_USAGE = {
  posts: Symbol("images in posts"),
  wiki: Symbol("images in the wiki"),
  newsletters: Symbol("images in newsletters"),
  groups: Symbol("title images of groups"),
};

/** What the public sees of groups, for the modules that refer to them. */
export const GROUP_PROFILES = Symbol("public group profiles");
export const GROUP_CONTACT = Symbol("public group contact");

/** Tells people about records of other modules. */
export const NOTIFIER = Symbol("notifier");

/** What people may see of the records they are told about, by category. */
export const NOTIFICATION_SOURCES = {
  POST: Symbol("post notifications"),
  SERVICE: Symbol("service notifications"),
  TASK: Symbol("follow-up notifications"),
};

/** What each module that stores something about people knows about them. */
export const PERSON_DISCLOSURE = {
  accounts: Symbol("account disclosure"),
  agenda: Symbol("agenda disclosure"),
  groups: Symbol("membership disclosure"),
  notifications: Symbol("notification disclosure"),
  posts: Symbol("post disclosure"),
  registrations: Symbol("registration disclosure"),
  resources: Symbol("booking disclosure"),
  servicePlanning: Symbol("service disclosure"),
  wiki: Symbol("wiki disclosure"),
  followUps: Symbol("follow-up disclosure"),
  routines: Symbol("routine disclosure"),
  messages: Symbol("message disclosure"),
  newsletters: Symbol("newsletter disclosure"),
};

/** One provider per module that stores something about people. */
export const PERSON_ERASURE = {
  accounts: Symbol("account erasure"),
  agenda: Symbol("agenda erasure"),
  groups: Symbol("membership erasure"),
  notifications: Symbol("notification erasure"),
  posts: Symbol("post erasure"),
  registrations: Symbol("registration erasure"),
  resources: Symbol("booking erasure"),
  servicePlanning: Symbol("service erasure"),
  wiki: Symbol("wiki erasure"),
  followUps: Symbol("follow-up erasure"),
  routines: Symbol("routine erasure"),
  messages: Symbol("message erasure"),
  newsletters: Symbol("newsletter erasure"),
};
