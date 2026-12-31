import type {
  AreaTransaction,
  NewVersion,
  PageTransaction,
} from "@gemeinde/backend/wiki";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import { richText, richTextPlain } from "@gemeinde/contracts/rich-text";
import type { Tx, WikiPorts } from "./ports";
import { wikiRecords } from "./records";

/** Adds a version; the caller shows it on the page. */
const storeVersion = (
  tx: Tx,
  pageId: string,
  authorId: string,
  { number, title, text, restoredFrom }: NewVersion,
) =>
  tx.wikiVersion.create({
    data: { pageId, number, title, text, restoredFrom, authorId },
  });

async function setImages(tx: Tx, pageId: string, imageIds: readonly string[]) {
  const present = await tx.wikiPageImage.findMany({ where: { pageId } });
  await tx.wikiPageImage.deleteMany({
    where: { pageId, imageId: { notIn: [...imageIds] } },
  });
  for (const imageId of imageIds)
    if (!present.some((image) => image.imageId === imageId))
      await tx.wikiPageImage.create({ data: { pageId, imageId } });
}

type Records = ReturnType<typeof wikiRecords>;

const areaWrites = (tx: Tx, records: Records): AreaTransaction => ({
  loadGroup: async (id) => (await records.groups({ id }))[0] ?? null,
  loadArea: async (id) => (await records.areas({ id }))[0] ?? null,
  createArea: (name, groupId) =>
    tx.wikiArea.create({ data: { name, groupId }, select: { id: true } }),
  async renameArea(id, name) {
    await tx.wikiArea.update({
      where: { id },
      data: { name, revision: { increment: 1 } },
    });
  },
  async setCategories(areaId, categories) {
    const kept = categories.flatMap(({ id }) => id ?? []);
    const removed = { areaId, id: { notIn: kept } };
    await tx.wikiPage.updateMany({
      where: { category: removed },
      data: { categoryId: null },
    });
    await tx.wikiCategory.deleteMany({ where: removed });
    for (const [position, { id, name }] of categories.entries())
      if (id)
        await tx.wikiCategory.update({
          where: { id },
          data: { name, position },
        });
      else await tx.wikiCategory.create({ data: { areaId, name, position } });
  },
  hasPages: async (areaId) =>
    !!(await tx.wikiPage.findFirst({
      where: { areaId },
      select: { id: true },
    })),
  async removeArea(id) {
    await tx.wikiCategory.deleteMany({ where: { areaId: id } });
    await tx.wikiArea.delete({ where: { id } });
  },
});

const pageWrites = (
  tx: Tx,
  actor: AccountActor,
): Omit<PageTransaction, "loadArea"> => ({
  loadPage: (id) =>
    tx.wikiPage.findUnique({
      where: { id },
      select: { areaId: true, revision: true },
    }),
  async loadVersion(pageId, number) {
    const version = await tx.wikiVersion.findUnique({
      where: { pageId_number: { pageId, number } },
      select: { title: true, text: true },
    });
    return version && { ...version, text: richText.parse(version.text) };
  },
  async imagesOf(groupId, imageIds) {
    const images = await tx.image.findMany({
      where: { groupId, id: { in: imageIds } },
      select: { id: true },
    });
    return images.map(({ id }) => id);
  },
  async createPage(areaId, categoryId, version) {
    const { number, title, text, imageIds } = version;
    const { id } = await tx.wikiPage.create({
      data: {
        areaId,
        categoryId,
        title,
        text,
        plain: richTextPlain(text),
        revision: number,
      },
      select: { id: true },
    });
    await storeVersion(tx, id, actor.personId, version);
    await setImages(tx, id, imageIds);
    return { id };
  },
  async addVersion(pageId, version, categoryId) {
    const { number, title, text, imageIds } = version;
    const { createdAt } = await storeVersion(
      tx,
      pageId,
      actor.personId,
      version,
    );
    await tx.wikiPage.update({
      where: { id: pageId },
      data: {
        title,
        text,
        plain: richTextPlain(text),
        categoryId,
        revision: number,
        editedAt: createdAt,
      },
    });
    await setImages(tx, pageId, imageIds);
  },
  async removeVersionsBefore(pageId, number) {
    await tx.wikiVersion.deleteMany({
      where: { pageId, number: { lt: number } },
    });
  },
  async removePage(pageId) {
    await tx.wikiPageImage.deleteMany({ where: { pageId } });
    await tx.wikiVersion.deleteMany({ where: { pageId } });
    await tx.wikiPage.delete({ where: { id: pageId } });
  },
});

export const wikiWrites = (
  tx: Tx,
  ports: WikiPorts,
  actor: AccountActor,
): AreaTransaction & PageTransaction => ({
  ...areaWrites(tx, wikiRecords(tx, ports, actor)),
  ...pageWrites(tx, actor),
});
