import { agendaItems } from "@gemeinde/contracts/agenda";
import { agendaCapabilities } from "@gemeinde/backend/agenda";
import type { Prisma } from "@prisma/client";
import { principal, type Actor } from "../../access";
import { activeEvents } from "../../event-view";

export type AgendaReadDb = {
  event: Pick<Prisma.TransactionClient["event"], "findFirst">;
};

export async function loadAgendaAccess(
  db: AgendaReadDb,
  actor: Actor,
  id: string,
) {
  const event = await db.event.findFirst({
    where: { id, ...activeEvents },
    include: {
      agenda: true,
      appointment: { include: { venue: true } },
      eventGroup: true,
    },
  });
  if (!event) return null;
  const campusId = event.eventGroup.campusId;
  const target = { eventGroupId: event.eventGroupId, campusId };
  const capabilities = agendaCapabilities(principal(actor), target);
  return {
    event,
    campusId,
    revision: event.agenda?.revision ?? 0,
    items: capabilities.canRead
      ? agendaItems.parse(event.agenda?.items ?? [])
      : [],
    ...capabilities,
  };
}
