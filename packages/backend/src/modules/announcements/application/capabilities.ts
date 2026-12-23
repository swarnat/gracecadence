import type { Principal } from "@gemeinde/foundation";

type AnnouncementPermission = "announcement.manage" | "announcement.download";

/** Managing and downloading are separate rights; either one opens the list. */
export function announcementActor(
  principal: Principal<AnnouncementPermission>,
) {
  const canManage = principal.allows("announcement.manage");
  const canDownload = principal.allows("announcement.download");
  return {
    simulation: principal.simulation,
    canManage,
    canDownload,
    canRead: canManage || canDownload,
  };
}
export type AnnouncementActor = ReturnType<typeof announcementActor>;
