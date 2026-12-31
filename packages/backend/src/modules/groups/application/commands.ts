import {
  recordMembershipCommand,
  saveGroupCommand,
  saveGroupTypeCommand,
  type GroupInput,
  type GroupTypeInput,
  type MemberInput,
  type RecordMembershipCommand,
  type SaveGroupCommand,
  type SaveGroupTypeCommand,
} from "@gemeinde/contracts/groups";
import {
  assertWritable,
  parseInput,
  requireFound,
  requirePermission,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  membershipDates,
  planMembershipPeriod,
  type MemberPeriod,
} from "../domain/membership.js";

import {
  announcingState,
  type MembershipStateChange,
} from "./state-changes.js";

type Target = { campusId?: string | null; groupIds?: string[] };
type Permission =
  | "group.read"
  | "group.edit"
  | "group.type.manage"
  | "membership.edit"
  | "access.manage";
const groupEdit: Permission = "group.edit";
export type GroupsActor = {
  simulation: boolean;
  allows(permission: Permission, scope?: Target): boolean;
};
type Transaction<Tx> = {
  inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
};
type Timed<Tx> = Transaction<Tx> & { now(): Date };
type TypeData = Pick<GroupTypeInput, "name" | "purpose">;
export type GroupState = {
  id: string;
  campusId: string | null;
  typeId: string;
  parentId: string | null;
  state: GroupInput["state"];
};

export interface GroupTypeTransaction<GroupType> {
  load(id: string): Promise<{ purpose: GroupTypeInput["purpose"] } | null>;
  inUse(id: string): Promise<boolean>;
  create(data: TypeData): Promise<{ id: string }>;
  update(id: string, data: TypeData): Promise<void>;
  ensureRole(id: string, name: string): Promise<void>;
  result(id: string): Promise<GroupType>;
}
export interface GroupTransaction<Group extends GroupState> {
  load(id: string): Promise<GroupState | null>;
  campusExists(id: string): Promise<boolean>;
  inUse(id: string): Promise<boolean>;
  loadType(id: string): Promise<{ purpose: GroupTypeInput["purpose"] } | null>;
  create(data: GroupInput): Promise<Group>;
  update(id: string, data: GroupInput): Promise<Group>;
  recordState(id: string, state: GroupInput["state"], now: Date): Promise<void>;
  /** Gives back what upcoming meetings of the group have booked. */
  releaseResources(groupId: string, now: Date): Promise<void>;
  /** Gives free places in the group's offer to waiting registrations. */
  assignPlaces(groupId: string): Promise<void>;
}
/** The periods of memberships and the changes that keep them apart. */
export interface MembershipPeriods<Member> {
  periods(groupId: string, personId: string): Promise<MemberPeriod[]>;
  archivePeriod(id: string, now: Date): Promise<void>;
  endPeriod(id: string, at: Date): Promise<void>;
  /** Tells other modules that the state of a membership changes. */
  announceState(change: MembershipStateChange): Promise<void>;
  create(
    groupId: string,
    input: Pick<MemberInput, "personId" | "roleId" | "state"> & {
      validFrom: Date;
      validTo: Date | null;
    },
  ): Promise<Member>;
}
export interface MembershipTransaction<
  Member,
> extends MembershipPeriods<Member> {
  loadGroup(
    id: string,
  ): Promise<(GroupState & { purpose: GroupTypeInput["purpose"] }) | null>;
  personExists(id: string): Promise<boolean>;
  hasCurrentMembership(groupId: string, personId: string): Promise<boolean>;
  canAddPerson(id: string, groupId: string): Promise<boolean>;
  roleBelongsToType(roleId: string, typeId: string): Promise<boolean>;
  revokeDelegatedInvitations(id: string): Promise<void>;
  requiresAccessVerification(id: string): Promise<boolean>;
  /** Gives free places in the group's offer to waiting registrations. */
  assignPlaces(groupId: string): Promise<void>;
}

export function groupTarget(
  group: Pick<GroupState, "id" | "campusId">,
): Target {
  return { groupIds: [group.id], campusId: group.campusId };
}
export async function saveGroupType<GroupType>(
  command: SaveGroupTypeCommand,
  actor: GroupsActor,
  port: Transaction<GroupTypeTransaction<GroupType>>,
) {
  assertWritable(actor);
  requirePermission(actor, "group.type.manage");
  const request = parseInput(saveGroupTypeCommand, command);
  return port.inTransaction(async (tx) => {
    const { roles, ...definition } = request.input;
    let id: string;
    if (request.name === "group-types.update.v1") {
      id = request.groupTypeId;
      const previous = requireFound(await tx.load(id));
      if (previous.purpose !== definition.purpose && (await tx.inUse(id)))
        throw UseCaseError.invalid(
          "Ein verwendeter Gruppentyp kann seine Kategorie nicht ändern.",
        );
      await tx.update(id, definition);
    } else {
      id = (await tx.create(definition)).id;
    }
    for (const name of new Set(roles)) await tx.ensureRole(id, name);
    return tx.result(id);
  });
}

async function verifyHierarchy<Group extends GroupState>(
  tx: GroupTransaction<Group>,
  actor: GroupsActor,
  parentId?: string | null,
  ownId?: string,
) {
  const visited = new Set(ownId ? [ownId] : []);
  let parent = parentId;
  while (parent) {
    if (visited.has(parent))
      throw UseCaseError.invalid("Die Gruppenhierarchie enthält einen Zyklus.");
    visited.add(parent);
    const ancestor = requireFound(await tx.load(parent));
    requirePermission(actor, "group.read", groupTarget(ancestor));
    parent = ancestor.parentId;
  }
}

export async function saveGroup<Group extends GroupState>(
  command: SaveGroupCommand,
  actor: GroupsActor,
  port: Timed<GroupTransaction<Group>>,
) {
  assertWritable(actor);
  const request = parseInput(saveGroupCommand, command);
  const { input } = request;
  return port.inTransaction(async (tx) => {
    const previous =
      request.name === "groups.update.v1"
        ? requireFound(await tx.load(request.groupId))
        : null;
    if (previous) requirePermission(actor, groupEdit, groupTarget(previous));
    requirePermission(actor, groupEdit, {
      groupIds: previous ? [previous.id] : [],
      campusId: input.campusId,
    });
    if (previous && (input.campusId ?? null) !== previous.campusId) {
      requirePermission(actor, groupEdit, { campusId: previous.campusId });
      requirePermission(actor, groupEdit, { campusId: input.campusId });
    }
    if (input.campusId && !(await tx.campusExists(input.campusId)))
      throw UseCaseError.notFound();
    if (
      previous &&
      previous.typeId !== input.typeId &&
      (await tx.inUse(previous.id))
    )
      throw UseCaseError.invalid(
        "Der Gruppentyp wird bereits von Mitgliedschaften, Rechten, Diensten, Beiträgen, Bildern oder einem Anmeldeangebot verwendet.",
      );
    const type = requireFound(await tx.loadType(input.typeId));
    if (type.purpose === "USER") requirePermission(actor, "access.manage");
    await verifyHierarchy(tx, actor, input.parentId, previous?.id);
    const group = previous
      ? await tx.update(previous.id, input)
      : await tx.create(input);
    if (group.state !== previous?.state) {
      const now = port.now();
      await tx.recordState(group.id, group.state, now);
      if (group.state === "ARCHIVED") await tx.releaseResources(group.id, now);
      await tx.assignPlaces(group.id);
    }
    return {
      ...group,
      canEdit: true,
      canManageMembers: actor.allows("membership.edit", groupTarget(group)),
    };
  });
}

/**
 * Ends or archives the current period where the new one starts, and keeps
 * its remainder after the new period ends.
 */
async function replaceCurrentPeriod<Member>(
  tx: MembershipPeriods<Member>,
  current: MemberPeriod,
  next: {
    groupId: string;
    personId: string;
    validFrom: Date;
    validTo: Date | null;
    /** Archive the current period instead of ending it, at this time. */
    archiveAt: Date | null;
  },
) {
  const { groupId, personId, validFrom, validTo, archiveAt } = next;
  if (archiveAt) await tx.archivePeriod(current.id, archiveAt);
  else await tx.endPeriod(current.id, validFrom);
  if (validTo && (!current.validTo || validTo < current.validTo))
    await tx.create(groupId, {
      personId,
      roleId: current.roleId,
      state: current.state,
      validFrom: validTo,
      validTo: current.validTo,
    });
}

/** Access groups need a verified address and replace delegated invitations. */
async function prepareAccessMembership<Member>(
  tx: MembershipTransaction<Member>,
  personId: string,
) {
  if (await tx.requiresAccessVerification(personId))
    throw UseCaseError.conflict(
      "Prüfe die E-Mail-Adresse und verschicke im Personenprofil eine neue Kontoeinladung, bevor du Rechte vergibst.",
    );
  await tx.revokeDelegatedInvitations(personId);
}

export async function recordMembership<Member>(
  command: RecordMembershipCommand,
  actor: GroupsActor,
  port: Timed<MembershipTransaction<Member>> & { today(): Date },
) {
  assertWritable(actor);
  const { groupId, input } = parseInput(recordMembershipCommand, command);
  return port.inTransaction(async (tx) => {
    const group = requireFound(await tx.loadGroup(groupId));
    requirePermission(actor, "membership.edit", groupTarget(group));
    if (group.purpose === "USER") requirePermission(actor, "access.manage");
    if (group.state === "ARCHIVED")
      throw UseCaseError.invalid("Die Gruppe ist archiviert.");
    const { personId, roleId, state } = input;
    if (!(await tx.personExists(personId))) throw UseCaseError.notFound();
    if (
      (state === "ACTIVE" ||
        !(await tx.hasCurrentMembership(groupId, personId))) &&
      !(await tx.canAddPerson(personId, groupId))
    )
      throw UseCaseError.forbidden("Für diese Person fehlt die Berechtigung.");
    if (!(await tx.roleBelongsToType(roleId, group.typeId)))
      throw UseCaseError.notFound();
    const { validFrom, requestedEnd } = membershipDates(
      input.validFrom,
      input.validTo,
    );
    const { current, validTo, replace } = planMembershipPeriod(
      await tx.periods(groupId, personId),
      validFrom,
      requestedEnd,
    );
    const now = port.now();
    if (
      group.purpose === "USER" &&
      state !== "LEFT" &&
      (!validTo || validTo > port.today())
    )
      await prepareAccessMembership(tx, personId);
    const member = await announcingState(
      tx,
      { groupId, personId, from: validFrom, now },
      async () => {
        if (current)
          await replaceCurrentPeriod(tx, current, {
            groupId,
            personId,
            validFrom,
            validTo,
            archiveAt: replace ? now : null,
          });
        return tx.create(groupId, {
          personId,
          roleId,
          state,
          validFrom,
          validTo,
        });
      },
    );
    await tx.assignPlaces(groupId);
    return member;
  });
}
