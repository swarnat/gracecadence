import {
  listServiceCategories,
  listSelectableServices,
  serviceCapabilities,
} from "@gemeinde/backend/service-planning";
import type { Prisma } from "@prisma/client";
import { groupWhere, principal, type Actor } from "../../access";
import type { Database, DatabaseReadClient } from "../../database";
import { activeEvents } from "../../event-view";
import { serviceForCampus } from "../../service-planning-store";
import {
  listPersonalServices,
  type ReadableWikiAreas,
  previewPersonalService,
} from "./assignment-workflow";
import { assignmentCandidates } from "./candidates";
import type { UseCaseInput } from "../use-case-input";

type Read = DatabaseReadClient;

function services(read: Read, where: Prisma.ServiceWhereInput) {
  return read.service.findMany({
    where,
    include: { category: true },
    orderBy: [{ category: { name: "asc" } }, { name: "asc" }],
  });
}

function listCategories(
  read: Read,
  actor: Actor,
  query: UseCaseInput<typeof listServiceCategories>,
) {
  return listServiceCategories(
    query,
    serviceCapabilities(principal(actor)).canManage(),
    () => read.serviceCategory.findMany({ orderBy: { name: "asc" } }),
  );
}

async function loadEvent(read: Read, actor: Actor, id: string) {
  const event = await read.event.findFirst({
    where: { id, ...activeEvents },
    select: { eventGroupId: true, eventGroup: { select: { campusId: true } } },
  });
  if (!event) return null;
  const target = {
    eventGroupId: event.eventGroupId,
    campusId: event.eventGroup.campusId,
  };
  return {
    ...target,
    canAssign: serviceCapabilities(principal(actor)).canAssign(target),
  };
}

function listServices(
  read: Read,
  actor: Actor,
  query: UseCaseInput<typeof listSelectableServices>,
) {
  return listSelectableServices(query, {
    loadEvent: (id) => loadEvent(read, actor, id),
    listForCampus: (campusId) => services(read, serviceForCampus(campusId)),
    listManageable: () =>
      services(read, {
        archivedAt: null,
        category: { archivedAt: null },
        team: groupWhere(actor, "service.manage"),
      }),
  });
}

export function createServicePlanningQueries(
  db: Database,
  readableAreas: ReadableWikiAreas,
) {
  const read = db.readClient("service-planning");
  return {
    listCategories: (
      actor: Actor,
      query: UseCaseInput<typeof listServiceCategories>,
    ) => listCategories(read, actor, query),
    listServices: (
      actor: Actor,
      query: UseCaseInput<typeof listSelectableServices>,
    ) => listServices(read, actor, query),
    candidates: (
      actor: Actor,
      query: Parameters<typeof assignmentCandidates>[2],
    ) => assignmentCandidates(read, actor, query),
    mine: (actor: Actor, query: Parameters<typeof listPersonalServices>[2]) =>
      listPersonalServices({ db, readableAreas }, actor, query),
    /** The service behind a mailed link; the caller limits the attempts. */
    previewLink: (query: Parameters<typeof previewPersonalService>[1]) =>
      previewPersonalService(db, query),
  };
}
export type ServicePlanningQueries = ReturnType<
  typeof createServicePlanningQueries
>;
