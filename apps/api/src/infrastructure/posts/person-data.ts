import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import { richText, richTextPlain } from "@gemeinde/contracts/rich-text";
import type { PostDatabase } from "./ports";

/** Keeps the posts for the group, but no longer who wrote them. */
export const createPostErasure = (db: PostDatabase) => (personIds: string[]) =>
  db.joinOwnedWrite("posts", async ({ post }) => {
    await post.updateMany({
      where: { authorId: { in: personIds } },
      data: { authorId: null },
    });
  });

export const createPostDisclosure =
  (db: PostDatabase): DisclosureOf<"posts"> =>
  async (personIds) => {
    const posts = await db.readOwned("posts", ({ post }) =>
      post.findMany({
        where: { authorId: { in: personIds } },
        include: { group: { select: { name: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      }),
    );
    return {
      posts: posts.map(
        ({ group, title, text, state, createdAt, publishedAt }) => ({
          group: group.name,
          title,
          text: richTextPlain(richText.parse(text)),
          postState: state,
          createdAt: createdAt.toISOString(),
          publishedAt: publishedAt?.toISOString() ?? null,
        }),
      ),
    };
  };
