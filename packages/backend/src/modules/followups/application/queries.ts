import {
  followUpsListQuery,
  type FollowUp,
  type FollowUpList,
  type FollowUpsListQuery,
} from "@gemeinde/contracts/followups";
import type { NotificationSubject } from "@gemeinde/contracts/notifications";
import type { PersonLabel } from "@gemeinde/contracts/people";
import { pageWindow, parseInput, slicePage } from "@gemeinde/foundation";
import { followUpRights, type FollowUpActor } from "./capabilities.js";
import type { StoredFollowUp } from "./followups.js";

const pageSize = 25;

export type ListedFollowUp = Omit<StoredFollowUp, "notices"> &
  Pick<FollowUp, "title" | "note" | "result" | "person" | "responsible"> & {
    createdAt: Date;
    contact: NonNullable<FollowUp["contact"]>;
  };
interface FollowUpReads {
  /** Those of the filter that the actor may read. */
  list(
    filter: FollowUpsListQuery["filter"],
    window: ReturnType<typeof pageWindow>,
  ): Promise<ListedFollowUp[]>;
  /** People who may be the same, by the id of the person. */
  possibleDuplicates(personIds: string[]): Promise<Map<string, PersonLabel[]>>;
}

export async function listFollowUps(
  actor: FollowUpActor,
  query: FollowUpsListQuery,
  port: FollowUpReads,
): Promise<FollowUpList> {
  const { filter } = parseInput(followUpsListQuery, query);
  const { items, hasMore } = slicePage(
    await port.list(filter, pageWindow((filter.page - 1) * pageSize, pageSize)),
    pageSize,
  );
  const duplicates = await port.possibleDuplicates(
    items.flatMap(({ source, completedAt, person }) =>
      source === "CONTACT" && !completedAt ? [person.id] : [],
    ),
  );
  return {
    hasMore,
    followUps: items.map((item) => {
      const rights = followUpRights(actor, item);
      const { id, title, note, dueOn, revision, source, result } = item;
      const { person, responsible, completedAt } = item;
      return {
        id,
        title,
        note,
        dueOn,
        revision,
        source,
        result,
        person,
        responsible,
        createdAt: item.createdAt.toISOString(),
        completedAt: completedAt?.toISOString() ?? null,
        personVisible: rights.person,
        contact: rights.contact ? item.contact : null,
        possibleDuplicates: duplicates.get(item.person.id) ?? [],
        canEdit: rights.edit && !completedAt,
        canManage: rights.manage,
      };
    }),
  };
}

/** What a notification says; it never names the person. */
export const followUpSubjects = (
  followUps: readonly {
    id: string;
    title: string;
    dueOn: string;
    responsible: object | null;
  }[],
): NotificationSubject[] =>
  followUps.map(({ id, title, dueOn, responsible }) => ({
    id,
    title,
    detail: "Aufgabe bis " + dueOn.split("-").reverse().join("."),
    path: responsible ? "/aufgaben" : "/aufgaben?ansicht=offen",
  }));
