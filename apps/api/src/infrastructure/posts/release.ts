import {
  postSubjects,
  releasePost,
  type ReleaseTransaction,
} from "@gemeinde/backend/posts";
import type { NotificationSource } from "@gemeinde/contracts/notifications";
import { systemClock } from "@gemeinde/foundation";
import type { PostDatabase, PostPorts, Tx } from "./ports";
import { store } from "./posts";
import { postRecords } from "./reads";

/** The job reads no memberships of its own. */
const nobody = { personId: "" };

function releases(tx: Tx, ports: PostPorts): ReleaseTransaction {
  return {
    ...store(tx, ports, nobody),
    async notifyReaders({ id, group, roleIds }, version) {
      const { authorId } = await tx.post.findUniqueOrThrow({ where: { id } });
      const members = await tx.membership.findMany({
        where: {
          ...ports.activeMemberships(),
          groupId: group.id,
          ...(roleIds.length && { roleId: { in: roleIds } }),
          ...(authorId && { personId: { not: authorId } }),
        },
        distinct: ["personId"],
        select: { personId: true },
      });
      await ports.notifier.notify({
        category: "POST",
        subjectId: id,
        version,
        personIds: members.map(({ personId }) => personId),
      });
    },
  };
}

/** Publishes a scheduled post at its time and tells the readers. */
export const createPostRelease =
  (db: PostDatabase, ports: PostPorts) => (postId: string) =>
    releasePost(postId, {
      ...systemClock,
      inTransaction: (work) =>
        db.writeOwned("posts", null, (tx) => work(releases(tx, ports))),
    });

export const createPostNotifications = (
  db: PostDatabase,
  ports: Pick<PostPorts, "ownMemberships">,
): NotificationSource => ({
  describe: (personId, postIds) =>
    db.readOwned("posts", async (tx) =>
      postSubjects(
        await postRecords(tx, ports, { personId }).posts({
          id: { in: [...postIds] },
        }),
      ),
    ),
});
