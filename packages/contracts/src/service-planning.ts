import { z } from "zod";
import { date, id, instant, name, shortText, token } from "./scalars.js";

export const serviceInput = z.object({
  name,
  categoryId: id,
  teamId: id,
  /** Wiki page with instructions; stays as it is when left out. */
  wikiPageId: id.nullish(),
});
export const demandInput = z.object({
  serviceId: id,
  count: z.number().int().min(0).max(50),
});
export const requestInput = z.object({ personId: id });

/**
 * Adds a service. Needs `service.manage` for the team. Fails with `not_found`
 * for unknown teams and categories and with `invalid` for a wiki page that
 * the team cannot read. One transaction.
 */
export const servicesCreateCommand = z.object({
  name: z.literal("services.create.v1"),
  input: serviceInput,
});
/** Changes a service. Rights and errors as for `services.create.v1`. */
export const servicesUpdateCommand = z.object({
  name: z.literal("services.update.v1"),
  serviceId: id,
  input: serviceInput,
});
export const serviceCatalogCommand = z.discriminatedUnion("name", [
  servicesCreateCommand,
  servicesUpdateCommand,
]);

export const setServiceDemandCommand = z.object({
  name: z.literal("service-plan.set-demand.v1"),
  eventId: id,
  input: demandInput,
});

export const requestServiceAssignmentCommand = z.object({
  name: z.literal("service-assignments.request.v1"),
  positionId: id,
  personId: id,
});

export type ServiceCatalogCommand = z.infer<typeof serviceCatalogCommand>;
export type SetServiceDemandCommand = z.infer<typeof setServiceDemandCommand>;
export type RequestServiceAssignmentCommand = z.infer<
  typeof requestServiceAssignmentCommand
>;
export type ServiceInput = z.infer<typeof serviceInput>;

export const withdrawServiceAssignmentCommand = z.object({
  name: z.literal("service-assignments.withdraw.v1"),
  positionId: id,
});
export type WithdrawServiceAssignmentCommand = z.infer<
  typeof withdrawServiceAssignmentCommand
>;

export const cancelEventAssignmentsCommand = z.object({
  name: z.literal("service-assignments.cancel-event.v1"),
  eventId: id,
  now: z.date(),
});
export type CancelEventAssignmentsCommand = z.infer<
  typeof cancelEventAssignmentsCommand
>;

export const answer = z.object({ answer: z.enum(["ACCEPTED", "DECLINED"]) });
export const linkInput = z.object({ token });
export const linkAnswer = linkInput.extend(answer.shape);

export const serviceAssignmentsAnswerMineCommand = z.object({
  name: z.literal("service-assignments.answer-mine.v1"),
  assignmentId: id,
  ...answer.shape,
});
export const serviceAssignmentsAnswerLinkCommand = z.object({
  name: z.literal("service-assignments.answer-link.v1"),
  ...linkAnswer.shape,
});
export const answerAssignmentCommand = z.discriminatedUnion("name", [
  serviceAssignmentsAnswerMineCommand,
  serviceAssignmentsAnswerLinkCommand,
]);

export const serviceAssignmentsSendReminderCommand = z.object({
  name: z.literal("service-assignments.send-reminder.v1"),
  assignmentId: id,
});
export const serviceAssignmentsExpireCommand = z.object({
  name: z.literal("service-assignments.expire.v1"),
  assignmentId: id,
});
export const assignmentJobCommand = z.discriminatedUnion("name", [
  serviceAssignmentsSendReminderCommand,
  serviceAssignmentsExpireCommand,
]);

export const serviceCategoriesListQuery = z.object({
  name: z.literal("service-categories.list.v1"),
});
export const servicesListSelectableQuery = z.object({
  name: z.literal("services.list-selectable.v1"),
  eventId: id.optional(),
});
export const serviceAssignmentsListCandidatesQuery = z.object({
  name: z.literal("service-assignments.list-candidates.v1"),
  positionId: id,
});
export const serviceAssignmentsListMineQuery = z.object({
  name: z.literal("service-assignments.list-mine.v1"),
});
export const serviceAssignmentsPreviewLinkQuery = z.object({
  name: z.literal("service-assignments.preview-link.v1"),
  ...linkInput.shape,
});
export const servicePlanningQueries = z.discriminatedUnion("name", [
  serviceCategoriesListQuery,
  servicesListSelectableQuery,
  serviceAssignmentsListCandidatesQuery,
  serviceAssignmentsListMineQuery,
  serviceAssignmentsPreviewLinkQuery,
]);

export const watchMyServiceAssignmentsQuery = z.object({
  name: z.literal("service-assignments.watch-mine.v1"),
});

export type AnswerAssignmentCommand = z.infer<typeof answerAssignmentCommand>;
export type AssignmentJobCommand = z.infer<typeof assignmentJobCommand>;
export type ServicePlanningQuery = z.infer<typeof servicePlanningQueries>;

export const serviceCategoriesCreateCommand = z.object({
  name: z.literal("service-categories.create.v1"),
  title: name,
});
export const serviceCategoriesRenameCommand = z.object({
  name: z.literal("service-categories.rename.v1"),
  categoryId: id,
  title: name,
});
export const serviceCategoriesArchiveCommand = z.object({
  name: z.literal("service-categories.archive.v1"),
  categoryId: id,
});
export const serviceCategoriesRestoreCommand = z.object({
  name: z.literal("service-categories.restore.v1"),
  categoryId: id,
});
export const serviceCategoryCommand = z.discriminatedUnion("name", [
  serviceCategoriesCreateCommand,
  serviceCategoriesRenameCommand,
  serviceCategoriesArchiveCommand,
  serviceCategoriesRestoreCommand,
]);

export type ServiceCategoryCommand = z.infer<typeof serviceCategoryCommand>;

export const serviceAssignmentsReleaseForPersonCommand = z.object({
  name: z.literal("service-assignments.release-for-person.v1"),
  personId: id,
  positions: z.enum(["requested", "active"]),
});
export const serviceAssignmentsTransferPersonCommand = z.object({
  name: z.literal("service-assignments.transfer-person.v1"),
  fromPersonId: id,
  toPersonId: id,
});
export const personAssignmentCommand = z.discriminatedUnion("name", [
  serviceAssignmentsReleaseForPersonCommand,
  serviceAssignmentsTransferPersonCommand,
]);
export type PersonAssignmentCommand = z.infer<typeof personAssignmentCommand>;
export type CheckPersonAssignmentConflicts = {
  fromPersonId: string;
  toPersonId: string;
  now: Date;
};

export const reconcileEventAssignmentsCommand = z.object({
  name: z.literal("service-assignments.reconcile-event-schedule.v1"),
  eventId: id,
  startsAt: z.date(),
  now: z.date(),
  reconfirm: z.boolean().optional(),
});
export type ReconcileEventAssignmentsCommand = z.infer<
  typeof reconcileEventAssignmentsCommand
>;
export type ScheduleAssignmentEffects = {
  changedPeople: string[];
  recipients: { personId: string; email: string; reconfirmIds?: string[] }[];
};

export const absenceInput = z.object({
  from: date,
  through: date,
  reason: shortText.nullable().optional(),
});
export const absenceView = absenceInput.extend({
  id,
  reason: shortText.nullable(),
});
export const preferenceName = z.enum(["PREFERRED", "RELUCTANT"]);
export const preferenceInput = z.object({
  preference: preferenceName.nullable(),
  monthlyLimit: z.number().int().min(1).max(50).nullable(),
});
export const preferenceView = preferenceInput.extend({
  serviceId: id,
  serviceName: name,
});
export const availabilityCommands = {
  create: z.object({
    name: z.literal("absences.create.v1"),
    personId: id,
    input: absenceInput,
  }),
  update: z.object({
    name: z.literal("absences.update.v1"),
    personId: id,
    absenceId: id,
    input: absenceInput,
  }),
  delete: z.object({
    name: z.literal("absences.delete.v1"),
    personId: id,
    absenceId: id,
  }),
  preference: z.object({
    name: z.literal("service-preferences.save.v1"),
    serviceId: id,
    input: preferenceInput,
  }),
};
export const availabilityQueries = {
  absences: z.object({ name: z.literal("absences.list.v1"), personId: id }),
  preferences: z.object({
    name: z.literal("service-preferences.list-mine.v1"),
  }),
};
export type AbsenceInput = z.infer<typeof absenceInput>;
export type AbsenceView = z.infer<typeof absenceView>;
export type PreferenceInput = z.infer<typeof preferenceInput>;
export type PreferenceView = z.infer<typeof preferenceView>;

export type ChangePerson = { id: string; firstName: string; lastName: string };
export interface AssignmentChangePreview {
  list(
    eventId: string,
  ): Promise<{ service: string; personId: string; state: string }[]>;
  people(
    personIds: string[],
    eventId: string,
    period: { startsAt: Date; endsAt: Date },
    visible: (target: {
      campusId: string | null;
      groupIds: string[];
    }) => boolean,
  ): Promise<
    Map<
      string,
      { person: ChangePerson | null; absent: boolean; overlap: boolean }
    >
  >;
}

export const swapStatus = z.enum([
  "OFFERED",
  "AWAITING_APPROVAL",
  "ACCEPTED",
  "DECLINED",
  "EXPIRED",
  "CANCELED",
]);
export const proposeSwapInput = z.object({ personId: id.nullable() });
export const swapApprovalInput = z.object({ approve: z.boolean() });
export const swapView = z.object({
  id,
  status: swapStatus,
  positionId: id,
  serviceName: name,
  eventTitle: name,
  startsAt: instant,
  canRespond: z.boolean(),
});
export const swapCommands = {
  propose: z.object({
    name: z.literal("service.swap.propose.v1"),
    positionId: id,
    input: proposeSwapInput,
  }),
  respond: answer.extend({
    name: z.literal("service.swap.respond.v1"),
    swapId: id,
  }),
  respondLink: linkAnswer.extend({
    name: z.literal("service.swap.respond-link.v1"),
  }),
  approve: swapApprovalInput.extend({
    name: z.literal("service.swap.approve.v1"),
    swapId: id,
  }),
};
export const swapQueries = {
  candidates: z.object({
    name: z.literal("service.swap.candidates.v1"),
    positionId: id,
  }),
  mine: z.object({ name: z.literal("service.swap.list-mine.v1") }),
  pending: z.object({
    name: z.literal("service.swap.pending-approval.v1"),
    eventId: id,
  }),
  preview: linkInput.extend({
    name: z.literal("service.swap.preview-link.v1"),
  }),
};
export type SwapView = z.infer<typeof swapView>;
export type SwapAnswer = z.infer<typeof answer>["answer"];
