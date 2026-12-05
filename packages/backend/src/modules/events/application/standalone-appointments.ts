import {
  archiveStandaloneAppointmentCommand,
  createStandaloneAppointmentCommand,
  updateStandaloneAppointmentCommand,
  type ArchiveStandaloneAppointmentCommand,
  type CreateStandaloneAppointmentCommand,
  type UpdateStandaloneAppointmentCommand,
} from "@gemeinde/contracts/events";
import { UseCaseError } from "@gemeinde/foundation";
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

function assertWritable(actor: AppointmentActor) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
}

function requireEditable<T extends Campus>(
  actor: AppointmentActor,
  entry: T | null,
): T {
  if (!entry) throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  if (!actor.canEdit(entry))
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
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
  const parsed = createStandaloneAppointmentCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { input } = parsed.data;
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
  const parsed = updateStandaloneAppointmentCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { appointmentId, input } = parsed.data;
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
  const parsed = archiveStandaloneAppointmentCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { appointmentId } = parsed.data;
  await port.inTransaction(async (tx) => {
    requireEditable(actor, await tx.loadAppointment(appointmentId));
    await tx.archive(appointmentId, port.now());
  });
  return { ok: true } as const;
}
