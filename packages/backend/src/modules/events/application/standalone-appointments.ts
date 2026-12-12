import {
  archiveStandaloneAppointmentCommand,
  createStandaloneAppointmentCommand,
  updateStandaloneAppointmentCommand,
  type ArchiveStandaloneAppointmentCommand,
  type CreateStandaloneAppointmentCommand,
  type UpdateStandaloneAppointmentCommand,
} from "@gemeinde/contracts/events";
import { assertWritable, parseInput, UseCaseError } from "@gemeinde/foundation";
import { eventSchedule, type EventSchedule } from "../domain/schedule.js";

type Campus = { campusId: string };
type LocatedVenue = Campus & { id: string };

export interface StandaloneAppointmentTransaction<
  Appointment,
  Venue extends LocatedVenue,
> {
  loadAppointment(appointmentId: string): Promise<Venue | null>;
  loadVenue(venueId: string): Promise<Venue | null>;
  create(schedule: EventSchedule, venue: Venue): Promise<Appointment>;
  update(
    appointmentId: string,
    schedule: EventSchedule,
    venue: Venue,
  ): Promise<Appointment>;
  archive(appointmentId: string, at: Date): Promise<void>;
}

export interface StandaloneAppointmentPort<
  Appointment,
  Venue extends LocatedVenue,
> {
  inTransaction<T>(
    work: (
      tx: StandaloneAppointmentTransaction<Appointment, Venue>,
    ) => Promise<T>,
  ): Promise<T>;
  now(): Date;
}

type AppointmentActor = {
  simulation: boolean;
  canEdit(campus: Campus): boolean;
};

function requireEditable<T extends Campus>(
  actor: AppointmentActor,
  entry: T | null,
): T {
  if (!entry) throw UseCaseError.notFound();
  if (!actor.canEdit(entry)) throw UseCaseError.forbidden();
  return entry;
}

export async function createStandaloneAppointment<
  Appointment,
  Venue extends LocatedVenue,
>(
  command: CreateStandaloneAppointmentCommand,
  actor: AppointmentActor,
  port: StandaloneAppointmentPort<Appointment, Venue>,
) {
  assertWritable(actor);
  const { input } = parseInput(createStandaloneAppointmentCommand, command);
  return port.inTransaction(async (tx) => {
    const venue = requireEditable(actor, await tx.loadVenue(input.venueId));
    return tx.create(eventSchedule(input), venue);
  });
}

export async function updateStandaloneAppointment<
  Appointment,
  Venue extends LocatedVenue,
>(
  command: UpdateStandaloneAppointmentCommand,
  actor: AppointmentActor,
  port: StandaloneAppointmentPort<Appointment, Venue>,
) {
  assertWritable(actor);
  const { appointmentId, input } = parseInput(
    updateStandaloneAppointmentCommand,
    command,
  );
  return port.inTransaction(async (tx) => {
    const previous = requireEditable(
      actor,
      await tx.loadAppointment(appointmentId),
    );
    const venue =
      previous.id === input.venueId
        ? previous
        : requireEditable(actor, await tx.loadVenue(input.venueId));
    return tx.update(appointmentId, eventSchedule(input), venue);
  });
}

export async function archiveStandaloneAppointment<
  Appointment,
  Venue extends LocatedVenue,
>(
  command: ArchiveStandaloneAppointmentCommand,
  actor: AppointmentActor,
  port: StandaloneAppointmentPort<Appointment, Venue>,
) {
  assertWritable(actor);
  const { appointmentId } = parseInput(
    archiveStandaloneAppointmentCommand,
    command,
  );
  await port.inTransaction(async (tx) => {
    requireEditable(actor, await tx.loadAppointment(appointmentId));
    await tx.archive(appointmentId, port.now());
  });
  return { ok: true } as const;
}
