import type {
  CreateEventCommand,
  UpdateEventScheduleCommand,
  ArchiveEventCommand,
  CreateSeriesCommand,
  UpdateSeriesCommand,
  EventTemplateInput,
  EventTemplateView,
  EventTemplateOptions,
  EventChangePreview,
  RescheduleEventCommand,
  previewEventChangeQuery,
} from "@gemeinde/contracts/events";
import type { Actor } from "./access";
import type { z } from "zod";
import type { serializeEvent } from "./event-view";

export const EVENT_COMMANDS = Symbol("event commands");
export const TEMPLATE_USE_CASES = Symbol("event template use cases");
export const TEMPLATE_EFFECTS = Symbol("event template effects");
export interface EventTemplateUseCases {
  list(actor: Actor, groupId: string): Promise<EventTemplateView[]>;
  options(actor: Actor, groupId: string): Promise<EventTemplateOptions>;
  save(
    actor: Actor,
    groupId: string,
    input: EventTemplateInput,
    id?: string,
  ): Promise<EventTemplateView>;
  archive(
    actor: Actor,
    groupId: string,
    id: string,
  ): Promise<EventTemplateView>;
}

type EventView = ReturnType<typeof serializeEvent>;
export interface EventCommands {
  preview(
    actor: Actor,
    query: z.infer<typeof previewEventChangeQuery>,
  ): Promise<EventChangePreview>;
  reschedule(actor: Actor, command: RescheduleEventCommand): Promise<EventView>;
  createSeries(
    actor: Actor,
    command: CreateSeriesCommand,
  ): Promise<{ id: string; eventIds: string[] }>;
  updateSeries(
    actor: Actor,
    command: UpdateSeriesCommand,
  ): Promise<{ id: string; eventIds: string[] }>;
  create(actor: Actor, command: CreateEventCommand): Promise<EventView>;
  updateSchedule(
    actor: Actor,
    command: UpdateEventScheduleCommand,
  ): Promise<EventView>;
  archive(actor: Actor, command: ArchiveEventCommand): Promise<{ ok: true }>;
}
