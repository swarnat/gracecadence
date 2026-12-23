import type { AnnouncementItem } from "./types";

/**
 * The announcements chosen for the video after loading the list. New ones are
 * chosen unless today is already their deletion day; for known ones the
 * choice of the user stays.
 */
export function selectAnnouncements(
  items: readonly AnnouncementItem[],
  previous: { known: ReadonlySet<string>; chosen: ReadonlySet<string> },
  today: string,
) {
  const chosen = items.filter(({ id, deleteOn }) =>
    previous.known.has(id) ? previous.chosen.has(id) : deleteOn > today,
  );
  return {
    known: new Set(items.map(({ id }) => id)),
    chosen: new Set(chosen.map(({ id }) => id)),
  };
}
