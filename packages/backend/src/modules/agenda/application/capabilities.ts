import type { Principal } from "@gemeinde/foundation";

type AgendaTarget = { eventGroupId: string; campusId: string };
type AgendaPermission =
  | "settings.manage"
  | "agenda.read"
  | "agenda.edit"
  | "agenda.assign"
  | "song.assign";
type AgendaPrincipal = Principal<AgendaPermission, AgendaTarget>;

const readPermissions: readonly AgendaPermission[] = [
  "agenda.read",
  "agenda.edit",
  "agenda.assign",
  "song.assign",
];

/** Any agenda permission for the event, or settings management, opens the agenda. */
export function canReadAgenda(
  principal: AgendaPrincipal,
  target: AgendaTarget,
) {
  return (
    principal.allows("settings.manage") ||
    readPermissions.some((permission) => principal.allows(permission, target))
  );
}

/** What a person may do with the agenda of one event. */
export function agendaCapabilities(
  principal: AgendaPrincipal,
  target: AgendaTarget,
) {
  const may = (permission: AgendaPermission) =>
    principal.allows("settings.manage") || principal.allows(permission, target);
  return {
    canRead: canReadAgenda(principal, target),
    canEdit: may("agenda.edit"),
    canAssign: may("agenda.assign"),
    canChooseSongs: may("song.assign"),
  };
}
