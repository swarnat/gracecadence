import { UseCaseError } from "@gemeinde/foundation";

export type DemandPosition = {
  id: string;
  number: number;
  state: string;
  archivedAt: Date | null;
};

export function planDemand(positions: DemandPosition[], count: number) {
  const active = positions.filter((position) => !position.archivedAt);
  const change = count - active.length;
  const archive: string[] = [];
  const restore: string[] = [];
  const create: number[] = [];
  if (change < 0) {
    const open = active
      .filter((position) => position.state === "OPEN")
      .reverse();
    if (open.length < -change)
      throw new UseCaseError(
        "conflict",
        "Die Anzahl kann nur um offene Positionen reduziert werden.",
      );
    archive.push(...open.slice(0, -change).map(({ id }) => id));
  }
  const archived = positions.filter((position) => position.archivedAt);
  for (let offset = 0; offset < change; offset++) {
    const reusable = archived[offset];
    if (reusable) restore.push(reusable.id);
    else create.push((positions.at(-1)?.number ?? 0) + offset + 1);
  }
  return { archive, restore, create };
}
