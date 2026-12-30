import { UseCaseError } from "@gemeinde/foundation";

type Kind = "SPOUSE" | "PARENT" | "CHILD";
const inverse = { SPOUSE: "SPOUSE", PARENT: "CHILD", CHILD: "PARENT" } as const;
type Person = { id: string; archivedAt: Date | null };

export function relationshipKey(
  source: Person,
  related: Person,
  requested: Kind,
) {
  if (source.archivedAt || related.archivedAt || source.id === related.id)
    throw UseCaseError.invalid("Diese Beziehung ist ungültig.");
  const kind = requested === "CHILD" ? "PARENT" : requested;
  const reverse =
    requested === "CHILD" || (kind === "SPOUSE" && source.id > related.id);
  return {
    sourceId: reverse ? related.id : source.id,
    targetId: reverse ? source.id : related.id,
    kind,
  };
}

/** The stored relationship as seen from one of the two people. */
export const relationshipOf = <Label extends { id: string }>(
  link: { source: Label; target: Label; kind: Kind },
  isViewer: (id: string) => boolean,
): { person: Label; kind: Kind } =>
  isViewer(link.source.id)
    ? { person: link.target, kind: link.kind }
    : { person: link.source, kind: inverse[link.kind] };
