import { z } from "zod";
import { personLabel } from "./people.js";
import { arrangementView, songQuery, songSummary } from "./songs.js";
import { id, instant, name, longText, revision } from "./scalars.js";

const minuteMillis = 60_000;

/**
 * Start and end of each agenda item, chained from the event start by the
 * item durations in minutes. Web and server show the same times.
 */
export function agendaTimeline(
  start: Date | string,
  items: readonly { duration: number }[],
) {
  let elapsed = +new Date(start);
  return items.map(({ duration }) => {
    const startsAt = new Date(elapsed).toISOString();
    elapsed += duration * minuteMillis;
    return { startsAt, endsAt: new Date(elapsed).toISOString() };
  });
}

/** Most program items in an agenda or an agenda template. */
export const agendaItemLimit = 100;
export const agendaTask = z.object({ title: name, personId: id.nullable() });
export const agendaSong = z.object({
  id,
  arrangement: z.string().trim().max(150),
  arrangementId: id.nullable().optional(),
  key: z.string().trim().max(30),
});
export const agendaItem = z
  .object({
    id,
    title: name,
    duration: z.number().int().min(0).max(720),
    notes: longText,
    tasks: agendaTask.array().max(20),
    song: agendaSong.nullable(),
    serviceId: id.nullable().optional(),
    teamId: id.nullable().optional(),
  })
  .refine(
    (item) => !(item.serviceId && item.teamId),
    "Wähle einen Dienst oder ein Team.",
  );
export const agendaItems = agendaItem
  .array()
  .max(agendaItemLimit)
  .refine(
    (items) => new Set(items.map((item) => item.id)).size === items.length,
    "Programmpunkte müssen eindeutige IDs haben.",
  );
export const agendaTemplate = z
  .object({
    title: agendaItem.shape.title,
    duration: agendaItem.shape.duration,
    notes: agendaItem.shape.notes,
    teamId: id.nullable(),
  })
  .array()
  .max(agendaItemLimit);
export type AgendaTemplate = z.infer<typeof agendaTemplate>;

export const agendaInput = z.object({ revision, items: agendaItems });
export const saveAgendaCommand = z.object({
  name: z.literal("agenda.save.v1"),
  eventId: id,
  input: agendaInput,
});
export type SaveAgendaCommand = z.infer<typeof saveAgendaCommand>;

export const agendaGetQuery = z.object({
  name: z.literal("agenda.get.v1"),
  eventId: id,
});
export const agendaSearchSongsQuery = z.object({
  name: z.literal("agenda.search-songs.v1"),
  eventId: id,
  filter: songQuery,
});
export const agendaGetLinkedSongQuery = z.object({
  name: z.literal("agenda.get-linked-song.v1"),
  eventId: id,
  songId: id,
});
export const agendaListMyTasksQuery = z.object({
  name: z.literal("agenda.list-my-tasks.v1"),
});
export const agendaQueries = z.discriminatedUnion("name", [
  agendaGetQuery,
  agendaSearchSongsQuery,
  agendaGetLinkedSongQuery,
  agendaListMyTasksQuery,
]);
export type AgendaQuery = z.infer<typeof agendaQueries>;

export const reassignAgendaPersonCommand = z.object({
  name: z.literal("agenda.reassign-person.v1"),
  fromPersonId: id,
  /** Null leaves the tasks without a person. */
  toPersonId: id.nullable(),
});
export type ReassignAgendaPersonCommand = z.infer<
  typeof reassignAgendaPersonCommand
>;

export type AgendaChangeTask = {
  personId: string;
  title: string;
  email: string | null;
};
export type AgendaChangeTasks = (
  eventId: string,
) => Promise<AgendaChangeTask[]>;

export const agendaArrangementQueries = {
  list: z.object({
    name: z.literal("agenda.list-arrangements.v1"),
    eventId: id,
    songId: id,
  }),
  songBeamer: z.object({
    name: z.literal("agenda.download-arrangement-songbeamer.v1"),
    eventId: id,
    arrangementId: id,
  }),
  score: z.object({
    name: z.literal("agenda.download-arrangement-score.v1"),
    eventId: id,
    arrangementId: id,
  }),
};
export const exportSongBeamerQuery = z.object({
  name: z.literal("agenda.export-songbeamer.v1"),
  eventId: id,
});

/** Agenda of one event with everything the editor needs to choose from. */
export const agendaResult = agendaInput.extend({
  template: agendaTemplate,
  blocks: agendaTemplate,
  event: z.object({
    title: name,
    startsAt: instant,
    endsAt: instant,
    venue: z.string(),
    group: name,
  }),
  canEdit: z.boolean(),
  canAssign: z.boolean(),
  canChooseSongs: z.boolean(),
  people: personLabel.array(),
  teams: z.object({ id, name, selectable: z.boolean() }).array(),
  services: z.object({ id, name, teamId: id, selectable: z.boolean() }).array(),
  songs: songSummary.pick({ id: true, title: true }).array(),
  arrangements: arrangementView.array(),
});

export const personalAgendaTask = z.object({
  eventId: id,
  eventTitle: name,
  point: name,
  title: name,
  startsAt: instant,
  venue: z.string(),
  canOpen: z.boolean(),
});
