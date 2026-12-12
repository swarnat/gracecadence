import {
  listServiceCategories,
  listSelectableServices,
  serviceCapabilities,
} from "@gemeinde/backend/service-planning";
import type { Prisma } from "@prisma/client";
import { groupWhere, principal, type Actor } from "../../access";
import type { Database, DatabaseReadClient } from "../../database";
import { activeEvents } from "../../event-view";
import type { ServicePlanningQueries } from "../../service-planning-query";
import { serviceForCampus } from "../../service-planning-store";
import {
  listPersonalServices,
  previewPersonalService,
} from "./assignment-workflow";
import { assignmentCandidates } from "./candidates";

type Read = DatabaseReadClient;

function services(read: Read, where: Prisma.ServiceWhereInput) {
  return read.service.findMany({
    where,
    include: { category: true },
    orderBy: [{ category: { name: "asc" } }, { name: "asc" }],
  });
}

function listCategories(read: Read, actor: Actor) {
  return listServiceCategories(
    { name: "service-categories.list.v1" },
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

function listServices(read: Read, actor: Actor, eventId?: string) {
  return listSelectableServices(
    { name: "services.list-selectable.v1", eventId },
    {
      loadEvent: (id) => loadEvent(read, actor, id),
      listForCampus: (campusId) => services(read, serviceForCampus(campusId)),
      listManageable: () =>
        services(read, {
          archivedAt: null,
          category: { archivedAt: null },
          team: groupWhere(actor, "service.manage"),
        }),
    },
  );
}

export function createServicePlanningQueries(
  db: Database,
): ServicePlanningQueries {
  const read = db.readClient("service-planning");
  return {
    listCategories: (actor) => listCategories(read, actor),
    listServices: (actor, eventId) => listServices(read, actor, eventId),
    candidates: (actor, positionId) =>
      assignmentCandidates(read, actor, positionId),
    mine: (actor) => listPersonalServices(db, actor),
    previewLink: (token) => previewPersonalService(db, token),
  };
}
