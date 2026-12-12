import {
  songReadPermissions,
  songWritePermissions,
} from "@gemeinde/contracts/songs";
import type { Principal } from "@gemeinde/foundation";

/** What a person may do with songs: read them, or import and edit them. */
export type SongActor = {
  simulation: boolean;
  canRead: boolean;
  canEdit: boolean;
};
type SongPermission = (typeof songReadPermissions)[number];

/** Song capabilities: reading is enough for search and lyrics, writing imports and edits. */
export function songActor(principal: Principal<SongPermission>): SongActor {
  return {
    simulation: principal.simulation,
    canRead: songReadPermissions.some((p) => principal.allows(p)),
    canEdit: songWritePermissions.some((p) => principal.allows(p)),
  };
}
