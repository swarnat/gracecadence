/**
 * Named types for the HTTP DTOs the web app uses. Import these instead of
 * writing z.infer<typeof dto.…> in components (W-15).
 */
import type {
  image,
  imageFolder,
  imageGroupOption,
  imagePage,
} from "@gemeinde/contracts/images";
import type { embedOrigin } from "@gemeinde/contracts/embedding";
import type {
  screen,
  screenInput,
  screenIssued,
  screenView,
} from "@gemeinde/contracts/screens";
import type {
  bundle,
  bundleInput,
  explanation,
  grant,
  grantInput,
} from "@gemeinde/contracts/access";
import type {
  actor,
  calendarFeedIssued,
  calendarFeedView,
  credentials,
} from "@gemeinde/contracts/accounts";
import type {
  audit,
  directory,
  named,
  settings,
  openTasks,
} from "@gemeinde/contracts/administration";
import type {
  agendaItem,
  agendaResult,
  personalAgendaTask,
} from "@gemeinde/contracts/agenda";
import type {
  calendarMeeting,
  meeting,
  meetingCheckInput,
  meetingConflicts,
  meetingGroup,
  meetingInput,
  meetingPage,
  meetingScope,
  meetingsFilter,
} from "@gemeinde/contracts/meetings";
import type {
  post,
  postAction,
  postGroup,
  postPage,
  postState,
} from "@gemeinde/contracts/posts";
import type {
  newsletter,
  newsletterIssue,
  newsletterIssueList,
  newsletterList,
  newsletterSubscription,
  ownNewsletter,
  publicNewsletters,
} from "@gemeinde/contracts/newsletters";
import type {
  routine,
  routineInput,
  routineOptions,
  routinePreview,
  routineRun,
} from "@gemeinde/contracts/routines";
import type {
  contactForm,
  contactSettings,
  followUp,
  followUpInput,
  followUpList,
  followUpsFilter,
  publicContactForm,
  staffContactInput,
} from "@gemeinde/contracts/followups";
import type {
  wikiArea,
  wikiOption,
  wikiPage,
  wikiPageList,
  wikiVersionDetail,
  wikiVersionList,
} from "@gemeinde/contracts/wiki";
import type {
  notificationPage,
  notificationSetting,
  PushDevices,
} from "@gemeinde/contracts/notifications";
import type { disclosure } from "@gemeinde/contracts/disclosure";
import type { announcementItem } from "@gemeinde/contracts/announcements";
import type {
  guestRegistration,
  staffGuestInput,
} from "@gemeinde/contracts/guest-registrations";
import type {
  offerField,
  offerFields,
  offerGroup,
  offerInput,
  offerRegistration,
  offerRegistrations,
  offerType,
  openOffer,
  ownRegistrations,
  publicOffer,
  publicOfferDetails,
  registration,
  registrationForm,
  registrationInput,
} from "@gemeinde/contracts/registrations";
import type {
  report,
  reportMetric,
  usageList,
  usageReport,
} from "@gemeinde/contracts/reports";
import type {
  documentItem,
  documentSeries,
} from "@gemeinde/contracts/documents";
import type {
  customValue,
  customValues,
  eventData,
  eventDataOverview,
  eventEntry,
  eventField,
  eventType,
  factKind,
  missingFacts,
  formField,
} from "@gemeinde/contracts/event-data";
import type {
  eventChangePreview,
  eventGroup,
  eventGroupInput,
  eventItem,
  eventTemplateInput,
  eventTemplateOptions,
  eventTemplateView,
  recurrenceInput,
  schedule,
  scheduleInput,
  seriesScope,
  standalone,
  venue,
  venueInput,
} from "@gemeinde/contracts/events";
import type {
  group,
  groupInput,
  groupType,
  groupTypeInput,
  member,
  memberInput,
} from "@gemeinde/contracts/groups";
import type {
  mailTemplate,
  mailTemplateInput,
  recipient,
} from "@gemeinde/contracts/messaging";
import type {
  importPreview,
  invitation,
  peopleQuery,
  person,
  personDetail,
  personLabel,
  relationshipInput,
  savedView,
} from "@gemeinde/contracts/people";
import type {
  BookingNote,
  bookingView,
  resourceInput,
  resourceKind,
  resourceOptions,
  resourceView,
} from "@gemeinde/contracts/resources";
import type {
  absenceInput,
  absenceView,
  preferenceView,
  serviceInput,
  swapView,
} from "@gemeinde/contracts/service-planning";
import type {
  assignmentCandidate,
  eventDetail,
  eventPage,
  personActivity,
  personalService,
  position,
  service,
} from "@gemeinde/contracts/service-planning-views";
import type {
  arrangementInput,
  arrangementView,
  songDetail,
  songDetailsInput,
  songListItem,
  songSummary,
  songTag,
} from "@gemeinde/contracts/songs";
import type { z } from "zod";

export type {
  EventPublication,
  PublicationText,
  PublicCampus,
  PublicEvent,
} from "@gemeinde/contracts/event-publication";
export type {
  GroupPublication,
  PublicGroup,
  PublicProfile,
} from "@gemeinde/contracts/group-publication";
export type { EventRemoval } from "@gemeinde/contracts/events";
export type { PublicFrame } from "@gemeinde/contracts/public-pages";

export type AbsenceInput = z.infer<typeof absenceInput>;
export type AbsenceView = z.infer<typeof absenceView>;
export type AccessExplanation = z.infer<typeof explanation>;
export type Actor = z.infer<typeof actor>;
export type AgendaItem = z.infer<typeof agendaItem>;
export type AgendaResult = z.infer<typeof agendaResult>;
export type AnnouncementItem = z.infer<typeof announcementItem>;
export type Appointment = z.infer<typeof standalone>;
export type ArrangementInput = z.infer<typeof arrangementInput>;
export type ArrangementView = z.infer<typeof arrangementView>;
export type AssignmentCandidate = z.infer<typeof assignmentCandidate>;
export type AuditEntry = z.infer<typeof audit>;
export type BookingView = z.infer<typeof bookingView>;
/** A new booking with Berlin wall-clock times. */
export type BookingDraft = {
  id: string;
  start: string;
  end: string;
  note: BookingNote;
};
export type { BookingNote };
export type Bundle = z.infer<typeof bundle>;
export type BundleInput = z.infer<typeof bundleInput>;
export type CalendarFeedIssued = z.infer<typeof calendarFeedIssued>;
export type CalendarFeedView = z.infer<typeof calendarFeedView>;
export type Credentials = z.infer<typeof credentials>;
export type Directory = z.infer<typeof directory>;
export type DocumentItem = z.infer<typeof documentItem>;
export type DocumentSeries = z.infer<typeof documentSeries>;
export type EventChangePreview = z.infer<typeof eventChangePreview>;
export type EventData = z.infer<typeof eventData>;
export type EventDataOverview = z.infer<typeof eventDataOverview>;
export type EventDetail = z.infer<typeof eventDetail>;
export type EventPageData = z.infer<typeof eventPage>;
export type EventEntry = z.infer<typeof eventEntry>;
export type EventField = z.infer<typeof eventField>;
export type EventGroup = z.infer<typeof eventGroup>;
export type EventGroupInput = z.infer<typeof eventGroupInput>;
export type EventItem = z.infer<typeof eventItem>;
export type EventTemplateInput = z.infer<typeof eventTemplateInput>;
export type EventTemplateOptions = z.infer<typeof eventTemplateOptions>;
export type EventTemplateView = z.infer<typeof eventTemplateView>;
export type FactKind = z.infer<typeof factKind>;
export type MissingFacts = z.infer<typeof missingFacts>;
export type EventType = z.infer<typeof eventType>;
export type FieldValue = z.infer<typeof customValue>;
export type FieldValues = z.infer<typeof customValues>;
export type Grant = z.infer<typeof grant>;
export type GrantInput = z.infer<typeof grantInput>;
export type Group = z.infer<typeof group>;
export type GroupInput = z.infer<typeof groupInput>;
export type GroupType = z.infer<typeof groupType>;
export type GroupTypeInput = z.infer<typeof groupTypeInput>;
export type ImportPreview = z.infer<typeof importPreview>;
export type Invitation = z.infer<typeof invitation>;
export type MailTemplate = z.infer<typeof mailTemplate>;
export type MailTemplateInput = z.infer<typeof mailTemplateInput>;
export type Member = z.infer<typeof member>;
export type MemberInput = z.infer<typeof memberInput>;
export type NamedRecord = z.infer<typeof named>;
export type NotificationPage = z.infer<typeof notificationPage>;
export type Notification = NotificationPage["notifications"][number];
export type { PushDevices };
export type NotificationSetting = z.infer<typeof notificationSetting>;
export type FormField = z.infer<typeof formField>;
export type OfferField = z.infer<typeof offerField>;
export type OfferFields = z.infer<typeof offerFields>;
export type OfferGroup = z.infer<typeof offerGroup>;
export type OfferType = z.infer<typeof offerType>;
export type OfferInput = z.infer<typeof offerInput>;
export type PublicOfferDetails = z.infer<typeof publicOfferDetails>;
export type StaffGuestInput = z.infer<typeof staffGuestInput>;
export type GuestRegistration = z.infer<typeof guestRegistration>;
export type PublicOffer = z.infer<typeof publicOffer>;
export type OpenOffer = z.infer<typeof openOffer>;
export type OfferRegistration = z.infer<typeof offerRegistration>;
export type OfferRegistrations = z.infer<typeof offerRegistrations>;
export type OwnRegistrations = z.infer<typeof ownRegistrations>;
export type RegistrationForm = z.infer<typeof registrationForm>;
export type RegistrationInput = z.infer<typeof registrationInput>;
export type Registration = z.infer<typeof registration>;
export type PeopleQuery = z.infer<typeof peopleQuery>;
export type Person = z.infer<typeof person>;
export type PersonActivity = z.infer<typeof personActivity>;
export type PersonalAgendaTask = z.infer<typeof personalAgendaTask>;
export type PersonalService = z.infer<typeof personalService>;
export type PersonDetail = z.infer<typeof personDetail>;
export type PersonLabel = z.infer<typeof personLabel>;
export type Position = z.infer<typeof position>;
export type PreferenceView = z.infer<typeof preferenceView>;
export type Recipient = z.infer<typeof recipient>;
export type {
  MessageChannel,
  MessagePreview,
  SentMessage,
  SentMessageDetails,
} from "@gemeinde/contracts/messaging";
export type RecurrenceInput = z.infer<typeof recurrenceInput>;
export type RelationshipInput = z.infer<typeof relationshipInput>;
export type ResourceInput = z.infer<typeof resourceInput>;
export type ResourceKind = z.infer<typeof resourceKind>;
export type ResourceOptions = z.infer<typeof resourceOptions>;
export type ResourceView = z.infer<typeof resourceView>;
export type SavedView = z.infer<typeof savedView>;
export type Schedule = z.infer<typeof schedule>;
export type ScheduleInput = z.infer<typeof scheduleInput>;
export type SeriesScope = z.infer<typeof seriesScope>;
export type Service = z.infer<typeof service>;
export type ServiceInput = z.infer<typeof serviceInput>;
export type Settings = z.infer<typeof settings>;
export type SongDetail = z.infer<typeof songDetail>;
export type SongDetailsInput = z.infer<typeof songDetailsInput>;
export type SongListItem = z.infer<typeof songListItem>;
export type SongSummary = z.infer<typeof songSummary>;
export type SongTag = z.infer<typeof songTag>;
export type SwapView = z.infer<typeof swapView>;
export type Venue = z.infer<typeof venue>;
export type VenueInput = z.infer<typeof venueInput>;
export type OpenTasks = z.infer<typeof openTasks>;
export type EnabledModules =
  import("./api.generated").operations["ExtensionsController_modules"]["responses"][200]["content"]["application/json"];
export type MeetingGroup = z.infer<typeof meetingGroup>;
export type CalendarMeeting = z.infer<typeof calendarMeeting>;
export type Meeting = z.infer<typeof meeting>;
export type MeetingCheckInput = z.input<typeof meetingCheckInput>;
export type MeetingConflicts = z.infer<typeof meetingConflicts>;
export type MeetingInput = z.infer<typeof meetingInput>;
export type MeetingPage = z.infer<typeof meetingPage>;
export type MeetingScope = z.infer<typeof meetingScope>;
export type MeetingPeriod = z.infer<typeof meetingsFilter>["period"];
export type Image = z.infer<typeof image>;
export type ImageGroupOption = z.infer<typeof imageGroupOption>;
export type ImageFolder = z.infer<typeof imageFolder>;
export type ImagePage = z.infer<typeof imagePage>;
export type Post = z.infer<typeof post>;
export type PostAction = z.infer<typeof postAction>;
export type PostGroup = z.infer<typeof postGroup>;
export type PostPage = z.infer<typeof postPage>;
export type Routine = z.infer<typeof routine>;
export type RoutineInput = z.infer<typeof routineInput>;
export type RoutineOptions = z.infer<typeof routineOptions>;
export type RoutinePreview = z.infer<typeof routinePreview>;
export type RoutineRun = z.infer<typeof routineRun>;
export type ContactForm = z.infer<typeof contactForm>;
export type ContactSettings = z.infer<typeof contactSettings>;
export type FollowUp = z.infer<typeof followUp>;
export type FollowUpInput = z.infer<typeof followUpInput>;
export type FollowUpList = z.infer<typeof followUpList>;
export type FollowUpsFilter = z.infer<typeof followUpsFilter>;
export type PublicContactForm = z.infer<typeof publicContactForm>;
export type StaffContactInput = z.infer<typeof staffContactInput>;
export type WikiArea = z.infer<typeof wikiArea>;
export type WikiOption = z.infer<typeof wikiOption>;
export type WikiPage = z.infer<typeof wikiPage>;
export type WikiPageList = z.infer<typeof wikiPageList>;
export type WikiVersion = z.infer<typeof wikiVersionDetail>;
export type WikiVersionList = z.infer<typeof wikiVersionList>;
export type PostState = z.infer<typeof postState>;
export type Disclosure = z.infer<typeof disclosure>;
export type Newsletter = z.infer<typeof newsletter>;
export type NewsletterIssue = z.infer<typeof newsletterIssue>;
export type NewsletterIssueList = z.infer<typeof newsletterIssueList>;
export type NewsletterList = z.infer<typeof newsletterList>;
export type NewsletterSubscription = z.infer<typeof newsletterSubscription>;
export type Report = z.infer<typeof report>;
export type UsageList = z.infer<typeof usageList>;
export type UsageReport = z.infer<typeof usageReport>;
export type ReportMetric = z.infer<typeof reportMetric>;
export type OwnNewsletter = z.infer<typeof ownNewsletter>;
export type PublicNewsletters = z.infer<typeof publicNewsletters>;
export type EmbedOrigin = z.infer<typeof embedOrigin>;
export type Screen = z.infer<typeof screen>;
export type ScreenInput = z.infer<typeof screenInput>;
export type ScreenIssued = z.infer<typeof screenIssued>;
export type ScreenView = z.infer<typeof screenView>;
