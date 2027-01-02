import {
  groupsGetPublicationQuery,
  groupsGetPublicQuery,
  groupsListPublicQuery,
  groupsUpdatePublicationCommand,
  isOfferGroup,
  type GroupPublication,
  type GroupPublicationInput,
  type GroupsGetPublicationQuery,
  type GroupsGetPublicQuery,
  type GroupsListPublicQuery,
  type GroupsUpdatePublicationCommand,
  type PublicGroup,
} from "@gemeinde/contracts/group-publication";
import {
  isParishGroup,
  type GroupInput,
  type GroupTypeInput,
} from "@gemeinde/contracts/groups";
import type { ImageUse } from "@gemeinde/contracts/images";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
  type Principal,
} from "@gemeinde/foundation";

type PublisherActor = Principal<
  "public.publish" | "registration.publish",
  { groupIds: string[]; campusId: string | null }
>;
type PublishableGroup = {
  id: string;
  campusId: string | null;
  purpose: GroupTypeInput["purpose"];
};
export type StoredPublication = PublishableGroup & {
  state: GroupInput["state"];
  publication: GroupPublication;
};
export interface GroupPublicationStore {
  /** With empty texts and revision 0 until somebody saves them. */
  load(groupId: string): Promise<StoredPublication | null>;
  ownsImage(groupId: string, imageId: string): Promise<boolean>;
  /** Whether the actor is or sees the person and the person has an account. */
  mayBeContact(personId: string): Promise<boolean>;
  save(groupId: string, input: GroupPublicationInput): Promise<void>;
}

/** Whether the actor decides what the public sees of the group. */
function mayPublish(
  actor: PublisherActor,
  { id, campusId, purpose }: PublishableGroup,
) {
  return (
    isParishGroup({ purpose }) &&
    actor.allows(
      isOfferGroup({ purpose }) ? "registration.publish" : "public.publish",
      { groupIds: [id], campusId },
    )
  );
}

function assertText(
  group: StoredPublication,
  { published, description, meetingTimes }: GroupPublicationInput,
) {
  if (isOfferGroup(group) && (published || description || meetingTimes))
    throw UseCaseError.invalid(
      "Ein Angebot veröffentlichst du mit seiner eigenen Beschreibung.",
    );
  if (published && group.state !== "ACTIVE")
    throw UseCaseError.invalid("Veröffentlichen kannst du nur aktive Gruppen.");
}

export async function updateGroupPublication(
  actor: PublisherActor,
  command: GroupsUpdatePublicationCommand,
  port: {
    inTransaction<T>(
      work: (store: GroupPublicationStore) => Promise<T>,
    ): Promise<T>;
  },
) {
  const { groupId, input } = parseInput(
    groupsUpdatePublicationCommand,
    command,
  );
  assertWritable(actor);
  return port.inTransaction(async (store) => {
    const group = requireFound(await store.load(groupId));
    requireAllowed(mayPublish(actor, group));
    const { revision, image, contact } = group.publication;
    assertRevision(revision, input.revision);
    assertText(group, input);
    if (
      input.image &&
      input.image.id !== image?.id &&
      !(await store.ownsImage(groupId, input.image.id))
    )
      throw UseCaseError.invalid(
        "Wähle ein Bild aus dem Bilderordner der Gruppe.",
      );
    if (
      input.contact &&
      input.contact.personId !== contact?.person.id &&
      !(await store.mayBeContact(input.contact.personId))
    )
      throw UseCaseError.invalid(
        "Kontaktperson kann nur sein, wer ein Konto hat.",
      );
    await store.save(groupId, input);
    return { ok: true } as const;
  });
}

export async function getGroupPublication(
  actor: PublisherActor,
  query: GroupsGetPublicationQuery,
  port: Pick<GroupPublicationStore, "load">,
) {
  const { groupId } = parseInput(groupsGetPublicationQuery, query);
  const group = requireFound(await port.load(groupId));
  requireAllowed(mayPublish(actor, group));
  // An offer has no text here; one from before it became an offer would stop
  // every later change.
  return isOfferGroup(group)
    ? {
        ...group.publication,
        published: false,
        description: "",
        meetingTimes: "",
      }
    : group.publication;
}

interface PublicGroupPort {
  /** Published groups that are active, by name; one with an id. */
  published(filter: { id?: string; take?: number }): Promise<PublicGroup[]>;
}
/** Names each field, so that nothing internal slips in. */
const publicFields = (group: PublicGroup): PublicGroup => ({
  id: group.id,
  name: group.name,
  type: group.type,
  description: group.description,
  meetingTimes: group.meetingTimes,
  campus: group.campus,
  image: group.image,
  contact: group.contact,
});

export async function listPublicGroups(
  query: GroupsListPublicQuery,
  port: PublicGroupPort,
) {
  const { filter } = parseInput(groupsListPublicQuery, query);
  return (await port.published({ take: filter.limit })).map(publicFields);
}

export async function getPublicGroup(
  query: GroupsGetPublicQuery,
  port: PublicGroupPort,
) {
  const { groupId } = parseInput(groupsGetPublicQuery, query);
  const [group] = await port.published({ id: groupId });
  return publicFields(requireFound(group));
}

/** Groups and offers with a title image, for the image folder. */
export const titleImageUses = (
  actor: PublisherActor,
  groups: (PublishableGroup & { name: string; visible: boolean })[],
): ImageUse[] =>
  groups.map(({ visible, ...group }) => ({
    kind: "group",
    id: group.id,
    title: group.name,
    locked: visible && !mayPublish(actor, group),
  }));
