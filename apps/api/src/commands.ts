import { UseCaseError } from "@gemeinde/foundation";
import { resourceCommands } from "@gemeinde/contracts/resources";
import type { ResourceUseCases } from "@gemeinde/backend/resources";
import type { Actor } from "./access";
import {
  directoryCommand,
  updateParishSettingsCommand,
} from "@gemeinde/contracts/administration";
import {
  startTotpEnrollmentCommand,
  confirmTotpEnrollmentCommand,
  disableTotpCommand,
  calendarFeedCommands,
} from "@gemeinde/contracts/accounts";
import type { CalendarFeedUseCases } from "./account-reads";
import { z } from "zod";
import type { AdministrationUseCases } from "./administration-use-cases";
import type { Auth } from "./auth";
import {
  saveGroupTypeCommand,
  saveGroupCommand,
  recordMembershipCommand,
} from "@gemeinde/contracts/groups";
import type { GroupsUseCases } from "./groups-use-cases";
import {
  eventTypeCommand,
  eventDataCommand,
  eventEntryCommand,
} from "@gemeinde/contracts/event-data";
import type { EventDataUseCases } from "./event-data-use-cases";
import {
  serviceCategoryCommand,
  serviceCatalogCommand,
  setServiceDemandCommand,
  requestServiceAssignmentCommand,
  withdrawServiceAssignmentCommand,
  answerAssignmentCommand,
  availabilityCommands,
  swapCommands,
} from "@gemeinde/contracts/service-planning";
import type {
  AvailabilityUseCases,
  ServicePlanningCommands,
  SwapUseCases,
} from "./service-planning-command";
import {
  documentSeriesCommand,
  documentCommand,
} from "@gemeinde/contracts/documents";
import type { DocumentUseCases } from "./document-use-cases";
import {
  arrangementCommands,
  importSongBeamerCommand,
  updateSongDetailsCommand,
} from "@gemeinde/contracts/songs";
import type { ArrangementUseCases, SongUseCases } from "./song-use-cases";
import {
  personCommand,
  relationshipCommand,
  personViewCommand,
  sendInvitationCommand,
  importPeopleCommand,
  mergePeopleCommand,
} from "@gemeinde/contracts/people";
import type { PeopleCommands } from "./people-command";
import { bundleCommand, grantCommand } from "@gemeinde/contracts/access";
import type { AccessUseCases } from "./access-use-cases";
import {
  mailTemplateCommand,
  queueMailMessageCommand,
} from "@gemeinde/contracts/messaging";
import type { MessagingUseCases } from "./messaging-use-cases";
import { saveAgendaCommand } from "@gemeinde/contracts/agenda";
import {
  archiveEventCommand,
  archiveStandaloneAppointmentCommand,
  createEventCommand,
  createStandaloneAppointmentCommand,
  eventGroupCommand,
  createSeriesCommand,
  updateSeriesCommand,
  templateCommands,
  rescheduleEventCommand,
  updateEventScheduleCommand,
  updateStandaloneAppointmentCommand,
  venueCommand,
} from "@gemeinde/contracts/events";
import type { AgendaCommands } from "./agenda-command";
import type { AppointmentCommands } from "./appointment-command";
import { createCommandRegistry, registerCommand } from "./command-registry";
import type { EventCommands, EventTemplateUseCases } from "./event-command";
import type { PlanningCatalogCommands } from "./planning-catalog-command";

export const COMMAND_REGISTRY = Symbol("command registry");
export type CommandRegistry = ReturnType<typeof createCommands>;

export function createCommands(
  agenda: AgendaCommands,
  events: EventCommands,
  appointments: AppointmentCommands,
  catalog: PlanningCatalogCommands,
  groups: GroupsUseCases,
  eventData: EventDataUseCases,
  services: ServicePlanningCommands,
  documents: DocumentUseCases,
  songs: SongUseCases,
  people: PeopleCommands,
  access: AccessUseCases,
  messaging: MessagingUseCases,
  administration: AdministrationUseCases,
  auth: Auth,
  resources: ResourceUseCases,
  templates: EventTemplateUseCases,
  availability: AvailabilityUseCases,
  swaps: SwapUseCases,
  arrangements: ArrangementUseCases,
  calendar: CalendarFeedUseCases,
) {
  const [createGroup, updateGroup, archiveGroup, restoreGroup] =
    eventGroupCommand.options;
  const [createVenue, updateVenue] = venueCommand.options;

  return createCommandRegistry(
    {
      "agenda.save.v1": registerCommand(
        saveAgendaCommand,
        ["agenda.edit", "agenda.assign", "song.assign", "settings.manage"],
        agenda.save.bind(agenda),
      ),
      "events.create.v1": registerCommand(
        createEventCommand,
        ["event.edit"],
        events.create.bind(events),
      ),
      "calendar.series.create.v1": registerCommand(
        createSeriesCommand,
        ["calendar.edit"],
        events.createSeries.bind(events),
      ),
      "calendar.series.update.v1": registerCommand(
        updateSeriesCommand,
        ["calendar.edit"],
        events.updateSeries.bind(events),
      ),
      "events.reschedule.v1": registerCommand(
        rescheduleEventCommand,
        ["event.edit"],
        events.reschedule.bind(events),
      ),
      "absences.create.v1": registerCommand(
        availabilityCommands.create,
        ["absence.edit"],
        (actor: Actor, { personId, input }) =>
          availability.save(actor, personId, input),
      ),
      "absences.update.v1": registerCommand(
        availabilityCommands.update,
        ["absence.edit"],
        (actor: Actor, { personId, absenceId, input }) =>
          availability.save(actor, personId, input, absenceId),
      ),
      "absences.delete.v1": registerCommand(
        availabilityCommands.delete,
        ["absence.edit"],
        (actor: Actor, { personId, absenceId }) =>
          availability.remove(actor, personId, absenceId),
      ),
      "service-preferences.save.v1": registerCommand(
        availabilityCommands.preference,
        [],
        (actor: Actor, { serviceId, input }) =>
          availability.preference(actor, serviceId, input),
      ),
      "service.swap.propose.v1": registerCommand(
        swapCommands.propose,
        ["service.swap"],
        (actor: Actor, { positionId, input }) =>
          swaps.propose(actor, positionId, input.personId),
      ),
      "service.swap.respond.v1": registerCommand(
        swapCommands.respond,
        ["service.swap"],
        (actor: Actor, { swapId, answer }) =>
          swaps.respond(actor, swapId, answer),
      ),
      "service.swap.approve.v1": registerCommand(
        swapCommands.approve,
        ["service.assign"],
        (actor: Actor, { swapId, approve }) =>
          swaps.approve(actor, swapId, approve),
      ),
      "songs.arrangements.create.v1": registerCommand(
        arrangementCommands.create,
        ["song.edit"],
        (actor: Actor, { songId, input }) =>
          arrangements.save(actor, songId, input),
      ),
      "songs.arrangements.update.v1": registerCommand(
        arrangementCommands.update,
        ["song.edit"],
        (actor: Actor, { songId, arrangementId, input }) =>
          arrangements.save(actor, songId, input, arrangementId),
      ),
      "songs.arrangements.archive.v1": registerCommand(
        arrangementCommands.archive,
        ["song.edit"],
        (actor: Actor, { songId, arrangementId }) =>
          arrangements.archive(actor, songId, arrangementId),
      ),
      "songs.arrangements.save-score.v1": registerCommand(
        arrangementCommands.score,
        ["song.edit"],
        (actor: Actor, { songId, arrangementId, content }) =>
          arrangements.updateScore(actor, songId, arrangementId, content),
      ),
      "calendar.feeds.issue.v1": registerCommand(
        calendarFeedCommands.issue,
        ["calendar.read"],
        (actor: Actor, { input }) => calendar.issue(actor, input.eventGroupId),
      ),
      "calendar.feeds.revoke.v1": registerCommand(
        calendarFeedCommands.revoke,
        [],
        (actor: Actor, { feedId }) => calendar.revoke(actor, feedId),
      ),
      "event-templates.create.v1": registerCommand(
        templateCommands.create,
        ["eventGroup.manage"],
        (actor: Actor, { eventGroupId, input }) =>
          templates.save(actor, eventGroupId, input),
      ),
      "event-templates.update.v1": registerCommand(
        templateCommands.update,
        ["eventGroup.manage"],
        (actor: Actor, { eventGroupId, input, templateId }) =>
          templates.save(actor, eventGroupId, input, templateId),
      ),
      "event-templates.archive.v1": registerCommand(
        templateCommands.archive,
        ["eventGroup.manage"],
        (actor: Actor, { eventGroupId, templateId }) =>
          templates.archive(actor, eventGroupId, templateId),
      ),
      "resources.create.v1": registerCommand(
        resourceCommands.create,
        ["resource.manage"],
        (actor: Actor, { input }) => resources.save(actor, input),
      ),
      "resources.update.v1": registerCommand(
        resourceCommands.update,
        ["resource.manage"],
        (actor: Actor, { resourceId, input }) =>
          resources.save(actor, input, resourceId),
      ),
      "resources.archive.v1": registerCommand(
        resourceCommands.archive,
        ["resource.manage"],
        (actor: Actor, { resourceId }) => resources.archive(actor, resourceId),
      ),
      "resources.book.v1": registerCommand(
        resourceCommands.book,
        ["resource.book"],
        (actor: Actor, { input }) => resources.book(actor, input),
      ),
      "resources.decide.v1": registerCommand(
        resourceCommands.decide,
        ["resource.approve"],
        (actor: Actor, { bookingId, input }) =>
          resources.decide(actor, bookingId, input),
      ),
      "events.update-schedule.v1": registerCommand(
        updateEventScheduleCommand,
        ["event.edit"],
        events.updateSchedule.bind(events),
      ),
      "events.archive.v1": registerCommand(
        archiveEventCommand,
        ["event.edit"],
        events.archive.bind(events),
      ),
      "appointments.create-standalone.v1": registerCommand(
        createStandaloneAppointmentCommand,
        ["calendar.edit"],
        appointments.create.bind(appointments),
      ),
      "appointments.update-standalone.v1": registerCommand(
        updateStandaloneAppointmentCommand,
        ["calendar.edit"],
        appointments.update.bind(appointments),
      ),
      "appointments.archive-standalone.v1": registerCommand(
        archiveStandaloneAppointmentCommand,
        ["calendar.edit"],
        appointments.archive.bind(appointments),
      ),
      "event-groups.create.v1": registerCommand(
        createGroup,
        ["eventGroup.manage"],
        catalog.changeEventGroup.bind(catalog),
      ),
      "event-groups.update.v1": registerCommand(
        updateGroup,
        ["eventGroup.manage"],
        catalog.changeEventGroup.bind(catalog),
      ),
      "event-groups.archive.v1": registerCommand(
        archiveGroup,
        ["eventGroup.manage"],
        catalog.changeEventGroup.bind(catalog),
      ),
      "event-groups.restore.v1": registerCommand(
        restoreGroup,
        ["eventGroup.manage"],
        catalog.changeEventGroup.bind(catalog),
      ),
      "venues.create.v1": registerCommand(
        createVenue,
        ["venue.manage"],
        catalog.changeVenue.bind(catalog),
      ),
      "venues.update.v1": registerCommand(
        updateVenue,
        ["venue.manage"],
        catalog.changeVenue.bind(catalog),
      ),
      "group-types.create.v1": registerCommand(
        saveGroupTypeCommand.options[0],
        ["group.type.manage"],
        groups.saveType.bind(groups),
      ),
      "group-types.update.v1": registerCommand(
        saveGroupTypeCommand.options[1],
        ["group.type.manage"],
        groups.saveType.bind(groups),
      ),
      "groups.create.v1": registerCommand(
        saveGroupCommand.options[0],
        ["group.edit", "group.read", "access.manage"],
        groups.saveGroup.bind(groups),
      ),
      "groups.update.v1": registerCommand(
        saveGroupCommand.options[1],
        ["group.edit", "group.read", "access.manage"],
        groups.saveGroup.bind(groups),
      ),
      "memberships.record-period.v1": registerCommand(
        recordMembershipCommand,
        ["membership.edit", "access.manage"],
        groups.recordMembership.bind(groups),
      ),
      "event-types.create.v1": registerCommand(
        eventTypeCommand.options[0],
        ["settings.manage"],
        eventData.changeType.bind(eventData),
      ),
      "event-types.update.v1": registerCommand(
        eventTypeCommand.options[1],
        ["settings.manage"],
        eventData.changeType.bind(eventData),
      ),
      "event-data.assign-type.v1": registerCommand(
        eventDataCommand.options[0],
        ["event.data.edit", "settings.manage"],
        eventData.changeData.bind(eventData),
      ),
      "event-data.save-values.v1": registerCommand(
        eventDataCommand.options[1],
        ["event.data.edit", "settings.manage"],
        eventData.changeData.bind(eventData),
      ),
      "event-entries.create.v1": registerCommand(
        eventEntryCommand.options[0],
        ["event.data.edit", "settings.manage"],
        eventData.changeEntry.bind(eventData),
      ),
      "event-entries.update.v1": registerCommand(
        eventEntryCommand.options[1],
        ["event.data.edit", "settings.manage"],
        eventData.changeEntry.bind(eventData),
      ),
      "event-entries.archive.v1": registerCommand(
        eventEntryCommand.options[2],
        ["event.data.edit", "settings.manage"],
        eventData.changeEntry.bind(eventData),
      ),
      "event-entries.restore.v1": registerCommand(
        eventEntryCommand.options[3],
        ["event.data.edit", "settings.manage"],
        eventData.changeEntry.bind(eventData),
      ),
      "service-categories.create.v1": registerCommand(
        serviceCategoryCommand.options[0],
        ["service.manage"],
        services.changeCategory.bind(services),
      ),
      "service-categories.rename.v1": registerCommand(
        serviceCategoryCommand.options[1],
        ["service.manage"],
        services.changeCategory.bind(services),
      ),
      "service-categories.archive.v1": registerCommand(
        serviceCategoryCommand.options[2],
        ["service.manage"],
        services.changeCategory.bind(services),
      ),
      "service-categories.restore.v1": registerCommand(
        serviceCategoryCommand.options[3],
        ["service.manage"],
        services.changeCategory.bind(services),
      ),
      "services.create.v1": registerCommand(
        serviceCatalogCommand.options[0],
        ["service.manage"],
        services.changeService.bind(services),
      ),
      "services.update.v1": registerCommand(
        serviceCatalogCommand.options[1],
        ["service.manage"],
        services.changeService.bind(services),
      ),
      "service-plan.set-demand.v1": registerCommand(
        setServiceDemandCommand,
        ["service.assign"],
        services.setDemand.bind(services),
      ),
      "service-assignments.withdraw.v1": registerCommand(
        withdrawServiceAssignmentCommand,
        ["service.assign"],
        services.withdrawAssignment.bind(services),
      ),
      "service-assignments.request.v1": registerCommand(
        requestServiceAssignmentCommand,
        ["service.assign"],
        services.requestAssignment.bind(services),
      ),
      "service-assignments.answer-mine.v1": registerCommand(
        answerAssignmentCommand.options[0],
        [],
        services.answerMine.bind(services),
      ),
      "document-series.create.v1": registerCommand(
        documentSeriesCommand.options[0],
        ["document.manage"],
        documents.changeSeries.bind(documents),
      ),
      "document-series.rename.v1": registerCommand(
        documentSeriesCommand.options[1],
        ["document.manage"],
        documents.changeSeries.bind(documents),
      ),
      "documents.upload-draft.v1": registerCommand(
        documentCommand.options[0],
        ["document.manage"],
        documents.change.bind(documents),
      ),
      "documents.update-draft.v1": registerCommand(
        documentCommand.options[1],
        ["document.manage"],
        documents.change.bind(documents),
      ),
      "documents.publish.v1": registerCommand(
        documentCommand.options[2],
        ["document.manage"],
        documents.change.bind(documents),
      ),
      "documents.withdraw.v1": registerCommand(
        documentCommand.options[3],
        ["document.manage"],
        documents.change.bind(documents),
      ),
      "songs.update-details.v1": registerCommand(
        updateSongDetailsCommand,
        ["song.edit", "settings.manage"],
        (actor: Actor, { songId, input }) =>
          songs.updateDetails(actor, songId, input),
      ),
      "songs.import-songbeamer.v1": registerCommand(
        importSongBeamerCommand,
        ["song.edit", "settings.manage"],
        songs.importSong.bind(songs),
      ),
      "people.create.v1": registerCommand(
        personCommand.options[0],
        ["person.edit", "person.archive"],
        people.changePerson.bind(people),
      ),
      "people.update.v1": registerCommand(
        personCommand.options[1],
        ["person.edit", "person.archive"],
        people.changePerson.bind(people),
      ),
      "people.archive.v1": registerCommand(
        personCommand.options[2],
        ["person.edit", "person.archive"],
        people.changePerson.bind(people),
      ),
      "people.restore.v1": registerCommand(
        personCommand.options[3],
        ["person.edit", "person.archive"],
        people.changePerson.bind(people),
      ),
      "people.add-relationship.v1": registerCommand(
        relationshipCommand.options[0],
        ["person.edit"],
        people.changeRelationship.bind(people),
      ),
      "people.archive-relationship.v1": registerCommand(
        relationshipCommand.options[1],
        ["person.edit"],
        people.changeRelationship.bind(people),
      ),
      "people.save-view.v1": registerCommand(
        personViewCommand.options[0],
        [],
        people.changeView.bind(people),
      ),
      "people.archive-view.v1": registerCommand(
        personViewCommand.options[1],
        [],
        people.changeView.bind(people),
      ),
      "people.send-invitation.v1": registerCommand(
        sendInvitationCommand,
        ["person.invite", "person.read", "access.manage"],
        people.sendInvitation.bind(people),
      ),
      "people.import-csv.v1": registerCommand(
        importPeopleCommand,
        ["person.import", "person.edit", "person.read"],
        people.importCsv.bind(people),
      ),
      "people.merge-duplicates.v1": registerCommand(
        mergePeopleCommand,
        ["person.merge", "person.edit", "person.read", "access.manage"],
        people.merge.bind(people),
      ),
      "role-bundles.create.v1": registerCommand(
        bundleCommand.options[0],
        ["access.manage"],
        access.changeBundle.bind(access),
      ),
      "role-bundles.update.v1": registerCommand(
        bundleCommand.options[1],
        ["access.manage"],
        access.changeBundle.bind(access),
      ),
      "role-bundles.archive.v1": registerCommand(
        bundleCommand.options[2],
        ["access.manage"],
        access.changeBundle.bind(access),
      ),
      "role-bundles.restore.v1": registerCommand(
        bundleCommand.options[3],
        ["access.manage"],
        access.changeBundle.bind(access),
      ),
      "access-grants.create.v1": registerCommand(
        grantCommand.options[0],
        ["access.manage"],
        access.changeGrant.bind(access),
      ),
      "access-grants.replace.v1": registerCommand(
        grantCommand.options[1],
        ["access.manage"],
        access.changeGrant.bind(access),
      ),
      "access-grants.archive.v1": registerCommand(
        grantCommand.options[2],
        ["access.manage"],
        access.changeGrant.bind(access),
      ),
      "mail-templates.create.v1": registerCommand(
        mailTemplateCommand.options[0],
        ["mail.template.manage"],
        messaging.changeTemplate.bind(messaging),
      ),
      "mail-templates.update.v1": registerCommand(
        mailTemplateCommand.options[1],
        ["mail.template.manage"],
        messaging.changeTemplate.bind(messaging),
      ),
      "mail-templates.archive.v1": registerCommand(
        mailTemplateCommand.options[2],
        ["mail.template.manage"],
        messaging.changeTemplate.bind(messaging),
      ),
      "mail-templates.restore.v1": registerCommand(
        mailTemplateCommand.options[3],
        ["mail.template.manage"],
        messaging.changeTemplate.bind(messaging),
      ),
      "mail-messages.queue.v1": registerCommand(
        queueMailMessageCommand,
        ["mail.send"],
        messaging.queue.bind(messaging),
      ),
      "campuses.create.v1": registerCommand(
        directoryCommand.options[0].extend({
          name: z.literal("campuses.create.v1"),
        }),
        ["settings.manage"],
        administration.changeEntry.bind(administration),
      ),
      "campuses.rename.v1": registerCommand(
        directoryCommand.options[1].extend({
          name: z.literal("campuses.rename.v1"),
        }),
        ["settings.manage"],
        administration.changeEntry.bind(administration),
      ),
      "campuses.archive.v1": registerCommand(
        directoryCommand.options[2].extend({
          name: z.literal("campuses.archive.v1"),
        }),
        ["settings.manage"],
        administration.changeEntry.bind(administration),
      ),
      "campuses.restore.v1": registerCommand(
        directoryCommand.options[3].extend({
          name: z.literal("campuses.restore.v1"),
        }),
        ["settings.manage"],
        administration.changeEntry.bind(administration),
      ),
      "person-statuses.create.v1": registerCommand(
        directoryCommand.options[0].extend({
          name: z.literal("person-statuses.create.v1"),
        }),
        ["settings.manage"],
        administration.changeEntry.bind(administration),
      ),
      "person-statuses.rename.v1": registerCommand(
        directoryCommand.options[1].extend({
          name: z.literal("person-statuses.rename.v1"),
        }),
        ["settings.manage"],
        administration.changeEntry.bind(administration),
      ),
      "person-statuses.archive.v1": registerCommand(
        directoryCommand.options[2].extend({
          name: z.literal("person-statuses.archive.v1"),
        }),
        ["settings.manage"],
        administration.changeEntry.bind(administration),
      ),
      "person-statuses.restore.v1": registerCommand(
        directoryCommand.options[3].extend({
          name: z.literal("person-statuses.restore.v1"),
        }),
        ["settings.manage"],
        administration.changeEntry.bind(administration),
      ),
      "parish.update-settings.v1": registerCommand(
        updateParishSettingsCommand,
        ["settings.manage"],
        administration.updateSettings.bind(administration),
      ),
      "accounts.start-totp-enrollment.v1": registerCommand(
        startTotpEnrollmentCommand,
        [],
        (actor: Actor, command) => auth.startTotpEnrollment(command, actor),
      ),
      "accounts.confirm-totp-enrollment.v1": registerCommand(
        confirmTotpEnrollmentCommand,
        [],
        (actor: Actor, command) => auth.confirmTotpEnrollment(command, actor),
      ),
      "accounts.disable-totp.v1": registerCommand(
        disableTotpCommand,
        [],
        (actor: Actor, command) => auth.disableTotp(command, actor),
      ),
    },
    (actor: Actor) => {
      if (actor.simulation)
        throw new UseCaseError(
          "forbidden",
          "Die Rechte-Simulation ist schreibgeschützt.",
        );
    },
  );
}
