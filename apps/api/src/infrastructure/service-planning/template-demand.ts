import type { EventTemplateInput } from "@gemeinde/contracts/events";
import type { Database } from "../../database";

export function createTemplateDemand(db: Database) {
  return (eventId: string, services: EventTemplateInput["services"]) =>
    db.joinOwnedWrite("service-planning", async (tx) => {
      const event = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        select: { eventGroup: { select: { campusId: true } } },
      });
      const { campusId } = event.eventGroup;
      const active = await tx.service.findMany({
        where: {
          id: { in: services.map(({ serviceId }) => serviceId) },
          archivedAt: null,
          category: { archivedAt: null },
          team: { state: "ACTIVE", OR: [{ campusId }, { campusId: null }] },
        },
        select: { id: true },
      });
      const allowed = new Set(active.map(({ id }) => id));
      for (const { serviceId, count } of services)
        if (allowed.has(serviceId))
          for (let number = 1; number <= count; number++)
            await tx.position.create({ data: { eventId, serviceId, number } });
    });
}
