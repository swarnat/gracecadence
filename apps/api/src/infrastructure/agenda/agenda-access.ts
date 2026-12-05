import { agendaPermissions, dto } from "@gemeinde/shared";
import type { Prisma } from "@prisma/client";
import { allows, type Actor } from "../../access";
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
  const manage = allows(actor.rights, "settings.manage");
  const canRead = canReadAgenda(actor, target);
  return {
    event,
    campusId,
    revision: event.agenda?.revision ?? 0,
    items: canRead ? dto.agendaItems.parse(event.agenda?.items ?? []) : [],
    canRead,
    canEdit: manage || allows(actor.rights, "agenda.edit", target),
    canAssign: manage || allows(actor.rights, "agenda.assign", target),
    canChooseSongs: manage || allows(actor.rights, "song.assign", target),
  };
}

export function canReadAgenda(
  actor: Actor,
  target: { eventGroupId: string; campusId: string },
) {
  return (
    allows(actor.rights, "settings.manage") ||
    agendaPermissions.some((right) => allows(actor.rights, right, target))
  );
}
