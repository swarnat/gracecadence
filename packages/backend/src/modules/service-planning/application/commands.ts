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
import {
  assertWritable,
  hours,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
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
  /** Whether everybody in the team may read the wiki page. */
  teamReadsPage(teamId: string, pageId: string): Promise<boolean>;
  loadExisting(
    serviceId: string,
  ): Promise<{ team: ServiceTeam; wikiPageId: string | null } | null>;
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

export async function changeService<Service>(
  command: ServiceCatalogCommand,
  actor: Actor<ServiceTeam>,
  port: TransactionPort<ServiceCatalogTransaction<Service>>,
) {
  assertWritable(actor);
  const request = parseInput(serviceCatalogCommand, command);
  const { input } = request;
  return port.inTransaction(async (tx) => {
    requireAllowed(
      actor.allowed(requireFound(await tx.loadTeam(input.teamId))),
    );
    if (!(await tx.categoryExists(input.categoryId)))
      throw UseCaseError.notFound();
    const existing =
      request.name === "services.update.v1"
        ? requireFound(await tx.loadExisting(request.serviceId))
        : null;
    if (existing) requireAllowed(actor.allowed(existing.team));
    const { teamId } = input;
    // Without a page in the input the service keeps the one it has.
    const wikiPageId =
      input.wikiPageId === undefined ? existing?.wikiPageId : input.wikiPageId;
    if (wikiPageId && !(await tx.teamReadsPage(teamId, wikiPageId)))
      throw UseCaseError.invalid(
        "Das Team kann diese Wiki-Seite nicht lesen. Wähle eine Seite aus einem Bereich des Teams oder einem Bereich für alle.",
      );
    if (request.name === "services.create.v1") return tx.create(input);
    return tx.update(request.serviceId, input);
  });
}

export async function setServiceDemand(
  command: SetServiceDemandCommand,
  actor: Actor<EventTarget>,
  port: TimedPort<ServiceDemandTransaction>,
) {
  assertWritable(actor);
  const {
    eventId,
    input: { serviceId, count },
  } = parseInput(setServiceDemandCommand, command);
  await port.inTransaction(async (tx) => {
    const event = requireFound(await tx.loadEvent(eventId));
    requireAllowed(actor.allowed(event));
    const changes = planDemand(
      await tx.listPositions(eventId, serviceId),
      count,
    );
    if (
      (changes.restore.length || changes.create.length) &&
      !(await tx.serviceAvailable(serviceId, event.campusId))
    )
      throw UseCaseError.invalid(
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
  assertWritable(actor);
  const { positionId } = parseInput(withdrawServiceAssignmentCommand, command);
  return port.inTransaction(async (tx) => {
    const target = requireFound(await tx.target(positionId));
    requireAllowed(actor.allowed(target));
    const now = port.now();
    if (target.startsAt <= now)
      throw UseCaseError.conflict("Der Termin hat bereits begonnen.");
    const people = await tx.cancel(positionId, now);
    if (!people.length)
      throw UseCaseError.conflict(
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
  assertWritable(actor);
  const { positionId, personId } = parseInput(
    requestServiceAssignmentCommand,
    command,
  );
  await port.inTransaction(async (tx) => {
    const position = requireFound(await tx.loadPosition(positionId));
    requireAllowed(actor.allowed(position.target));
    const requestedAt = port.now();
    if (position.state !== "OPEN" || position.startsAt <= requestedAt)
      throw UseCaseError.conflict(
        "Die Position ist nicht mehr zur Anfrage offen.",
      );
    const email = requireFound(await tx.findCandidateEmail(position, personId));
    const reminderAt = new Date(+requestedAt + hours(await tx.reminderHours()));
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
