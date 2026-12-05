import {
  saveAgendaCommand,
  type SaveAgendaCommand,
} from "@gemeinde/contracts/agenda";
import { UseCaseError } from "@gemeinde/foundation";
import {
  agendaChanges,
  referenceChanges,
  resolveAgendaItems,
  type AgendaItem,
} from "../domain/agenda.js";

export type AgendaWriteState = {
  revision: number;
  items: AgendaItem[];
  campusId: string;
  canRead: boolean;
  canEdit: boolean;
  canAssign: boolean;
  canChooseSongs: boolean;
};

export interface AgendaWriteTransaction {
  load(eventId: string): Promise<AgendaWriteState | null>;
  countAssignableServices(ids: string[], campusId: string): Promise<number>;
  countAssignableTeams(ids: string[], campusId: string): Promise<number>;
  countVisiblePeople(ids: string[]): Promise<number>;
  countSongs(ids: string[]): Promise<number>;
  validArrangement(songId: string, id: string): Promise<boolean>;
  save(
    eventId: string,
    data: { revision: number; items: AgendaItem[] },
  ): Promise<void>;
}

export interface AgendaWritePort {
  inTransaction<T>(
    work: (transaction: AgendaWriteTransaction) => Promise<T>,
  ): Promise<T>;
}

export async function saveAgenda(
  command: SaveAgendaCommand,
  actor: { simulation: boolean },
  port: AgendaWritePort,
) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
  const parsed = saveAgendaCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { eventId, input } = parsed.data;

  await port.inTransaction(async (tx) => {
    const current = await tx.load(eventId);
    if (!current)
      throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
    if (!current.canRead)
      throw new UseCaseError(
        "forbidden",
        "Für diesen Ablaufplan fehlt die Berechtigung.",
      );
    if (!(current.canEdit || current.canAssign || current.canChooseSongs))
      throw new UseCaseError(
        "forbidden",
        "Für Änderungen an diesem Ablaufplan fehlt die Berechtigung.",
      );
    if (current.revision !== input.revision)
      throw new UseCaseError(
        "conflict",
        "Der Ablaufplan wurde inzwischen geändert. Lade ihn erneut.",
      );

    const items = resolveAgendaItems(current.items, input.items);
    const changes = agendaChanges(current.items, items);
    if (
      (!current.canEdit && changes.schedule) ||
      (!current.canAssign && changes.assignments) ||
      (!current.canChooseSongs && changes.songs)
    )
      throw new UseCaseError(
        "forbidden",
        "Für diese Änderung am Ablaufplan fehlt die Berechtigung.",
      );

    const { services, teams, people, songs } = referenceChanges(
      current.items,
      items,
    );
    const [validServices, validTeams] = await Promise.all([
      services.length
        ? tx.countAssignableServices(services, current.campusId)
        : 0,
      teams.length ? tx.countAssignableTeams(teams, current.campusId) : 0,
    ]);
    if (validServices !== services.length || validTeams !== teams.length)
      throw new UseCaseError(
        "invalid",
        "Wähle einen aktiven Dienst oder ein aktives Team für den Standort der Veranstaltung.",
      );
    if (
      people.length &&
      (await tx.countVisiblePeople(people)) !== people.length
    )
      throw new UseCaseError(
        "invalid",
        "Wähle eine sichtbare, aktive Person aus der Kartei.",
      );
    if (songs.length && (await tx.countSongs(songs)) !== songs.length)
      throw new UseCaseError(
        "invalid",
        "Ein ausgewähltes Lied ist nicht mehr vorhanden.",
      );

    const saved = new Map(current.items.map(({ id, song }) => [id, song]));
    for (const { id, song } of items) {
      if (!song?.arrangementId) continue;
      const previous = saved.get(id);
      if (
        previous?.id === song.id &&
        previous.arrangementId === song.arrangementId
      )
        continue;
      if (!(await tx.validArrangement(song.id, song.arrangementId)))
        throw new UseCaseError(
          "invalid",
          "Wähle ein verfügbares Arrangement für dieses Lied.",
        );
    }

    await tx.save(eventId, { items, revision: input.revision + 1 });
  });
}
