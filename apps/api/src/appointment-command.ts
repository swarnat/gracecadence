import type {
  CreateStandaloneAppointmentCommand,
  UpdateStandaloneAppointmentCommand,
  ArchiveStandaloneAppointmentCommand,
} from "@gemeinde/contracts/events";
import type { Appointment, Venue } from "@prisma/client";
import type { Actor } from "./access";

export const APPOINTMENT_COMMANDS = Symbol("standalone appointment commands");

export type StandaloneAppointmentView = Appointment & {
  venue: Venue;
  canEdit: boolean;
};

export interface AppointmentCommands {
  create(
    actor: Actor,
    command: CreateStandaloneAppointmentCommand,
  ): Promise<StandaloneAppointmentView>;
  update(
    actor: Actor,
    command: UpdateStandaloneAppointmentCommand,
  ): Promise<StandaloneAppointmentView>;
  archive(
    actor: Actor,
    command: ArchiveStandaloneAppointmentCommand,
  ): Promise<{ ok: true }>;
}
