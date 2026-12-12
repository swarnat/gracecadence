import {
  agendaArrangementQueries,
  agendaQueries,
  exportSongBeamerQuery,
} from "@gemeinde/contracts/agenda";
import { resourceQueries } from "@gemeinde/contracts/resources";
import type { ResourceUseCases } from "@gemeinde/backend/resources";
import {
  eventQueries,
  previewEventChangeQuery,
  templateQueries,
} from "@gemeinde/contracts/events";
import type { EventCommands, EventTemplateUseCases } from "./event-command";
import {
  servicePlanningQueries,
  availabilityQueries,
  swapQueries,
  watchMyServiceAssignmentsQuery,
} from "@gemeinde/contracts/service-planning";
import { eventDataQueries } from "@gemeinde/contracts/event-data";
import { groupQueries } from "@gemeinde/contracts/groups";
import {
  getInvitationQuery,
  peopleQueries,
  previewPeopleImportQuery,
} from "@gemeinde/contracts/people";
import { documentQueries } from "@gemeinde/contracts/documents";
import { arrangementQueries, songQueries } from "@gemeinde/contracts/songs";
import { administrationQueries } from "@gemeinde/contracts/administration";
import { accessQueries } from "@gemeinde/contracts/access";
import { messagingQueries } from "@gemeinde/contracts/messaging";
import {
  getCurrentAccountQuery,
  getPasswordPolicyQuery,
  calendarFeedQueries,
} from "@gemeinde/contracts/accounts";
import type { CalendarFeedUseCases } from "./account-reads";
import { UseCaseError } from "@gemeinde/foundation";
import { concatMap, defer, finalize, takeUntil, takeWhile, timer } from "rxjs";
import type { Actor } from "./access";
import type { PersonalServiceUpdates } from "./personal-service-updates";
import { createOperationRegistry, registerOperation } from "./command-registry";
import type { AgendaQueries } from "./agenda-query";
import type { EventQueries } from "./event-query";
import type { ServicePlanningQueries } from "./service-planning-query";
import type {
  AvailabilityUseCases,
  SwapUseCases,
} from "./service-planning-command";
import type { EventDataUseCases } from "./event-data-use-cases";
import type { GroupsUseCases } from "./groups-use-cases";
import type { PeopleQueries } from "./people-query";
import type { PeopleCommands } from "./people-command";
import type { DocumentUseCases } from "./document-use-cases";
import type { ArrangementUseCases, SongUseCases } from "./song-use-cases";
import type { AdministrationUseCases } from "./administration-use-cases";
import type { AccessUseCases } from "./access-use-cases";
import type { MessagingUseCases } from "./messaging-use-cases";
import { linkAttempts, type Auth } from "./auth";

export const QUERY_REGISTRY = Symbol("query registry");
export type QueryRegistry = ReturnType<typeof createQueries>;

// Each open stream costs a socket and a session check per change.
const streamsPerAccount = 5;
const openStreams = new Map<string, number>();

async function watchAssignments(
  actor: Actor,
  auth: Auth,
  personalUpdates: PersonalServiceUpdates,
) {
  const sessionIsCurrent = () =>
    auth.isCurrentSession({ name: "accounts.check-session.v1" }, actor);
  if (!(await sessionIsCurrent()))
    throw new UseCaseError("unauthorized", "Bitte melde dich an.");
  const key = actor.accountId;
  if ((openStreams.get(key) ?? 0) >= streamsPerAccount)
    throw new UseCaseError(
      "rate_limited",
      "Zu viele geöffnete Ansichten. Schließe andere Fenster und lade neu.",
    );
  return defer(() => {
    openStreams.set(key, (openStreams.get(key) ?? 0) + 1);
    return personalUpdates.forPerson(actor.personId).pipe(
      concatMap(async (update) => ((await sessionIsCurrent()) ? update : null)),
      takeWhile((update) => update !== null),
      takeUntil(timer(300000)),
      finalize(() => {
        const count = (openStreams.get(key) ?? 1) - 1;
        if (count > 0) openStreams.set(key, count);
        else openStreams.delete(key);
      }),
    );
  });
}

export function createQueries(
  agenda: AgendaQueries,
  events: EventQueries,
  services: ServicePlanningQueries,
  eventData: EventDataUseCases,
  groups: GroupsUseCases,
  people: PeopleQueries,
  peopleCommands: PeopleCommands,
  documents: DocumentUseCases,
  songs: SongUseCases,
  administration: AdministrationUseCases,
  access: AccessUseCases,
  messaging: MessagingUseCases,
  auth: Auth,
  personalUpdates: PersonalServiceUpdates,
  resources: ResourceUseCases,
  templates: EventTemplateUseCases,
  availability: AvailabilityUseCases,
  eventCommands: EventCommands,
  swaps: SwapUseCases,
  arrangements: ArrangementUseCases,
  calendar: CalendarFeedUseCases,
) {
  return createOperationRegistry(
    {
      "resources.list.v1": registerOperation(
        resourceQueries.list,
        ["resource.read", "resource.book", "resource.manage"],
        (actor: Actor, { filter }) => resources.list(actor, filter),
      ),
      "resources.options.v1": registerOperation(
        resourceQueries.options,
        ["resource.manage"],
        (actor: Actor) => resources.options(actor),
      ),
      "events.preview-change.v1": registerOperation(
        previewEventChangeQuery,
        ["event.edit", "calendar.edit"],
        eventCommands.preview.bind(eventCommands),
      ),
      "absences.list.v1": registerOperation(
        availabilityQueries.absences,
        ["absence.edit"],
        (actor: Actor, { personId }) => availability.absences(actor, personId),
      ),
      "service-preferences.list-mine.v1": registerOperation(
        availabilityQueries.preferences,
        [],
        (actor: Actor) => availability.preferences(actor),
      ),
      "service.swap.candidates.v1": registerOperation(
        swapQueries.candidates,
        ["service.swap"],
        (actor: Actor, { positionId }) => swaps.candidates(actor, positionId),
      ),
      "service.swap.list-mine.v1": registerOperation(
        swapQueries.mine,
        ["service.swap"],
        (actor: Actor) => swaps.mine(actor),
      ),
      "service.swap.pending-approval.v1": registerOperation(
        swapQueries.pending,
        ["service.assign"],
        (actor: Actor, { eventId }) => swaps.pending(actor, eventId),
      ),
      "songs.arrangements.list.v1": registerOperation(
        arrangementQueries.list,
        ["song.read", "song.edit", "settings.manage"],
        (actor: Actor, { songId }) => arrangements.list(actor, songId),
      ),
      "songs.arrangements.download-songbeamer.v1": registerOperation(
        arrangementQueries.songBeamer,
        ["song.read", "song.edit", "settings.manage"],
        (actor: Actor, { songId, arrangementId }) =>
          arrangements.songBeamer(actor, songId, arrangementId),
      ),
      "songs.arrangements.download-score.v1": registerOperation(
        arrangementQueries.score,
        ["song.read", "song.edit", "settings.manage"],
        (actor: Actor, { songId, arrangementId }) =>
          arrangements.score(actor, songId, arrangementId),
      ),
      "agenda.list-arrangements.v1": registerOperation(
        agendaArrangementQueries.list,
        ["song.assign", "settings.manage"],
        (actor: Actor, { eventId, songId }) =>
          agenda.arrangements(actor, eventId, songId),
      ),
      "agenda.download-arrangement-songbeamer.v1": registerOperation(
        agendaArrangementQueries.songBeamer,
        [
          "agenda.read",
          "agenda.edit",
          "agenda.assign",
          "song.assign",
          "settings.manage",
        ],
        (actor: Actor, { eventId, arrangementId }) =>
          agenda.songBeamer(actor, eventId, arrangementId),
      ),
      "agenda.download-arrangement-score.v1": registerOperation(
        agendaArrangementQueries.score,
        [
          "agenda.read",
          "agenda.edit",
          "agenda.assign",
          "song.assign",
          "settings.manage",
        ],
        (actor: Actor, { eventId, arrangementId }) =>
          agenda.score(actor, eventId, arrangementId),
      ),
      "agenda.export-songbeamer.v1": registerOperation(
        exportSongBeamerQuery,
        [
          "agenda.read",
          "agenda.edit",
          "agenda.assign",
          "song.assign",
          "settings.manage",
        ],
        (actor: Actor, { eventId }) => agenda.exportSongBeamer(actor, eventId),
      ),
      "calendar.feeds.list.v1": registerOperation(
        calendarFeedQueries.list,
        [],
        (actor: Actor) => calendar.list(actor),
      ),
      "calendar.events.download.v1": registerOperation(
        calendarFeedQueries.event,
        ["calendar.read"],
        (actor: Actor, { eventId }) => calendar.event(actor, eventId),
      ),
      "event-templates.list.v1": registerOperation(
        templateQueries.list,
        ["eventGroup.manage", "calendar.edit"],
        (actor: Actor, { eventGroupId }) => templates.list(actor, eventGroupId),
      ),
      "event-templates.options.v1": registerOperation(
        templateQueries.options,
        ["eventGroup.manage"],
        (actor: Actor, { eventGroupId }) =>
          templates.options(actor, eventGroupId),
      ),
      "resources.bookings.v1": registerOperation(
        resourceQueries.bookings,
        ["resource.read", "resource.approve"],
        (actor: Actor, { filter }) => resources.bookings(actor, filter),
      ),
      "resources.check-availability.v1": registerOperation(
        resourceQueries.check,
        ["resource.book"],
        (actor: Actor, { input }) => resources.check(actor, input),
      ),
      "agenda.get.v1": registerOperation(
        agendaQueries.options[0],
        [
          "agenda.read",
          "agenda.edit",
          "agenda.assign",
          "song.assign",
          "settings.manage",
        ],
        (actor: Actor, query) => agenda.get(actor, query.eventId),
      ),
      "agenda.search-songs.v1": registerOperation(
        agendaQueries.options[1],
        ["song.assign", "settings.manage"],
        (actor: Actor, query) =>
          agenda.searchSongs(actor, query.eventId, query.filter),
      ),
      "agenda.get-linked-song.v1": registerOperation(
        agendaQueries.options[2],
        [
          "agenda.read",
          "agenda.edit",
          "agenda.assign",
          "song.assign",
          "settings.manage",
        ],
        (actor: Actor, query) =>
          agenda.getLinkedSong(actor, query.eventId, query.songId),
      ),
      "agenda.list-my-tasks.v1": registerOperation(
        agendaQueries.options[3],
        [],
        (actor: Actor) => agenda.listMyTasks(actor),
      ),
      "events.list-calendar.v1": registerOperation(
        eventQueries.options[0],
        ["calendar.read"],
        (actor: Actor, query) => events.listCalendar(actor, query.filter),
      ),
      "events.get-details.v1": registerOperation(
        eventQueries.options[1],
        ["event.read", "event.edit", "service.read", "service.assign"],
        (actor: Actor, query) => events.getDetails(actor, query.eventId),
      ),
      "appointments.list-standalone.v1": registerOperation(
        eventQueries.options[2],
        ["calendar.read"],
        (actor: Actor, query) => events.listStandalone(actor, query.filter),
      ),
      "service-plan.list.v1": registerOperation(
        eventQueries.options[3],
        ["service.read", "service.assign"],
        (actor: Actor, query) => events.listServicePlan(actor, query.filter),
      ),
      "event-groups.list-visible.v1": registerOperation(
        eventQueries.options[4],
        [],
        (actor: Actor) => events.listEventGroups(actor),
      ),
      "venues.list-selectable.v1": registerOperation(
        eventQueries.options[5],
        [],
        (actor: Actor, query) => events.listVenues(actor, query.eventGroupId),
      ),
      "service-categories.list.v1": registerOperation(
        servicePlanningQueries.options[0],
        ["service.manage"],
        (actor: Actor) => services.listCategories(actor),
      ),
      "services.list-selectable.v1": registerOperation(
        servicePlanningQueries.options[1],
        ["service.manage", "service.read", "service.assign"],
        (actor: Actor, query) => services.listServices(actor, query.eventId),
      ),
      "service-assignments.list-candidates.v1": registerOperation(
        servicePlanningQueries.options[2],
        ["service.assign"],
        (actor: Actor, query) => services.candidates(actor, query.positionId),
      ),
      "service-assignments.list-mine.v1": registerOperation(
        servicePlanningQueries.options[3],
        [],
        (actor: Actor) => services.mine(actor),
      ),
      "service-assignments.watch-mine.v1": registerOperation(
        watchMyServiceAssignmentsQuery,
        [],
        (actor: Actor) => watchAssignments(actor, auth, personalUpdates),
      ),
      "event-types.list-agenda-teams.v1": registerOperation(
        eventDataQueries.options[5],
        ["settings.manage"],
        (actor: Actor, query) => eventData.listAgendaTeams(actor, query),
      ),
      "event-types.list.v1": registerOperation(
        eventDataQueries.options[0],
        ["settings.manage"],
        (actor: Actor) => eventData.listTypes(actor),
      ),
      "event-data.list-overview.v1": registerOperation(
        eventDataQueries.options[1],
        ["event.data.read", "event.data.edit", "settings.manage"],
        (actor: Actor, query) => eventData.listOverview(actor, query.filter),
      ),
      "event-data.get.v1": registerOperation(
        eventDataQueries.options[2],
        ["event.data.read", "event.data.edit", "settings.manage"],
        (actor: Actor, query) => eventData.getData(actor, query.eventId),
      ),
      "event-entries.list.v1": registerOperation(
        eventDataQueries.options[3],
        ["event.data.read", "event.data.edit", "settings.manage"],
        (actor: Actor, query) =>
          eventData.listEntries(actor, query.eventId, query.filter),
      ),
      "event-entries.get.v1": registerOperation(
        eventDataQueries.options[4],
        ["event.data.read", "event.data.edit", "settings.manage"],
        (actor: Actor, query) =>
          eventData.getEntry(actor, query.eventId, query.entryId),
      ),
      "group-types.list.v1": registerOperation(
        groupQueries.options[0],
        ["group.type.manage"],
        (actor: Actor) => groups.listTypes(actor),
      ),
      "groups.list-visible.v1": registerOperation(
        groupQueries.options[1],
        ["group.read"],
        (actor: Actor) => groups.listGroups(actor),
      ),
      "memberships.list-at-date.v1": registerOperation(
        groupQueries.options[2],
        ["group.read"],
        (actor: Actor, query) =>
          groups.listMembers(actor, query.groupId, query.at),
      ),
      "memberships.list-history.v1": registerOperation(
        groupQueries.options[3],
        ["group.read"],
        (actor: Actor, query) => groups.listHistory(actor, query.groupId),
      ),
      "people.search.v1": registerOperation(
        peopleQueries.options[0],
        ["person.read"],
        (actor: Actor, query) => people.list(actor, query.filter),
      ),
      "people.get-details.v1": registerOperation(
        peopleQueries.options[1],
        ["person.read"],
        (actor: Actor, query) => people.detail(actor, query.personId),
      ),
      "people.get-activity.v1": registerOperation(
        peopleQueries.options[2],
        ["person.read"],
        (actor: Actor, query) => people.activity(actor, query.personId),
      ),
      "people.get-history.v1": registerOperation(
        peopleQueries.options[3],
        ["person.read"],
        (actor: Actor, query) => people.history(actor, query.personId),
      ),
      "people.export-csv.v1": registerOperation(
        peopleQueries.options[4],
        ["person.export", "person.read"],
        (actor: Actor, query) => people.exportCsv(actor, query.filter),
      ),
      "people.list-views.v1": registerOperation(
        peopleQueries.options[6],
        [],
        (actor: Actor) => peopleCommands.listViews(actor),
      ),
      "people.get-invitation.v1": registerOperation(
        getInvitationQuery,
        ["person.invite", "person.read", "access.manage"],
        (actor: Actor, query) =>
          peopleCommands.getInvitation(actor, query.personId),
      ),
      "people.preview-import.v1": registerOperation(
        previewPeopleImportQuery,
        ["person.import", "person.read"],
        (actor: Actor, query) => peopleCommands.previewImport(actor, query),
      ),
      "document-series.list.v1": registerOperation(
        documentQueries.options[0],
        ["document.manage", "settings.manage"],
        (actor: Actor) => documents.listSeries(actor),
      ),
      "documents.list-editions.v1": registerOperation(
        documentQueries.options[1],
        ["document.manage", "settings.manage"],
        (actor: Actor, query) => documents.list(actor, query.seriesId),
      ),
      "documents.preview-file.v1": registerOperation(
        documentQueries.options[2],
        ["document.manage", "settings.manage"],
        (actor: Actor, query) => documents.file(query, actor),
      ),
      "songs.search.v1": registerOperation(
        songQueries.options[0],
        ["song.read", "song.edit", "settings.manage"],
        (actor: Actor, query) => songs.search(actor, query.filter),
      ),
      "songs.get-lyrics.v1": registerOperation(
        songQueries.options[1],
        ["song.read", "song.edit", "settings.manage"],
        (actor: Actor, query) => songs.detail(actor, query.songId),
      ),
      "songs.download-original.v1": registerOperation(
        songQueries.options[2],
        ["song.read", "song.edit", "settings.manage"],
        (actor: Actor, query) => songs.download(actor, query.songId),
      ),
      "songs.tags.list.v1": registerOperation(
        songQueries.options[3],
        ["song.read", "song.edit", "settings.manage"],
        (actor: Actor) => songs.tags(actor),
      ),
      "directory.list-visible.v1": registerOperation(
        administrationQueries.options[0],
        [],
        (actor: Actor) => administration.directory(actor),
      ),
      "directory.list-for-management.v1": registerOperation(
        administrationQueries.options[1],
        ["settings.manage"],
        (actor: Actor, query) =>
          administration.listEntries(actor, query.resource),
      ),
      "audit.list-recent.v1": registerOperation(
        administrationQueries.options[2],
        ["audit.read", "person.read"],
        (actor: Actor) => administration.audit(actor),
      ),
      "role-bundles.list.v1": registerOperation(
        accessQueries.options[1],
        ["access.manage"],
        (actor: Actor) => access.listBundles(actor),
      ),
      "access-grants.list.v1": registerOperation(
        accessQueries.options[2],
        ["access.manage"],
        (actor: Actor) => access.listGrants(actor),
      ),
      "access.explain.v1": registerOperation(
        accessQueries.options[3],
        ["access.manage"],
        (actor: Actor, query) => access.explain(actor, query),
      ),
      "mail-templates.list.v1": registerOperation(
        messagingQueries.options[0],
        [],
        (actor: Actor) => messaging.templates(actor),
      ),
      "mail-delivery.get-status.v1": registerOperation(
        messagingQueries.options[2],
        ["settings.manage"],
        (actor: Actor) => messaging.deliveryStatus(actor),
      ),
      "mail-recipients.list.v1": registerOperation(
        messagingQueries.options[1],
        ["mail.send"],
        (actor: Actor, query) => messaging.recipients(actor, query.filter),
      ),
      "accounts.get-current-account.v1": registerOperation(
        getCurrentAccountQuery,
        [],
        (actor: Actor, query) => auth.getCurrentAccount(query, actor),
      ),
    },
    undefined,
    "Unbekannte Query.",
  );
}

export const PUBLIC_QUERY_REGISTRY = Symbol("public query registry");
export type PublicQueryRegistry = ReturnType<typeof createPublicQueries>;

type PublicQueryContext = { ip?: string; ifNoneMatch?: string };

export function createPublicQueries(
  auth: Auth,
  documents: DocumentUseCases,
  services: ServicePlanningQueries,
  swaps: SwapUseCases,
  calendar: CalendarFeedUseCases,
) {
  async function publicFile(
    context: PublicQueryContext,
    query: Parameters<DocumentUseCases["file"]>[0],
  ) {
    await auth.rateLimit("public-documents:" + (context.ip ?? ""), 120, 60000);
    return documents.file(query, undefined, context.ifNoneMatch);
  }
  return createOperationRegistry(
    {
      "service.swap.preview-link.v1": registerOperation(
        swapQueries.preview,
        [],
        async (context: PublicQueryContext, { token }) => {
          await auth.rateLimit(
            "service-swap-link:" + (context.ip ?? ""),
            linkAttempts.limit,
            linkAttempts.windowMs,
          );
          return swaps.previewLink(token);
        },
      ),
      "calendar.feeds.read.v1": registerOperation(
        calendarFeedQueries.read,
        [],
        async (context: PublicQueryContext, { token }) => {
          await auth.rateLimit(
            "calendar-feed:" + (context.ip ?? ""),
            120,
            60000,
          );
          return calendar.read(token);
        },
      ),
      "accounts.get-password-policy.v1": registerOperation(
        getPasswordPolicyQuery,
        [],
        (_context: { ip?: string }, query) => auth.getPasswordPolicy(query),
      ),
      "documents.get-published-file.v1": registerOperation(
        documentQueries.options[3],
        [],
        publicFile,
      ),
      "document-series.get-latest-file.v1": registerOperation(
        documentQueries.options[4],
        [],
        publicFile,
      ),
      "service-assignments.preview-link.v1": registerOperation(
        servicePlanningQueries.options[4],
        [],
        async (context: { ip?: string }, { token }) => {
          await auth.rateLimit(
            "service-link:" + (context.ip ?? ""),
            linkAttempts.limit,
            linkAttempts.windowMs,
          );
          return services.previewLink(token);
        },
      ),
    },
    undefined,
    "Unbekannte Query.",
  );
}
