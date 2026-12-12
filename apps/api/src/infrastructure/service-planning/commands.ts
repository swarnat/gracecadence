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
} from "@gemeinde/backend/service-planning";
import type { Prisma, ServiceCategory } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import { activeEvents, eventTarget } from "../../event-view";
import { groupTarget } from "@gemeinde/backend/groups";
import type { Mail } from "../../mail";
import type { PersonalServiceUpdates } from "../../personal-service-updates";
import { digest, serviceResponseToken } from "../../primitives";
import { verifyWriteActor } from "../../security";
import type { ServicePlanningCommands } from "../../service-planning-command";
import {
  candidateFilter,
  findAssignablePosition,
  serviceForCampus,
} from "../../service-planning-store";

import { cancelAssignments } from "./event-assignment-reconciliation";
import { executeAssignmentAnswer } from "./assignment-workflow";
import { serviceRequestMessage } from "./service-request-mail";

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
  mail: Mail,
  appSecret: string,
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
          digest: digest(serviceResponseToken(appSecret, id)),
        },
      });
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

export function createServicePlanningCommands(
  db: Database,
  auth: Auth,
  access: Access,
  mail: Mail,
  config: AppConfig,
  updates: PersonalServiceUpdates,
): ServicePlanningCommands {
  function port<Tx>(
    actor: Actor,
    transaction: (tx: Prisma.TransactionClient) => Tx,
  ) {
    return {
      inTransaction<T>(work: (tx: Tx) => Promise<T>) {
        return db.writeOwned(
          "service-planning",
          actor.personId,
          (tx) => work(transaction(tx)),
          verifyWriteActor(auth, access, actor),
        );
      },
      now: () => new Date(),
    };
  }
  const assignActor = (actor: Actor) => ({
    simulation: actor.simulation,
    allowed: (target: ReturnType<typeof eventTarget>) =>
      allows(actor.rights, "service.assign", target),
  });
  return {
    changeCategory: (actor, command) =>
      changeServiceCategory<ServiceCategory>(
        command,
        {
          simulation: actor.simulation,
          canManage: allows(actor.rights, "service.manage"),
        },
        port(actor, categories),
      ),
    async answerMine(actor, command) {
      const { personId, entry } = await executeAssignmentAnswer(
        db,
        command,
        actor,
        verifyWriteActor(auth, access, actor),
      );
      db.afterCommit(() => updates.publish(new Set([personId])));
      return entry;
    },
    async answerLink(command) {
      const { personId, entry } = await executeAssignmentAnswer(
        db,
        command,
        undefined,
      );
      db.afterCommit(() => updates.publish(new Set([personId])));
      return entry;
    },
    changeService: (actor, command) =>
      changeService<Service>(
        command,
        {
          simulation: actor.simulation,
          allowed: (team) =>
            allows(actor.rights, "service.manage", groupTarget(team)),
        },
        port(actor, catalog),
      ),
    setDemand: (actor, command) =>
      setServiceDemand(command, assignActor(actor), port(actor, demand)),
    async withdrawAssignment(actor, command) {
      const people = await withdrawServiceAssignment(
        command,
        assignActor(actor),
        port(actor, (tx) => ({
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
            cancelAssignments(tx, mail, { id }, now),
        })),
      );
      db.afterCommit(() => updates.publish(new Set(people)));
      return { ok: true };
    },
    async requestAssignment(actor, command) {
      const result = await requestServiceAssignment<RequestPosition>(
        command,
        assignActor(actor),
        port(actor, (tx) => requests(tx, mail, config.env.APP_SECRET)),
      );
      db.afterCommit(() => updates.publish(new Set([command.personId])));
      return result;
    },
  };
}
