import { addDays, berlinDay, berlinTime, formatToday } from "./date";
import type { PublicEvent, ScreenView } from "./types";

/** As many events as fit on a screen that people read while walking by. */
const eventsPerPage = 4;

type ScreenStep =
  | { key: string; events: PublicEvent[]; image?: undefined }
  | { key: string; image: string; events?: undefined };

/** A canceled event stays for its day, others go when they are over. */
const isShown = ({ canceled, endsAt }: PublicEvent, now: Date) =>
  canceled
    ? berlinDay(endsAt) >= berlinDay(now)
    : new Date(endsAt).getTime() > now.getTime();

/**
 * What the screen shows in turn: the events in pages, then each announcement
 * whose image is loaded. The clock counts, not the last answer of the server,
 * so the screen stays right overnight and without a network.
 */
export function screenSteps(
  view: ScreenView,
  images: ReadonlyMap<string, string>,
  now: Date,
): ScreenStep[] {
  const events = view.events.filter((event) => isShown(event, now));
  const pages = Array.from(
    { length: Math.ceil(events.length / eventsPerPage) },
    (_, page) => ({
      key: "events-" + page,
      events: events.slice(page * eventsPerPage, (page + 1) * eventsPerPage),
    }),
  );
  const today = berlinDay(now);
  const pictures = view.announcements.flatMap(({ id, deleteOn }) => {
    const image = images.get(id);
    return image && deleteOn >= today ? [{ key: id, image }] : [];
  });
  const steps = [...pages, ...pictures];
  return steps.length ? steps : [{ key: "empty", events: [] }];
}

/** When an event is, as people in front of the screen would say it. */
export function screenTime(
  { startsAt, endsAt }: PublicEvent,
  now: Date,
  t: (key: string, values?: Record<string, string>) => string,
) {
  const today = berlinDay(now);
  const day = berlinDay(startsAt);
  const end = berlinDay(endsAt);
  if (day < today && end >= today)
    return t("screens.until", {
      day:
        end === today
          ? `${t("screens.today")}, ${berlinTime(endsAt)}`
          : formatToday(new Date(endsAt)),
    });
  const names: Record<string, string> = {
    [today]: t("screens.today"),
    [addDays(today, 1)]: t("screens.tomorrow"),
  };
  const name = names[day] ?? formatToday(new Date(startsAt));
  return name + ", " + berlinTime(startsAt);
}
