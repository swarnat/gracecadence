import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import { richText, richTextPlain } from "@gemeinde/contracts/rich-text";
import type { WikiDatabase } from "./ports";

/** Keeps the pages for their readers, but no longer who wrote them. */
export const createWikiErasure = (db: WikiDatabase) => (personIds: string[]) =>
  db.joinOwnedWrite("wiki", async ({ wikiVersion }) => {
    await wikiVersion.updateMany({
      where: { authorId: { in: personIds } },
      data: { authorId: null },
    });
  });

export const createWikiDisclosure =
  (db: WikiDatabase): DisclosureOf<"wikiVersions"> =>
  async (personIds) => {
    const versions = await db.readOwned("wiki", ({ wikiVersion }) =>
      wikiVersion.findMany({
        where: { authorId: { in: personIds } },
        include: { page: { select: { area: { select: { name: true } } } } },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      }),
    );
    return {
      wikiVersions: versions.map(({ page, title, text, createdAt }) => ({
        area: page.area.name,
        title,
        text: richTextPlain(richText.parse(text)),
        createdAt: createdAt.toISOString(),
      })),
    };
  };
