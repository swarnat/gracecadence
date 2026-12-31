import { randomUUID } from "node:crypto";
import {
  changeService,
  changeServiceCategory,
  type CategoryTransaction,
  requestServiceAssignment,
  withdrawServiceAssignment,
  setServiceDemand,
  type RequestAssignmentTransaction,
  type ServiceCatalogTransaction,
  type ServiceDemandTransaction,
  serviceCapabilities,
} from "@gemeinde/backend/service-planning";
import type { Notifier } from "@gemeinde/contracts/notifications";
import type { Prisma, ServiceCategory } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import { activeEvents, eventTarget } from "../../event-view";
import { groupTarget } from "@gemeinde/backend/groups";
import type { Mail } from "../../mail";
import type { PersonalServiceUpdates } from "../../personal-service-updates";
import { digest, serviceResponseToken } from "../../primitives";
import {
  candidateFilter,
  findAssignablePosition,
  serviceForCampus,
} from "../../service-planning-store";

import { cancelAssignments } from "./event-assignment-reconciliation";
import { executeAssignmentAnswer } from "./assignment-workflow";
import { noticeRequest } from "./service-request-notice";
import { serviceRequestMessage } from "./service-request-mail";
import type { UseCaseInput } from "../use-case-input";
import type { WriteDeps } from "../write-transaction";
import { writePort } from "./write";

const includeCategory = { category: true } as const;
type Service = Prisma.ServiceGetPayload<{ include: typeof includeCategory }>;

function catalog(
  tx: Prisma.TransactionClient,
): ServiceCatalogTransaction<Service> {
  return {
    loadTeam: (id) =>
      tx.group.findFirst({
        where: { id, state: { not: "ARCHIVED" }, type: { purpose: "TEAM" } },
        select: { id: true, campusId: true },
      }),
    async categoryExists(id) {
      return !!(await tx.serviceCategory.findFirst({
        where: { id, archivedAt: null },
        select: { id: true },
      }));
    },
    teamReadsPage: async (teamId, id) =>
      !!(await tx.wikiPage.findFirst({
        where: { id, area: { OR: [{ groupId: null }, { groupId: teamId }] } },
        select: { id: true },
      })),
    async loadExistingTeam(id) {
      const service = await tx.service.findUnique({
        where: { id },
        select: { team: { select: { id: true, campusId: true } } },
      });
      return service?.team ?? null;
    },
    create: (data) => tx.service.create({ data, include: includeCategory }),
    update: (id, data) =>
      tx.service.update({ where: { id }, data, include: includeCategory }),
  };
}

function categories(
  tx: Prisma.TransactionClient,
): CategoryTransaction<ServiceCategory> {
  return {
    create: (name) => tx.serviceCategory.create({ data: { name } }),
    rename: (id, name) =>
      tx.serviceCategory.update({ where: { id }, data: { name } }),
    setArchivedAt: (id, archivedAt) =>
      tx.serviceCategory.update({ where: { id }, data: { archivedAt } }),
    async hasActiveServices(categoryId) {
      return !!(await tx.service.findFirst({
        where: { categoryId, archivedAt: null },
        select: { id: true },
      }));
    },
  };
}

function demand(tx: Prisma.TransactionClient): ServiceDemandTransaction {
  return {
    async loadEvent(id) {
      const event = await tx.event.findFirst({
        where: { id, ...activeEvents },
        select: {
          eventGroupId: true,
          eventGroup: { select: { campusId: true } },
        },
      });
      return (
        event && {
          eventGroupId: event.eventGroupId,
          campusId: event.eventGroup.campusId,
        }
      );
    },
    listPositions: (eventId, serviceId) =>
      tx.position.findMany({
        where: { eventId, serviceId },
        orderBy: { number: "asc" },
      }),
    async serviceAvailable(id, campusId) {
      return !!(await tx.service.findFirst({
        where: { id, ...serviceForCampus(campusId) },
        select: { id: true },
      }));
    },
    async setArchivedAt(id, archivedAt) {
      await tx.position.update({ where: { id }, data: { archivedAt } });
    },
    async createPosition(eventId, serviceId, number) {
      await tx.position.create({ data: { eventId, serviceId, number } });
    },
  };
}

type RequestRow = NonNullable<
  Awaited<ReturnType<typeof findAssignablePosition>>
>;
type RequestPosition = RequestRow & {
  target: ReturnType<typeof eventTarget>;
  startsAt: Date;
};

function requests(
  tx: Prisma.TransactionClient,
  { mail, notifier, config }: CommandDeps,
): RequestAssignmentTransaction<RequestPosition> {
  return {
    async loadPosition(id) {
      const position = await findAssignablePosition(tx, id);
      return (
        position && {
          ...position,
          target: eventTarget(position.event),
          startsAt: position.event.appointment.startsAt,
        }
      );
    },
    async findCandidateEmail(position, id) {
      const person = await tx.person.findFirst({
        where: { id, ...candidateFilter(position) },
        select: { email: true },
      });
      return person?.email ?? null;
    },
    async reminderHours() {
      const settings = await tx.settings.findUnique({
        where: { id: "parish" },
        select: { reminderHours: true },
      });
      return settings?.reminderHours ?? 48;
    },
    async createRequest(data) {
      const id = randomUUID();
      await tx.assignmentAttempt.create({
        data: {
          ...data,
          id,
          digest: digest(serviceResponseToken(config.env.APP_SECRET, id)),
        },
      });
      await noticeRequest(notifier, { id, personId: data.personId });
      return id;
    },
    async markPositionRequested(id) {
      await tx.position.update({ where: { id }, data: { state: "REQUESTED" } });
    },
    async queueRequest(id, email, position) {
      await mail.enqueue(
        "request:" + id,
        serviceRequestMessage(mail, {
          to: email,
          attemptId: id,
          service: position.service.name,
          appointment: position.event.appointment,
          reminder: false,
        }),
        id,
      );
    },
    async queueJob(id, at, task) {
      await mail.scheduleReminder(id, at, task);
    },
  };
}

interface CommandDeps extends WriteDeps {
  readonly mail: Mail;
  readonly config: AppConfig;
  readonly notifier: Notifier;
  readonly updates: PersonalServiceUpdates;
}

/** Tells the personal service pages of these people to reload after commit. */
function publish(deps: CommandDeps, people: Iterable<string>) {
  deps.db.afterCommit(() => deps.updates.publish(new Set(people)));
}

const assignActor = (actor: Actor) => {
  const can = serviceCapabilities(principal(actor));
  return { simulation: actor.simulation, allowed: can.canAssign };
};

function changeCategory(
  deps: CommandDeps,
  actor: Actor,
  command: UseCaseInput<typeof changeServiceCategory>,
) {
  return changeServiceCategory<ServiceCategory>(
    command,
    {
      simulation: actor.simulation,
      canManage: serviceCapabilities(principal(actor)).canManage(),
    },
    writePort(deps, actor, categories),
  );
}

function changeCatalogService(
  deps: CommandDeps,
  actor: Actor,
  command: UseCaseInput<typeof changeService>,
) {
  const can = serviceCapabilities(principal(actor));
  return changeService<Service>(
    command,
    {
      simulation: actor.simulation,
      allowed: (team) => can.canManage(groupTarget(team)),
    },
    writePort(deps, actor, catalog),
  );
}

type AnswerCommand = Parameters<typeof executeAssignmentAnswer>[1];

/** Answers an assignment as the actor or, without one, through the mailed link. */
async function answer(
  deps: CommandDeps,
  actor: Actor | undefined,
  command: AnswerCommand,
) {
  const { personId, entry } = await executeAssignmentAnswer(
    deps,
    command,
    actor,
  );
  publish(deps, [personId]);
  return entry;
}

function withdrawal(deps: CommandDeps, tx: Prisma.TransactionClient) {
  return {
    async target(id: string) {
      const position = await findAssignablePosition(tx, id);
      return (
        position && {
          ...eventTarget(position.event),
          startsAt: position.event.appointment.startsAt,
        }
      );
    },
    cancel: (id: string, now: Date) =>
      cancelAssignments(tx, deps.mail, { id }, now),
  };
}

async function withdrawAssignment(
  deps: CommandDeps,
  actor: Actor,
  command: UseCaseInput<typeof withdrawServiceAssignment>,
) {
  const people = await withdrawServiceAssignment(
    command,
    assignActor(actor),
    writePort(deps, actor, (tx) => withdrawal(deps, tx)),
  );
  publish(deps, people);
  return { ok: true as const };
}

async function requestAssignment(
  deps: CommandDeps,
  actor: Actor,
  command: UseCaseInput<typeof requestServiceAssignment>,
) {
  const result = await requestServiceAssignment<RequestPosition>(
    command,
    assignActor(actor),
    writePort(deps, actor, (tx) => requests(tx, deps)),
  );
  publish(deps, [command.personId]);
  return result;
}

/** Positional parameters, because Nest injects the factory dependencies. */
type CommandInjections = [
  db: Database,
  auth: Auth,
  access: Access,
  mail: Mail,
  config: AppConfig,
  updates: PersonalServiceUpdates,
  notifier: Notifier,
];

export function createServicePlanningCommands(
  ...[db, auth, access, mail, config, updates, notifier]: CommandInjections
) {
  const deps: CommandDeps = {
    db,
    auth,
    access,
    mail,
    config,
    updates,
    notifier,
  };
  return {
    changeCategory: (
      actor: Actor,
      command: UseCaseInput<typeof changeServiceCategory>,
    ) => changeCategory(deps, actor, command),
    answerMine: (actor: Actor, command: AnswerCommand) =>
      answer(deps, actor, command),
    /** Answers through the mailed link; the caller limits the attempts. */
    answerLink: (command: AnswerCommand) => answer(deps, undefined, command),
    changeService: (
      actor: Actor,
      command: UseCaseInput<typeof changeService>,
    ) => changeCatalogService(deps, actor, command),
    setDemand: (actor: Actor, command: UseCaseInput<typeof setServiceDemand>) =>
      setServiceDemand(
        command,
        assignActor(actor),
        writePort(deps, actor, demand),
      ),
    withdrawAssignment: (
      actor: Actor,
      command: UseCaseInput<typeof withdrawServiceAssignment>,
    ) => withdrawAssignment(deps, actor, command),
    requestAssignment: (
      actor: Actor,
      command: UseCaseInput<typeof requestServiceAssignment>,
    ) => requestAssignment(deps, actor, command),
  };
}
export type ServicePlanningCommands = ReturnType<
  typeof createServicePlanningCommands
>;
