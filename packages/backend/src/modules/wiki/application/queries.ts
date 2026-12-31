import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import type { ImageUse } from "@gemeinde/contracts/images";
import {
  wikiGetPageQuery,
  wikiGetVersionQuery,
  wikiListOptionsQuery,
  wikiListPagesQuery,
  wikiListVersionsQuery,
  type WikiArea,
  type WikiGetPageQuery,
  type WikiGetVersionQuery,
  type WikiListOptionsQuery,
  type WikiListPagesQuery,
  type WikiListVersionsQuery,
  type WikiOption,
  type WikiPage,
  type WikiPageList,
  type WikiVersionDetail,
  type WikiVersionList,
} from "@gemeinde/contracts/wiki";
import {
  pageWindow,
  parseInput,
  requireAllowed,
  requireFound,
  slicePage,
  UseCaseError,
} from "@gemeinde/foundation";
import { areaRights, type WikiActor, type WikiGroup } from "./capabilities.js";

const listPageSize = 50;
const maxOptions = 500;

type Window = ReturnType<typeof pageWindow>;
type Dated<T> = Omit<T, "createdAt"> & { createdAt: Date };
export type ListedArea = Omit<WikiArea, "group" | "canEdit"> & {
  group: WikiGroup | null;
};
export type ListedPage = {
  id: string;
  title: string;
  areaId: string;
  categoryId: string | null;
  editedAt: Date;
  /** Words around the match of a search. */
  excerpt?: string;
};
export type ReadPage = Pick<WikiPage, "id" | "title" | "text" | "revision"> & {
  areaId: string;
  categoryId: string | null;
  editedAt: Date;
  author: string | null;
};
export interface WikiReads {
  /** All areas by name, whoever may read them. */
  listAreas(): Promise<ListedArea[]>;
  /** Groups in reach of the right to edit, by name. */
  listGroups(): Promise<WikiGroup[]>;
  /** Pages by category and title. */
  listPages(areaIds: string[], window: Window): Promise<ListedPage[]>;
  /** Pages with the words, the best matches first. */
  searchPages(
    areaIds: string[],
    term: string,
    window: Window,
  ): Promise<ListedPage[]>;
  loadPage(id: string): Promise<ReadPage | null>;
  /** Pages with the image, whoever may read them. */
  pagesWithImage(
    imageId: string,
  ): Promise<{ id: string; title: string; areaId: string }[]>;
  listVersions(
    pageId: string,
    window: Window,
  ): Promise<Dated<WikiVersionList["versions"][number]>[]>;
  loadVersion(
    pageId: string,
    number: number,
  ): Promise<Dated<WikiVersionDetail> | null>;
}

const readableAreas = async (
  actor: WikiActor,
  port: Pick<WikiReads, "listAreas">,
) =>
  (await port.listAreas()).filter(({ group }) => areaRights(actor, group).read);

const byId = <T extends { id: string }>(items: readonly T[]) =>
  new Map(items.map((item) => [item.id, item]));

export async function listAreas(
  actor: WikiActor,
  port: Pick<WikiReads, "listAreas">,
): Promise<WikiArea[]> {
  return (await readableAreas(actor, port)).map(({ group, ...area }) => ({
    ...area,
    group: group && { id: group.id, name: group.name },
    canEdit: areaRights(actor, group).edit,
  }));
}

export async function listAreaGroups(
  actor: WikiActor,
  port: Pick<WikiReads, "listGroups">,
): Promise<WikiOption[]> {
  return (await port.listGroups())
    .filter(
      (group) => isRunningParishGroup(group) && areaRights(actor, group).edit,
    )
    .map(({ id, name }) => ({ id, name }));
}

export async function listPages(
  actor: WikiActor,
  query: WikiListPagesQuery,
  port: Pick<WikiReads, "listAreas" | "listPages" | "searchPages">,
): Promise<WikiPageList> {
  const {
    filter: { areaId, search, page },
  } = parseInput(wikiListPagesQuery, query);
  const areas = byId(
    (await readableAreas(actor, port)).filter(
      ({ id }) => !areaId || id === areaId,
    ),
  );
  if (areaId && !areas.size) throw UseCaseError.notFound();
  const ids = [...areas.keys()];
  const window = pageWindow((page - 1) * listPageSize, listPageSize);
  const { items, hasMore } = slicePage(
    search
      ? await port.searchPages(ids, search, window)
      : await port.listPages(ids, window),
    listPageSize,
  );
  return {
    pages: items.flatMap(({ areaId: inArea, categoryId, ...item }) => {
      const area = areas.get(inArea);
      if (!area) return [];
      return {
        ...item,
        area: { id: area.id, name: area.name },
        category: area.categories.find(({ id }) => id === categoryId) ?? null,
        editedAt: item.editedAt.toISOString(),
        excerpt: item.excerpt ?? null,
      };
    }),
    hasMore,
  };
}

export async function listPageOptions(
  actor: WikiActor,
  query: WikiListOptionsQuery,
  port: Pick<WikiReads, "listAreas" | "listPages">,
): Promise<WikiOption[]> {
  const {
    filter: { groupId },
  } = parseInput(wikiListOptionsQuery, query);
  const areas = byId(
    (await readableAreas(actor, port)).filter(
      ({ group }) => !group || group.id === groupId,
    ),
  );
  const pages = await port.listPages(
    [...areas.keys()],
    pageWindow(0, maxOptions),
  );
  return pages.slice(0, maxOptions).map(({ id, title, areaId }) => ({
    id,
    name: `${title} (${areas.get(areaId)?.name ?? ""})`,
  }));
}

/** Loads a page with its area; people without access learn nothing of it. */
async function readablePage(
  actor: WikiActor,
  pageId: string,
  port: Pick<WikiReads, "listAreas" | "loadPage">,
) {
  const page = requireFound(await port.loadPage(pageId));
  const area = requireFound(
    byId(await readableAreas(actor, port)).get(page.areaId),
  );
  return { page, area, canEdit: areaRights(actor, area.group).edit };
}

export async function getPage(
  actor: WikiActor,
  query: WikiGetPageQuery,
  port: Pick<WikiReads, "listAreas" | "loadPage">,
): Promise<WikiPage> {
  const { pageId } = parseInput(wikiGetPageQuery, query);
  const { page, area, canEdit } = await readablePage(actor, pageId, port);
  const { areaId, categoryId, editedAt, ...shown } = page;
  return {
    ...shown,
    area: { id: areaId, name: area.name, groupId: area.group?.id ?? null },
    category: area.categories.find(({ id }) => id === categoryId) ?? null,
    editedAt: editedAt.toISOString(),
    canEdit,
  };
}

export async function listVersions(
  actor: WikiActor,
  query: WikiListVersionsQuery,
  port: Pick<WikiReads, "listAreas" | "loadPage" | "listVersions">,
): Promise<WikiVersionList> {
  const {
    pageId,
    filter: { page },
  } = parseInput(wikiListVersionsQuery, query);
  requireAllowed((await readablePage(actor, pageId, port)).canEdit);
  const { items, hasMore } = slicePage(
    await port.listVersions(
      pageId,
      pageWindow((page - 1) * listPageSize, listPageSize),
    ),
    listPageSize,
  );
  return {
    versions: items.map((version) => ({
      ...version,
      createdAt: version.createdAt.toISOString(),
    })),
    hasMore,
  };
}

export async function getVersion(
  actor: WikiActor,
  query: WikiGetVersionQuery,
  port: Pick<WikiReads, "listAreas" | "loadPage" | "loadVersion">,
): Promise<WikiVersionDetail> {
  const { pageId, number } = parseInput(wikiGetVersionQuery, query);
  requireAllowed((await readablePage(actor, pageId, port)).canEdit);
  const version = requireFound(await port.loadVersion(pageId, number));
  return { ...version, createdAt: version.createdAt.toISOString() };
}

type ImagePages = Pick<WikiReads, "listAreas" | "pagesWithImage">;

/** Whether the actor may see an image because of a page. */
export async function readsPageWithImage(
  actor: WikiActor,
  imageId: string,
  port: ImagePages,
) {
  const pages = await port.pagesWithImage(imageId);
  if (!pages.length) return false;
  const areas = byId(await readableAreas(actor, port));
  return pages.some(({ areaId }) => areas.has(areaId));
}

/**
 * The pages with an image, for whoever wants to delete it. Pages that the
 * actor may not read count as well, but keep their title.
 */
export async function pageImageUses(
  actor: WikiActor,
  imageId: string,
  port: ImagePages,
): Promise<ImageUse[]> {
  const pages = await port.pagesWithImage(imageId);
  if (!pages.length) return [];
  const areas = byId(await readableAreas(actor, port));
  return pages.map(({ id, title, areaId }) => {
    const area = areas.get(areaId);
    return {
      kind: "wiki",
      id,
      title: area ? title : "Wiki-Seite",
      locked: !area || !areaRights(actor, area.group).edit,
    };
  });
}
