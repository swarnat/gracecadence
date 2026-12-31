import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import {
  wikiCreateAreaCommand,
  wikiDeleteAreaCommand,
  wikiUpdateAreaCommand,
  type WikiCreateAreaCommand,
  type WikiDeleteAreaCommand,
  type WikiUpdateAreaCommand,
} from "@gemeinde/contracts/wiki";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import { areaRights, type WikiActor, type WikiGroup } from "./capabilities.js";

export type StoredArea = {
  id: string;
  revision: number;
  group: WikiGroup | null;
  categories: { id: string }[];
};
type Categories = WikiCreateAreaCommand["input"]["categories"];
/** Reads and writes of one transaction. */
export interface AreaTransaction {
  loadGroup(id: string): Promise<WikiGroup | null>;
  loadArea(id: string): Promise<StoredArea | null>;
  createArea(name: string, groupId: string | null): Promise<{ id: string }>;
  /** Renames the area and raises its revision. */
  renameArea(id: string, name: string): Promise<void>;
  /** Replaces the categories in this order; pages keep those that stay. */
  setCategories(areaId: string, categories: Categories): Promise<void>;
  hasPages(areaId: string): Promise<boolean>;
  removeArea(id: string): Promise<void>;
}
interface AreaWrites {
  inTransaction<T>(work: (tx: AreaTransaction) => Promise<T>): Promise<T>;
}

export const done = { ok: true } as const;

/** Loads an area to change; people without access learn nothing of it. */
export async function editableArea(
  actor: WikiActor,
  id: string,
  tx: Pick<AreaTransaction, "loadArea">,
) {
  const area = requireFound(await tx.loadArea(id));
  const { read, edit } = areaRights(actor, area.group);
  if (!read) throw UseCaseError.notFound();
  requireAllowed(edit);
  return area;
}

export function createArea(
  actor: WikiActor,
  command: WikiCreateAreaCommand,
  port: AreaWrites,
) {
  const {
    input: { name, groupId, categories },
  } = parseInput(wikiCreateAreaCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const group = groupId ? requireFound(await tx.loadGroup(groupId)) : null;
    requireAllowed(areaRights(actor, group).edit);
    if (group && !isRunningParishGroup(group))
      throw UseCaseError.invalid(
        "Für diese Gruppe lässt sich kein Bereich anlegen.",
      );
    if (categories.some(({ id }) => id)) throw UseCaseError.invalid();
    const area = await tx.createArea(name, groupId);
    await tx.setCategories(area.id, categories);
    return area;
  });
}

export function updateArea(
  actor: WikiActor,
  command: WikiUpdateAreaCommand,
  port: AreaWrites,
) {
  const { areaId, input } = parseInput(wikiUpdateAreaCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const area = await editableArea(actor, areaId, tx);
    assertRevision(area.revision, input.revision);
    const known = new Set(area.categories.map(({ id }) => id));
    if (input.categories.some(({ id }) => id && !known.has(id)))
      throw UseCaseError.invalid("Diese Kategorie gibt es hier nicht mehr.");
    await tx.renameArea(areaId, input.name);
    await tx.setCategories(areaId, input.categories);
    return done;
  });
}

export function deleteArea(
  actor: WikiActor,
  command: WikiDeleteAreaCommand,
  port: AreaWrites,
) {
  const { areaId } = parseInput(wikiDeleteAreaCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await editableArea(actor, areaId, tx);
    if (await tx.hasPages(areaId))
      throw UseCaseError.conflict(
        "Der Bereich hat noch Seiten. Lösche sie zuerst.",
      );
    await tx.removeArea(areaId);
    return done;
  });
}
