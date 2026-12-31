import type {
  NotificationCategory,
  NotificationSubject,
} from "@gemeinde/contracts/notifications";

export type StoredNotification = {
  id: string;
  category: NotificationCategory;
  subjectId: string;
  createdAt: Date;
  readAt: Date | null;
};
export interface SubjectReads {
  /** Those of the records that the person may see now. */
  describe(
    category: NotificationCategory,
    personId: string,
    subjectIds: readonly string[],
  ): Promise<NotificationSubject[]>;
}

/** Joins notifications with what the person may see; the others drop out. */
export async function withSubjects<Item extends StoredNotification>(
  personId: string,
  stored: readonly Item[],
  reads: SubjectReads,
) {
  const wanted = new Map<NotificationCategory, string[]>();
  for (const { category, subjectId } of stored)
    wanted.set(category, [...(wanted.get(category) ?? []), subjectId]);
  const found = new Map<string, NotificationSubject>();
  for (const [category, subjectIds] of wanted)
    for (const subject of await reads.describe(category, personId, subjectIds))
      found.set(category + subject.id, subject);
  return stored.flatMap((item) => {
    const subject = found.get(item.category + item.subjectId);
    return subject ? [{ ...item, subject }] : [];
  });
}
