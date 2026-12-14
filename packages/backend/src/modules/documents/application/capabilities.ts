import type { Principal } from "@gemeinde/foundation";

type DocumentPermission = "document.manage" | "settings.manage";

/** Document managers and settings managers may manage and read documents. */
export function documentActor(principal: Principal<DocumentPermission>) {
  return {
    simulation: principal.simulation,
    canManage:
      principal.allows("document.manage") ||
      principal.allows("settings.manage"),
  };
}
