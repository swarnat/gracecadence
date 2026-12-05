import {
  requestServiceAssignmentCommand,
  serviceCatalogCommand,
  setServiceDemandCommand,
  withdrawServiceAssignmentCommand,
  type RequestServiceAssignmentCommand,
  type ServiceCatalogCommand,
  type ServiceInput,
  type SetServiceDemandCommand,
  type WithdrawServiceAssignmentCommand,
} from "@gemeinde/contracts/service-planning";
import { UseCaseError } from "@gemeinde/foundation";
import { requestDeadline } from "../domain/assignment.js";
import { planDemand, type DemandPosition } from "../domain/demand.js";

type EventTarget = { eventGroupId: string; campusId: string };
type Actor<Target> = { simulation: boolean; allowed(target: Target): boolean };
type TransactionPort<Tx> = {
  inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
};
type TimedPort<Tx> = TransactionPort<Tx> & { now(): Date };

type ServiceTeam = { id: string; campusId: string | null };
export interface ServiceCatalogTransaction<Service> {
  loadTeam(id: string): Promise<ServiceTeam | null>;
  categoryExists(id: string): Promise<boolean>;
  loadExistingTeam(serviceId: string): Promise<ServiceTeam | null>;
  create(input: ServiceInput): Promise<Service>;
  update(id: string, input: ServiceInput): Promise<Service>;
}

export interface ServiceDemandTransaction {
  loadEvent(id: string): Promise<EventTarget | null>;
  listPositions(eventId: string, serviceId: string): Promise<DemandPosition[]>;
  serviceAvailable(serviceId: string, campusId: string): Promise<boolean>;
  setArchivedAt(id: string, at: Date | null): Promise<void>;
  createPosition(
    eventId: string,
    serviceId: string,
    number: number,
  ): Promise<void>;
}

type RequestPosition = { target: EventTarget; state: string; startsAt: Date };
export interface RequestAssignmentTransaction<
  Position extends RequestPosition,
> {
  loadPosition(id: string): Promise<Position | null>;
  findCandidateEmail(
    position: Position,
    personId: string,
  ): Promise<string | null>;
  reminderHours(): Promise<number>;
  createRequest(input: {
    positionId: string;
    personId: string;
    requestedAt: Date;
    expiresAt: Date;
    reminderAt: Date;
  }): Promise<string>;
  markPositionRequested(positionId: string): Promise<void>;
  queueRequest(id: string, email: string, position: Position): Promise<void>;
  queueJob(id: string, at: Date, task: "remind" | "expire"): Promise<void>;
}

function assertWrite(actor: { simulation: boolean }) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
}

function requireEntry<T>(entry: T | null): T {
  if (entry === null)
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return entry;
}

function assertAllowed<T>(actor: Actor<T>, target: T) {
  if (!actor.allowed(target))
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
}

export async function changeService<Service>(
  command: ServiceCatalogCommand,
  actor: Actor<ServiceTeam>,
  port: TransactionPort<ServiceCatalogTransaction<Service>>,
) {
  assertWrite(actor);
  const parsed = serviceCatalogCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { input } = parsed.data;
  return port.inTransaction(async (tx) => {
    assertAllowed(actor, requireEntry(await tx.loadTeam(input.teamId)));
    if (!(await tx.categoryExists(input.categoryId)))
      throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
    if (parsed.data.name === "services.create.v1") return tx.create(input);
    const { serviceId } = parsed.data;
    assertAllowed(actor, requireEntry(await tx.loadExistingTeam(serviceId)));
    return tx.update(serviceId, input);
  });
}

export async function setServiceDemand(
  command: SetServiceDemandCommand,
  actor: Actor<EventTarget>,
  port: TimedPort<ServiceDemandTransaction>,
) {
  assertWrite(actor);
  const parsed = setServiceDemandCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const {
    eventId,
    input: { serviceId, count },
  } = parsed.data;
  await port.inTransaction(async (tx) => {
    const event = requireEntry(await tx.loadEvent(eventId));
    assertAllowed(actor, event);
    const changes = planDemand(
      await tx.listPositions(eventId, serviceId),
      count,
    );
    if (
      (changes.restore.length || changes.create.length) &&
      !(await tx.serviceAvailable(serviceId, event.campusId))
    )
      throw new UseCaseError(
        "invalid",
        "Der Dienst ist für diese Eventgruppe nicht verfügbar.",
      );
    const at = port.now();
    for (const id of changes.archive) await tx.setArchivedAt(id, at);
    for (const id of changes.restore) await tx.setArchivedAt(id, null);
    for (const number of changes.create)
      await tx.createPosition(eventId, serviceId, number);
  });
  return { ok: true } as const;
}

export async function withdrawServiceAssignment(
  command: WithdrawServiceAssignmentCommand,
  actor: Actor<EventTarget>,
  port: TimedPort<{
    target(
      positionId: string,
    ): Promise<(EventTarget & { startsAt: Date }) | null>;
    cancel(positionId: string, now: Date): Promise<string[]>;
  }>,
) {
  assertWrite(actor);
  const request = withdrawServiceAssignmentCommand.safeParse(command);
  if (!request.success)
    throw new UseCaseError(
      "invalid",
      request.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { positionId } = request.data;
  return port.inTransaction(async (tx) => {
    const target = requireEntry(await tx.target(positionId));
    assertAllowed(actor, target);
    const now = port.now();
    if (target.startsAt <= now)
      throw new UseCaseError("conflict", "Der Termin hat bereits begonnen.");
    const people = await tx.cancel(positionId, now);
    if (!people.length)
      throw new UseCaseError(
        "conflict",
        "Für diese Position gibt es keine aktive Einteilung.",
      );
    return people;
  });
}

export async function requestServiceAssignment<
  Position extends RequestPosition,
>(
  command: RequestServiceAssignmentCommand,
  actor: Actor<EventTarget>,
  port: TimedPort<RequestAssignmentTransaction<Position>>,
) {
  assertWrite(actor);
  const parsed = requestServiceAssignmentCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { positionId, personId } = parsed.data;
  await port.inTransaction(async (tx) => {
    const position = requireEntry(await tx.loadPosition(positionId));
    assertAllowed(actor, position.target);
    const requestedAt = port.now();
    if (position.state !== "OPEN" || position.startsAt <= requestedAt)
      throw new UseCaseError(
        "conflict",
        "Die Position ist nicht mehr zur Anfrage offen.",
      );
    const email = requireEntry(await tx.findCandidateEmail(position, personId));
    const reminderAt = new Date(
      +requestedAt + (await tx.reminderHours()) * 3_600_000,
    );
    const expiresAt = requestDeadline(position.startsAt, requestedAt);
    const id = await tx.createRequest({
      positionId,
      personId,
      requestedAt,
      expiresAt,
      reminderAt,
    });
    await tx.markPositionRequested(positionId);
    await tx.queueRequest(id, email, position);
    if (reminderAt < expiresAt) await tx.queueJob(id, reminderAt, "remind");
    await tx.queueJob(id, expiresAt, "expire");
  });
  return { ok: true } as const;
}
