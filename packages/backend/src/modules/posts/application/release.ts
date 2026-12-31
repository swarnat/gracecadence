import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import type { Clock } from "@gemeinde/foundation";
import type { PostTransaction, StoredPost } from "./posts.js";

export interface ReleaseTransaction extends Pick<
  PostTransaction,
  "loadPost" | "change"
> {
  /** Tells the members who may read the post now, except its author. */
  notifyReaders(post: StoredPost, version: number): Promise<void>;
}

/**
 * Publishes a scheduled post once its time has come and tells the readers of a
 * published one. Repeating it changes nothing. An early call for a post that
 * was moved to a later time does nothing either; that time has its own call.
 */
export function releasePost(
  postId: string,
  port: Clock & {
    inTransaction<T>(work: (tx: ReleaseTransaction) => Promise<T>): Promise<T>;
  },
) {
  return port.inTransaction(async (tx) => {
    const post = await tx.loadPost(postId);
    if (post?.state === "PUBLISHED") {
      await tx.notifyReaders(post, post.notices);
      return;
    }
    if (post?.state !== "SCHEDULED") return;
    const { publishAt } = post;
    if (!publishAt || publishAt > port.now()) return;
    if (!isRunningParishGroup(post.group)) {
      await tx.change(postId, { state: "DRAFT", publishAt: null });
      return;
    }
    const notices = post.notices + 1;
    await tx.change(postId, {
      state: "PUBLISHED",
      publishedAt: publishAt,
      publishAt: null,
      notices,
    });
    await tx.notifyReaders(post, notices);
  });
}
