import type {
  AnswerAssignmentCommand,
  CancelEventAssignmentsCommand,
  WithdrawServiceAssignmentCommand,
  CheckPersonAssignmentConflicts,
  PersonAssignmentCommand,
  ReconcileEventAssignmentsCommand,
  ScheduleAssignmentEffects,
  RequestServiceAssignmentCommand,
  ServiceCatalogCommand,
  ServiceCategoryCommand,
  SetServiceDemandCommand,
  AbsenceInput,
  AbsenceView,
  PreferenceInput,
  PreferenceView,
  SwapAnswer,
  SwapView,
} from "@gemeinde/contracts/service-planning";
import type { Prisma, ServiceCategory } from "@prisma/client";
import type { Actor } from "./access";
import type { PersonalServiceView } from "./service-planning-query";

export const SERVICE_PLANNING_COMMANDS = Symbol("service planning commands");
export const AVAILABILITY_USE_CASES = Symbol("service availability use cases");
export const SWAP_USE_CASES = Symbol("service swap use cases");
export interface SwapUseCases {
  candidates(
    actor: Actor,
    positionId: string,
  ): Promise<{ id: string; firstName: string; lastName: string }[]>;
  propose(
    actor: Actor,
    positionId: string,
    personId: string | null,
  ): Promise<SwapView>;
  respond(actor: Actor, swapId: string, answer: SwapAnswer): Promise<SwapView>;
  respondLink(token: string, answer: SwapAnswer): Promise<SwapView>;
  previewLink(token: string): Promise<SwapView>;
  approve(actor: Actor, swapId: string, approve: boolean): Promise<SwapView>;
  mine(actor: Actor): Promise<SwapView[]>;
  pending(actor: Actor, id: string): Promise<SwapView[]>;
  expire(id: string): Promise<void>;
}
export interface AvailabilityUseCases {
  absences(actor: Actor, personId: string): Promise<AbsenceView[]>;
  save(
    actor: Actor,
    personId: string,
    input: AbsenceInput,
    id?: string,
  ): Promise<AbsenceView>;
  remove(actor: Actor, personId: string, id: string): Promise<{ ok: true }>;
  preferences(actor: Actor): Promise<PreferenceView[]>;
  preference(
    actor: Actor,
    serviceId: string,
    input: PreferenceInput,
  ): Promise<PreferenceView>;
}
export interface ServicePlanningCommands {
  changeCategory(
    actor: Actor,
    command: ServiceCategoryCommand,
  ): Promise<ServiceCategory>;
  answerMine(
    actor: Actor,
    command: Extract<
      AnswerAssignmentCommand,
      { name: "service-assignments.answer-mine.v1" }
    >,
  ): Promise<PersonalServiceView>;
  answerLink(
    command: Extract<
      AnswerAssignmentCommand,
      { name: "service-assignments.answer-link.v1" }
    >,
  ): Promise<PersonalServiceView>;
  changeService(
    actor: Actor,
    command: ServiceCatalogCommand,
  ): Promise<Prisma.ServiceGetPayload<{ include: { category: true } }>>;
  setDemand(
    actor: Actor,
    command: SetServiceDemandCommand,
  ): Promise<{ ok: true }>;
  withdrawAssignment(
    actor: Actor,
    command: WithdrawServiceAssignmentCommand,
  ): Promise<{ ok: true }>;
  requestAssignment(
    actor: Actor,
    command: RequestServiceAssignmentCommand,
  ): Promise<{ ok: true }>;
}

export const PERSON_ASSIGNMENT_CHANGES = Symbol("person assignment changes");
export interface PersonAssignmentChanges {
  checkConflicts(query: CheckPersonAssignmentConflicts): Promise<void>;
  change(command: PersonAssignmentCommand): Promise<void>;
}

export const EVENT_ASSIGNMENT_RECONCILIATION = Symbol(
  "event assignment reconciliation",
);
export type EventAssignmentReconciliation = (
  command: ReconcileEventAssignmentsCommand | CancelEventAssignmentsCommand,
) => Promise<ScheduleAssignmentEffects>;
