import {
  saveAgendaCommand,
  type SaveAgendaCommand,
} from "@gemeinde/contracts/agenda";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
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

/** Checks read, edit and revision before any change is resolved. */
function assertEditable(current: AgendaWriteState, revision: number) {
  requireAllowed(
    current.canRead,
    "Für diesen Ablaufplan fehlt die Berechtigung.",
  );
  requireAllowed(
    current.canEdit || current.canAssign || current.canChooseSongs,
    "Für Änderungen an diesem Ablaufplan fehlt die Berechtigung.",
  );
  if (current.revision !== revision)
    throw UseCaseError.conflict(
      "Der Ablaufplan wurde inzwischen geändert. Lade ihn erneut.",
    );
}

/** Each kind of change needs its own capability. */
function assertChangesAllowed(
  current: AgendaWriteState,
  changes: ReturnType<typeof agendaChanges>,
) {
  requireAllowed(
    (current.canEdit || !changes.schedule) &&
      (current.canAssign || !changes.assignments) &&
      (current.canChooseSongs || !changes.songs),
    "Für diese Änderung am Ablaufplan fehlt die Berechtigung.",
  );
}

async function assertReferences(
  tx: AgendaWriteTransaction,
  current: AgendaWriteState,
  items: AgendaItem[],
) {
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
    throw UseCaseError.invalid(
      "Wähle einen aktiven Dienst oder ein aktives Team für den Standort der Veranstaltung.",
    );
  if (people.length && (await tx.countVisiblePeople(people)) !== people.length)
    throw UseCaseError.invalid(
      "Wähle eine sichtbare, aktive Person aus der Kartei.",
    );
  if (songs.length && (await tx.countSongs(songs)) !== songs.length)
    throw UseCaseError.invalid(
      "Ein ausgewähltes Lied ist nicht mehr vorhanden.",
    );
}

/** Checks arrangements that are new or changed against their song. */
async function assertArrangements(
  tx: AgendaWriteTransaction,
  current: AgendaWriteState,
  items: AgendaItem[],
) {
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
      throw UseCaseError.invalid(
        "Wähle ein verfügbares Arrangement für dieses Lied.",
      );
  }
}

export async function saveAgenda(
  command: SaveAgendaCommand,
  actor: { simulation: boolean },
  port: AgendaWritePort,
) {
  assertWritable(actor);
  const { eventId, input } = parseInput(saveAgendaCommand, command);

  await port.inTransaction(async (tx) => {
    const current = requireFound(await tx.load(eventId));
    assertEditable(current, input.revision);
    const items = resolveAgendaItems(current.items, input.items);
    assertChangesAllowed(current, agendaChanges(current.items, items));
    await assertReferences(tx, current, items);
    await assertArrangements(tx, current, items);
    await tx.save(eventId, { items, revision: input.revision + 1 });
  });
}
