import { z } from "zod";
import { isEmptyRichText, richText } from "./rich-text.js";
import { id, instant, name, revision } from "./scalars.js";

const maxCategories = 50;

const named = z.object({ id, name });
const pageNumber = z.coerce.number().int().min(1).max(10_000).default(1);
/** Counts the saved versions of a page, starting with 1. */
const versionNumber = z.number().int().min(1);

const categories = z
  .object({
    /** Empty for a new category. */
    id: id.optional(),
    name,
  })
  .array()
  .max(maxCategories)
  .refine(
    (list) =>
      new Set(list.map((category) => category.name.toLowerCase())).size ===
      list.length,
    "Jede Kategorie braucht einen eigenen Namen.",
  );

export const wikiAreaInput = z.object({
  name,
  /** In the order in which readers see them. */
  categories,
});
export const wikiAreaCreateInput = wikiAreaInput.extend({
  /** Null for an area that everybody with an account reads. */
  groupId: id.nullable(),
});
export const wikiAreaUpdateInput = wikiAreaInput.extend({ revision });
export const wikiArea = z.object({
  id,
  name,
  revision,
  group: named.nullable(),
  categories: named.array(),
  /** Number of pages. */
  pages: z.number().int(),
  canEdit: z.boolean(),
});

export const wikiPageInput = z.object({
  title: name,
  categoryId: id.nullable(),
  /** Its images come from the image folder of the group. */
  text: richText.refine(
    (text) => !isEmptyRichText(text),
    "Schreibe einen Text oder füge ein Bild ein.",
  ),
});
export const wikiPageCreateInput = wikiPageInput.extend({ areaId: id });
export const wikiPageUpdateInput = wikiPageInput.extend({ revision });
export const wikiRestoreInput = z.object({
  revision,
  /** The version whose contents come back. */
  number: versionNumber,
});
export const wikiPage = z.object({
  id,
  title: name,
  text: richText,
  /** Number of the present version. */
  revision,
  area: z.object({ id, name, groupId: id.nullable() }),
  category: named.nullable(),
  editedAt: instant,
  /** Who saved the present version; null once the person was deleted. */
  author: z.string().nullable(),
  canEdit: z.boolean(),
});
export const wikiPagesFilter = z.object({
  areaId: id.optional(),
  search: z.string().trim().max(100).optional(),
  page: pageNumber,
});
export const wikiPageList = z.object({
  pages: z
    .object({
      id,
      title: name,
      area: named,
      category: named.nullable(),
      editedAt: instant,
      /** Words around the match of a search. */
      excerpt: z.string().nullable(),
    })
    .array(),
  hasMore: z.boolean(),
});
/** Areas for everybody and those of the group. */
export const wikiOptionsFilter = z.object({ groupId: id });
/** A page or a group to choose. */
export const wikiOption = z.object({ id, name: z.string() });

export const wikiVersionsFilter = z.object({ page: pageNumber });
export const wikiVersion = z.object({
  number: versionNumber,
  title: name,
  createdAt: instant,
  author: z.string().nullable(),
  /** The version that this one brought back. */
  restoredFrom: versionNumber.nullable(),
});
export const wikiVersionList = z.object({
  versions: wikiVersion.array(),
  hasMore: z.boolean(),
});
export const wikiVersionParams = z.object({
  id,
  number: z.coerce.number().int().min(1),
});
export const wikiVersionDetail = wikiVersion.extend({
  text: richText,
  /** What the page looked like before; null for the oldest version. */
  previous: z.object({ title: name, text: richText }).nullable(),
});
/**
 * Opens an area for a group or for everybody. Needs `wiki.edit` for the group,
 * or globally for an area without a group. Fails with `invalid` for ended
 * groups and for user groups. One transaction.
 */
export const wikiCreateAreaCommand = z.object({
  name: z.literal("wiki.create-area.v1"),
  input: wikiAreaCreateInput,
});
/**
 * Renames an area and replaces its categories. Pages of a removed category
 * stay without one. Needs `wiki.edit` for the area. Fails with `not_found` for
 * areas the actor may not read, with `invalid` for categories of other areas
 * and with `conflict` for an outdated revision. One transaction.
 */
export const wikiUpdateAreaCommand = z.object({
  name: z.literal("wiki.update-area.v1"),
  areaId: id,
  input: wikiAreaUpdateInput,
});
/**
 * Deletes an area without pages. Needs `wiki.edit` for it. Fails with
 * `not_found` and with `conflict` while it has pages. One transaction.
 */
export const wikiDeleteAreaCommand = z.object({
  name: z.literal("wiki.delete-area.v1"),
  areaId: id,
});
/**
 * Writes a page with its first version. Needs `wiki.edit` for the area. Fails
 * with `not_found` for areas the actor may not read, and with `invalid` for
 * categories of other areas and images outside the folder of the group. One
 * transaction.
 */
export const wikiCreatePageCommand = z.object({
  name: z.literal("wiki.create-page.v1"),
  input: wikiPageCreateInput,
});
/**
 * Changes a page. Every saving adds a version, the earlier ones stay. Rights
 * and errors as for `wiki.create-page.v1`, and `conflict` for an outdated
 * revision. One transaction.
 */
export const wikiUpdatePageCommand = z.object({
  name: z.literal("wiki.update-page.v1"),
  pageId: id,
  input: wikiPageUpdateInput,
});
/**
 * Brings the title and text of an earlier version back as a new version. The
 * category stays. Images that were deleted since leave a gap. Needs
 * `wiki.edit` for the area. Fails with `not_found`, and with `conflict` for an
 * outdated revision or the present version. One transaction.
 */
export const wikiRestorePageCommand = z.object({
  name: z.literal("wiki.restore-page.v1"),
  pageId: id,
  input: wikiRestoreInput,
});
/**
 * Deletes all versions but the present one for good, with their copies in the
 * audit log. For contents that must not be kept, such as personal data. Needs
 * `wiki.edit` for the area. Fails with `not_found`. One transaction.
 */
export const wikiDeleteHistoryCommand = z.object({
  name: z.literal("wiki.delete-history.v1"),
  pageId: id,
});
/**
 * Deletes a page with all versions for good, with their copies in the audit
 * log. Services lose their link to it. Needs `wiki.edit` for the area. Fails
 * with `not_found`. One transaction.
 */
export const wikiDeletePageCommand = z.object({
  name: z.literal("wiki.delete-page.v1"),
  pageId: id,
});

/**
 * The areas the reader may see, by name: those without a group, those of
 * groups they are an active member of and those they hold `wiki.read` or
 * `wiki.edit` for.
 */
export const wikiListAreasQuery = z.object({
  name: z.literal("wiki.list-areas.v1"),
});
/** Running groups that the actor may open an area for, by name. */
export const wikiListGroupsQuery = z.object({
  name: z.literal("wiki.list-groups.v1"),
});
/**
 * The readable pages of one or all areas. With a search term the best matches
 * come first. Fails with `not_found` for an area the reader may not see.
 */
export const wikiListPagesQuery = z.object({
  name: z.literal("wiki.list-pages.v1"),
  filter: wikiPagesFilter,
});
/**
 * Pages that all members of a group can read, for whoever links to one. Lists
 * only those the actor may read as well.
 */
export const wikiListOptionsQuery = z.object({
  name: z.literal("wiki.list-options.v1"),
  filter: wikiOptionsFilter,
});
/** Reads a page. Fails with `not_found` outside of the readable areas. */
export const wikiGetPageQuery = z.object({
  name: z.literal("wiki.get-page.v1"),
  pageId: id,
});
/**
 * The versions of a page, the latest first. Needs `wiki.edit` for the area,
 * because they hold what was removed on purpose.
 */
export const wikiListVersionsQuery = z.object({
  name: z.literal("wiki.list-versions.v1"),
  pageId: id,
  filter: wikiVersionsFilter,
});
/** One version and the one before it. Rights as for the list. */
export const wikiGetVersionQuery = z.object({
  name: z.literal("wiki.get-version.v1"),
  pageId: id,
  number: versionNumber,
});

export type WikiArea = z.infer<typeof wikiArea>;
export type WikiPage = z.infer<typeof wikiPage>;
export type WikiPageInput = z.infer<typeof wikiPageInput>;
export type WikiPageList = z.infer<typeof wikiPageList>;
export type WikiOption = z.infer<typeof wikiOption>;
export type WikiVersionList = z.infer<typeof wikiVersionList>;
export type WikiVersionDetail = z.infer<typeof wikiVersionDetail>;
export type WikiCreateAreaCommand = z.infer<typeof wikiCreateAreaCommand>;
export type WikiUpdateAreaCommand = z.infer<typeof wikiUpdateAreaCommand>;
export type WikiDeleteAreaCommand = z.infer<typeof wikiDeleteAreaCommand>;
export type WikiCreatePageCommand = z.infer<typeof wikiCreatePageCommand>;
export type WikiUpdatePageCommand = z.infer<typeof wikiUpdatePageCommand>;
export type WikiRestorePageCommand = z.infer<typeof wikiRestorePageCommand>;
export type WikiDeleteHistoryCommand = z.infer<typeof wikiDeleteHistoryCommand>;
export type WikiDeletePageCommand = z.infer<typeof wikiDeletePageCommand>;
export type WikiListPagesQuery = z.infer<typeof wikiListPagesQuery>;
export type WikiListOptionsQuery = z.infer<typeof wikiListOptionsQuery>;
export type WikiGetPageQuery = z.infer<typeof wikiGetPageQuery>;
export type WikiListVersionsQuery = z.infer<typeof wikiListVersionsQuery>;
export type WikiGetVersionQuery = z.infer<typeof wikiGetVersionQuery>;
