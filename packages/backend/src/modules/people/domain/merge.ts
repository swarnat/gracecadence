export function transferRelationship<Kind extends string>(
  relation: { sourceId: string; targetId: string; kind: Kind },
  from: string,
  to: string,
) {
  let sourceId = relation.sourceId === from ? to : relation.sourceId;
  let targetId = relation.targetId === from ? to : relation.targetId;
  if (relation.kind === "SPOUSE" && sourceId > targetId)
    [sourceId, targetId] = [targetId, sourceId];
  return sourceId === targetId
    ? null
    : { sourceId, targetId, kind: relation.kind };
}
