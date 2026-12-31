import { richTextImages, type RichText } from "@gemeinde/contracts/rich-text";
import {
  wikiCreatePageCommand,
  wikiDeleteHistoryCommand,
  wikiDeletePageCommand,
  wikiRestorePageCommand,
  wikiUpdatePageCommand,
  type WikiCreatePageCommand,
  type WikiDeleteHistoryCommand,
  type WikiDeletePageCommand,
  type WikiPageInput,
  type WikiRestorePageCommand,
  type WikiUpdatePageCommand,
} from "@gemeinde/contracts/wiki";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  done,
  editableArea,
  type AreaTransaction,
  type StoredArea,
} from "./areas.js";
import type { WikiActor } from "./capabilities.js";

type Contents = { title: string; text: RichText };
/** A version to store, with the ids of the images that its readers may see. */
export type NewVersion = Contents & {
  number: number;
  imageIds: string[];
  restoredFrom?: number;
};
/** Reads and writes of one transaction. */
export interface PageTransaction extends Pick<AreaTransaction, "loadArea"> {
  loadPage(id: string): Promise<{ areaId: string; revision: number } | null>;
  loadVersion(pageId: string, number: number): Promise<Contents | null>;
  /** Those of the images that lie in the folder of the group. */
  imagesOf(groupId: string, ids: string[]): Promise<string[]>;
  createPage(
    areaId: string,
    categoryId: string | null,
    version: NewVersion,
  ): Promise<{ id: string }>;
  /** Adds the version and shows it. Without a category the present one stays. */
  addVersion(
    pageId: string,
    version: NewVersion,
    categoryId?: string | null,
  ): Promise<void>;
  /** Deletes the versions before the number for good. */
  removeVersionsBefore(pageId: string, number: number): Promise<void>;
  /** Deletes the page with all versions for good. */
  removePage(pageId: string): Promise<void>;
}
interface PageWrites {
  inTransaction<T>(work: (tx: PageTransaction) => Promise<T>): Promise<T>;
}

/** Images of the text that exist in the folder of the group. */
const presentImages = async (
  tx: PageTransaction,
  { group }: StoredArea,
  text: RichText,
) => (group ? tx.imagesOf(group.id, richTextImages(text)) : []);

/** Checks what somebody wrote; category and images belong to the area. */
async function contentFor(
  tx: PageTransaction,
  area: StoredArea,
  { title, text, categoryId }: WikiPageInput,
) {
  if (categoryId && !area.categories.some(({ id }) => id === categoryId))
    throw UseCaseError.invalid("Diese Kategorie gibt es hier nicht mehr.");
  const imageIds = await presentImages(tx, area, text);
  if (imageIds.length !== richTextImages(text).length)
    throw UseCaseError.invalid(
      "Ein Bild wurde gelöscht oder gehört nicht zur Gruppe des Bereichs. Entferne es aus dem Text.",
    );
  return { title, text, imageIds };
}

async function editablePage(
  actor: WikiActor,
  pageId: string,
  tx: PageTransaction,
) {
  const page = requireFound(await tx.loadPage(pageId));
  return { ...page, area: await editableArea(actor, page.areaId, tx) };
}

export function createPage(
  actor: WikiActor,
  command: WikiCreatePageCommand,
  port: PageWrites,
) {
  const { input } = parseInput(wikiCreatePageCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const area = await editableArea(actor, input.areaId, tx);
    const content = await contentFor(tx, area, input);
    return tx.createPage(area.id, input.categoryId, { ...content, number: 1 });
  });
}

export function updatePage(
  actor: WikiActor,
  command: WikiUpdatePageCommand,
  port: PageWrites,
) {
  const { pageId, input } = parseInput(wikiUpdatePageCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { area, revision } = await editablePage(actor, pageId, tx);
    assertRevision(revision, input.revision);
    const content = await contentFor(tx, area, input);
    const version = { ...content, number: revision + 1 };
    await tx.addVersion(pageId, version, input.categoryId);
    return done;
  });
}

export function restorePage(
  actor: WikiActor,
  command: WikiRestorePageCommand,
  port: PageWrites,
) {
  const {
    pageId,
    input: { number, ...input },
  } = parseInput(wikiRestorePageCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { area, revision } = await editablePage(actor, pageId, tx);
    assertRevision(revision, input.revision);
    if (number === revision)
      throw UseCaseError.conflict("Diese Fassung ist schon die aktuelle.");
    const content = requireFound(await tx.loadVersion(pageId, number));
    await tx.addVersion(pageId, {
      ...content,
      number: revision + 1,
      // Deleted images must not keep the text from coming back.
      imageIds: await presentImages(tx, area, content.text),
      restoredFrom: number,
    });
    return done;
  });
}

export function deleteHistory(
  actor: WikiActor,
  command: WikiDeleteHistoryCommand,
  port: PageWrites,
) {
  const { pageId } = parseInput(wikiDeleteHistoryCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { revision } = await editablePage(actor, pageId, tx);
    await tx.removeVersionsBefore(pageId, revision);
    return done;
  });
}

export function deletePage(
  actor: WikiActor,
  command: WikiDeletePageCommand,
  port: PageWrites,
) {
  const { pageId } = parseInput(wikiDeletePageCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await editablePage(actor, pageId, tx);
    await tx.removePage(pageId);
    return done;
  });
}
