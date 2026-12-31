import type { WikiReads } from "@gemeinde/backend/wiki";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import { richText } from "@gemeinde/contracts/rich-text";
import { Prisma } from "@prisma/client";
import type { Tx, WikiDatabase, WikiPorts } from "./ports";
import { wikiRecords } from "./records";

const versionSelect = {
  number: true,
  title: true,
  createdAt: true,
  restoredFrom: true,
  author: { select: { firstName: true, lastName: true } },
} satisfies Prisma.WikiVersionSelect;

const fullName = (
  person: { firstName: string; lastName: string } | null | undefined,
) => (person ? `${person.firstName} ${person.lastName}` : null);

type Match = Awaited<ReturnType<WikiReads["searchPages"]>>[number];
/** Full-text search with parts of words and typing errors in the title. */
const searchSql = (
  areaIds: string[],
  term: string,
  { offset, limit }: { offset: number; limit: number },
) => {
  const literal = "%" + term.replace(/[\\%_]/g, "\\$&") + "%";
  return Prisma.sql`
    SELECT id, title, "areaId", "categoryId", "editedAt",
           ts_headline('public.german_unaccent'::regconfig, plain, query.terms,
             'StartSel="", StopSel="", MaxWords=30, MinWords=15') AS excerpt
    FROM "WikiPage"
    CROSS JOIN (
      SELECT plainto_tsquery('public.german_unaccent'::regconfig, ${term}) AS terms,
             public.song_search_text(${term}) AS pattern,
             public.song_search_text(${literal}) AS literal
    ) AS query
    WHERE "areaId" = ANY(${areaIds})
      AND ("search" @@ query.terms
        OR public.song_search_text(title || ' ' || plain) LIKE query.literal
        OR public.song_search_text(title) %> query.pattern)
    ORDER BY (public.song_search_text(title) LIKE query.literal) DESC,
             ts_rank_cd("search", query.terms) DESC,
             title, id
    OFFSET ${offset} LIMIT ${limit}
  `;
};

const versionReads = (
  tx: Tx,
): Pick<WikiReads, "listVersions" | "loadVersion"> => ({
  async listVersions(pageId, { offset, limit }) {
    const versions = await tx.wikiVersion.findMany({
      where: { pageId },
      select: versionSelect,
      orderBy: { number: "desc" },
      skip: offset,
      take: limit,
    });
    return versions.map(({ author, ...version }) => ({
      ...version,
      author: fullName(author),
    }));
  },
  async loadVersion(pageId, number) {
    const [version, before] = await tx.wikiVersion.findMany({
      where: { pageId, number: { in: [number, number - 1] } },
      select: { ...versionSelect, text: true },
      orderBy: { number: "desc" },
    });
    if (version?.number !== number) return null;
    const { author, text, ...row } = version;
    return {
      ...row,
      author: fullName(author),
      text: richText.parse(text),
      previous: before
        ? { title: before.title, text: richText.parse(before.text) }
        : null,
    };
  },
});

export function wikiReads(
  tx: Tx,
  db: Pick<WikiDatabase, "rawRead">,
  ports: WikiPorts,
  actor: AccountActor,
): WikiReads {
  const records = wikiRecords(tx, ports, actor);
  return {
    listAreas: () => records.areas(),
    listGroups: () => records.groups(ports.groupsWith(actor, "wiki.edit")),
    listPages: (areaIds, { offset, limit }) =>
      tx.wikiPage.findMany({
        where: { areaId: { in: areaIds } },
        select: {
          id: true,
          title: true,
          areaId: true,
          categoryId: true,
          editedAt: true,
        },
        orderBy: [
          { area: { name: "asc" } },
          { category: { position: "asc" } },
          { title: "asc" },
          { id: "asc" },
        ],
        skip: offset,
        take: limit,
      }),
    searchPages: (areaIds, term, window) =>
      db.rawRead<Match>("wiki", searchSql(areaIds, term, window)),
    async loadPage(id) {
      const page = await tx.wikiPage.findUnique({
        where: { id },
        select: {
          id: true,
          title: true,
          text: true,
          revision: true,
          areaId: true,
          categoryId: true,
          editedAt: true,
          versions: {
            select: { author: versionSelect.author },
            orderBy: { number: "desc" },
            take: 1,
          },
        },
      });
      if (!page) return null;
      const { versions, text, ...row } = page;
      return {
        ...row,
        text: richText.parse(text),
        author: fullName(versions[0]?.author),
      };
    },
    pagesWithImage: (imageId) =>
      tx.wikiPage.findMany({
        where: { images: { some: { imageId } } },
        select: { id: true, title: true, areaId: true },
        orderBy: [{ title: "asc" }, { id: "asc" }],
      }),
    ...versionReads(tx),
  };
}
