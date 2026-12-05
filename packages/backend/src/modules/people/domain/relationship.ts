import { UseCaseError } from "@gemeinde/foundation";

type Kind = "SPOUSE" | "PARENT" | "CHILD";
type Person = { id: string; archivedAt: Date | null };

export function relationshipKey(
  source: Person,
  related: Person,
  requested: Kind,
) {
  if (source.archivedAt || related.archivedAt || source.id === related.id)
    throw new UseCaseError("invalid", "Diese Beziehung ist ungültig.");
  const kind = requested === "CHILD" ? "PARENT" : requested;
  const reverse =
    requested === "CHILD" || (kind === "SPOUSE" && source.id > related.id);
  return {
    sourceId: reverse ? related.id : source.id,
    targetId: reverse ? source.id : related.id,
    kind,
  };
}
