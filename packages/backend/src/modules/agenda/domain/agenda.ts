import { UseCaseError } from "@gemeinde/foundation";

export type AgendaItem = {
  id: string;
  title: string;
  duration: number;
  notes: string;
  tasks: { title: string; personId: string | null }[];
  song: {
    id: string;
    arrangement: string;
    arrangementId?: string | null;
    key: string;
  } | null;
  serviceId?: string | null;
  teamId?: string | null;
};

/**
 * A requested service or team. An omitted value keeps the saved one unless
 * the item now names the other kind of responsibility.
 */
function responsible(
  requested: string | null | undefined,
  other: string | null | undefined,
  saved: string | null | undefined,
) {
  if (requested !== undefined) return requested;
  if (other) return null;
  return saved ?? null;
}

export function resolveAgendaItems(
  previous: AgendaItem[],
  requested: AgendaItem[],
) {
  const byId = new Map(previous.map((item) => [item.id, item]));
  const ids = new Set<string>();
  return requested.map((item) => {
    if (ids.has(item.id))
      throw UseCaseError.invalid("Programmpunkte müssen eindeutige IDs haben.");
    ids.add(item.id);
    if (
      !Number.isInteger(item.duration) ||
      item.duration < 0 ||
      item.duration > 720
    )
      throw UseCaseError.invalid(
        "Die Dauer muss zwischen 0 und 720 Minuten liegen.",
      );

    const saved = byId.get(item.id);
    const serviceId = responsible(
      item.serviceId,
      item.teamId,
      saved?.serviceId,
    );
    const teamId = responsible(item.teamId, item.serviceId, saved?.teamId);
    if (serviceId && teamId)
      throw UseCaseError.invalid("Wähle einen Dienst oder ein Team.");
    const song =
      item.song &&
      item.song.arrangementId === undefined &&
      saved?.song?.id === item.song.id &&
      saved.song.arrangementId
        ? { ...item.song, arrangementId: saved.song.arrangementId }
        : item.song;
    return { ...item, song, serviceId, teamId };
  });
}

export function agendaChanges(before: AgendaItem[], after: AgendaItem[]) {
  const schedule = (items: AgendaItem[]) =>
    items.map(({ id, title, duration, notes }) => ({
      id,
      title,
      duration,
      notes,
    }));
  const changes = (pick: (item: AgendaItem) => unknown) => {
    const values = (items: AgendaItem[]) =>
      items
        .map((item) => [item.id, pick(item)] as const)
        .filter(([, value]) => value !== null)
        .sort(([left], [right]) => left.localeCompare(right));
    return JSON.stringify(values(before)) !== JSON.stringify(values(after));
  };
  return {
    schedule:
      JSON.stringify(schedule(before)) !== JSON.stringify(schedule(after)),
    assignments: changes(({ tasks, serviceId, teamId }) =>
      tasks.length || serviceId || teamId
        ? { tasks, serviceId: serviceId ?? null, teamId: teamId ?? null }
        : null,
    ),
    songs: changes((item) => item.song),
  };
}

export function referenceChanges(before: AgendaItem[], after: AgendaItem[]) {
  const existing = new Map(before.map((item) => [item.id, item]));
  const unique = (items: (string | undefined | null)[]) => [
    ...new Set(items.filter((item): item is string => !!item)),
  ];
  const people = (items: AgendaItem[]) =>
    unique(items.flatMap((item) => item.tasks.map((task) => task.personId)));
  const previouslyAssigned = new Set(people(before));
  return {
    services: unique(
      after
        .filter((item) => item.serviceId !== existing.get(item.id)?.serviceId)
        .map((item) => item.serviceId),
    ),
    teams: unique(
      after
        .filter((item) => item.teamId !== existing.get(item.id)?.teamId)
        .map((item) => item.teamId),
    ),
    people: people(after).filter(
      (personId) => !previouslyAssigned.has(personId),
    ),
    songs: unique(after.map((item) => item.song?.id)),
  };
}
