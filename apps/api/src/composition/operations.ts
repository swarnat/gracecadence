import { ACCESS_OPERATIONS, type AccessOperations } from "./access";
import { ACCOUNT_OPERATIONS, type AccountOperations } from "./accounts";
import {
  ADMINISTRATION_OPERATIONS,
  type AdministrationOperations,
} from "./administration";
import { AGENDA_OPERATIONS, type AgendaOperations } from "./agenda";
import {
  ANNOUNCEMENT_OPERATIONS,
  type AnnouncementOperations,
} from "./announcements";
import { DOCUMENT_OPERATIONS, type DocumentOperations } from "./documents";
import { EVENT_DATA_OPERATIONS, type EventDataOperations } from "./event-data";
import { EVENT_OPERATIONS, type EventOperations } from "./events";
import { GROUP_OPERATIONS, type GroupOperations } from "./groups";
import { IMAGE_OPERATIONS, type ImageOperations } from "./images";
import { MEETING_OPERATIONS, type MeetingOperations } from "./meetings";
import { MESSAGING_OPERATIONS, type MessagingOperations } from "./messaging";
import {
  NOTIFICATION_OPERATIONS,
  type NotificationOperations,
} from "./notifications";
import { PEOPLE_OPERATIONS, type PeopleOperations } from "./people";
import { POST_OPERATIONS, type PostOperations } from "./posts";
import { FOLLOW_UP_OPERATIONS, type FollowUpOperations } from "./followups";
import {
  NEWSLETTER_OPERATIONS,
  type NewsletterOperations,
} from "./newsletters";
import { ROUTINE_OPERATIONS, type RoutineOperations } from "./routines";
import { WIKI_OPERATIONS, type WikiOperations } from "./wiki";
import {
  REGISTRATION_OPERATIONS,
  type RegistrationOperations,
} from "./registrations";
import { REPORT_OPERATIONS, type ReportOperations } from "./reports";
import { RESOURCE_OPERATIONS, type ResourceOperations } from "./resources";
import { SCREEN_OPERATIONS, type ScreenOperations } from "./screens";
import {
  SERVICE_PLANNING_OPERATIONS,
  type ServicePlanningOperations,
} from "./service-planning";
import { SONG_OPERATIONS, type SongOperations } from "./songs";

/** The registry entries each module contributes. */
export type ModuleOperations = {
  access: AccessOperations;
  accounts: AccountOperations;
  administration: AdministrationOperations;
  agenda: AgendaOperations;
  announcements: AnnouncementOperations;
  documents: DocumentOperations;
  eventData: EventDataOperations;
  events: EventOperations;
  groups: GroupOperations;
  images: ImageOperations;
  meetings: MeetingOperations;
  messaging: MessagingOperations;
  notifications: NotificationOperations;
  people: PeopleOperations;
  posts: PostOperations;
  wiki: WikiOperations;
  followUps: FollowUpOperations;
  routines: RoutineOperations;
  newsletters: NewsletterOperations;
  registrations: RegistrationOperations;
  reports: ReportOperations;
  resources: ResourceOperations;
  screens: ScreenOperations;
  servicePlanning: ServicePlanningOperations;
  songs: SongOperations;
};

/** The provider tokens of the module entries, by module. */
export const moduleOperations = {
  access: ACCESS_OPERATIONS,
  accounts: ACCOUNT_OPERATIONS,
  administration: ADMINISTRATION_OPERATIONS,
  agenda: AGENDA_OPERATIONS,
  announcements: ANNOUNCEMENT_OPERATIONS,
  documents: DOCUMENT_OPERATIONS,
  eventData: EVENT_DATA_OPERATIONS,
  events: EVENT_OPERATIONS,
  groups: GROUP_OPERATIONS,
  images: IMAGE_OPERATIONS,
  meetings: MEETING_OPERATIONS,
  messaging: MESSAGING_OPERATIONS,
  notifications: NOTIFICATION_OPERATIONS,
  people: PEOPLE_OPERATIONS,
  posts: POST_OPERATIONS,
  wiki: WIKI_OPERATIONS,
  followUps: FOLLOW_UP_OPERATIONS,
  routines: ROUTINE_OPERATIONS,
  newsletters: NEWSLETTER_OPERATIONS,
  registrations: REGISTRATION_OPERATIONS,
  reports: REPORT_OPERATIONS,
  resources: RESOURCE_OPERATIONS,
  screens: SCREEN_OPERATIONS,
  servicePlanning: SERVICE_PLANNING_OPERATIONS,
  songs: SONG_OPERATIONS,
} satisfies Record<keyof ModuleOperations, symbol>;
