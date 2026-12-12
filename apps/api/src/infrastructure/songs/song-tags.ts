import type { Prisma } from "@prisma/client";

type SongTagInput = { name: string; key: string };

/** Finds the tags by their normalized key and creates the missing ones. */
async function resolveTagIds(
  tx: Prisma.TransactionClient,
  tags: readonly SongTagInput[],
) {
  const existing = await tx.songTag.findMany({
    where: { normalizedName: { in: tags.map(({ key }) => key) } },
    select: { id: true, normalizedName: true },
  });
  const ids = new Map(existing.map((tag) => [tag.normalizedName, tag.id]));
  // The audited database adapter has no createMany; at most 30 tags per song.
  for (const tag of tags.filter(({ key }) => !ids.has(key))) {
    const created = await tx.songTag.create({
      data: { name: tag.name, normalizedName: tag.key },
      select: { id: true },
    });
    ids.set(tag.key, created.id);
  }
  return tags.flatMap(({ key }) => ids.get(key) ?? []);
}

/**
 * Makes `tags` the song's active tag assignments. Removed tags are archived,
 * because the database adapter allows no deletes; a tag added again is
 * restored.
 */
export async function replaceSongTags(
  tx: Prisma.TransactionClient,
  songId: string,
  tags: readonly SongTagInput[],
) {
  const tagIds = await resolveTagIds(tx, tags);
  const known = new Set(
    (
      await tx.songTagAssignment.findMany({
        where: { songId },
        select: { tagId: true },
      })
    ).map(({ tagId }) => tagId),
  );
  await tx.songTagAssignment.updateMany({
    where: { songId, tagId: { notIn: tagIds }, archivedAt: null },
    data: { archivedAt: new Date() },
  });
  await tx.songTagAssignment.updateMany({
    where: { songId, tagId: { in: tagIds }, archivedAt: { not: null } },
    data: { archivedAt: null },
  });
  for (const tagId of tagIds.filter((id) => !known.has(id)))
    await tx.songTagAssignment.create({
      data: { songId, tagId },
      select: { id: true },
    });
  return tagIds;
}
