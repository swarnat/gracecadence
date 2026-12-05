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
import { UseCaseError } from "@gemeinde/foundation";
import {
  membershipDates,
  planMembershipPeriod,
  type MemberPeriod,
} from "../domain/membership.js";

type Target = { campusId?: string | null; groupIds?: string[] };
type Permission =
  | "group.read"
  | "group.edit"
  | "group.type.manage"
  | "membership.edit"
  | "access.manage";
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
}
export interface MembershipTransaction<Member> {
  loadGroup(
    id: string,
  ): Promise<(GroupState & { purpose: GroupTypeInput["purpose"] }) | null>;
  personExists(id: string): Promise<boolean>;
  hasCurrentMembership(groupId: string, personId: string): Promise<boolean>;
  canAddPerson(id: string, groupId: string): Promise<boolean>;
  roleBelongsToType(roleId: string, typeId: string): Promise<boolean>;
  periods(groupId: string, personId: string): Promise<MemberPeriod[]>;
  archivePeriod(id: string, now: Date): Promise<void>;
  endPeriod(id: string, at: Date): Promise<void>;
  revokeDelegatedInvitations(id: string): Promise<void>;
  requiresAccessVerification(id: string): Promise<boolean>;
  create(
    groupId: string,
    input: Pick<MemberInput, "personId" | "roleId" | "state"> & {
      validFrom: Date;
      validTo: Date | null;
    },
  ): Promise<Member>;
}

export function requireRecord<T>(record: T | null): T {
  if (record === null)
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return record;
}
export function groupTarget(
  group: Pick<GroupState, "id" | "campusId">,
): Target {
  return { groupIds: [group.id], campusId: group.campusId };
}
export function assertPermission(
  actor: GroupsActor,
  permission: Permission,
  target?: Target,
) {
  if (!actor.allows(permission, target))
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
}
function assertWritable(actor: GroupsActor) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
}

export async function saveGroupType<GroupType>(
  command: SaveGroupTypeCommand,
  actor: GroupsActor,
  port: Transaction<GroupTypeTransaction<GroupType>>,
) {
  assertWritable(actor);
  assertPermission(actor, "group.type.manage");
  const parsed = saveGroupTypeCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  return port.inTransaction(async (tx) => {
    const { roles, ...definition } = request.input;
    let id: string;
    if (request.name === "group-types.update.v1") {
      id = request.groupTypeId;
      const previous = requireRecord(await tx.load(id));
      if (previous.purpose !== definition.purpose && (await tx.inUse(id)))
        throw new UseCaseError(
          "invalid",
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
      throw new UseCaseError(
        "invalid",
        "Die Gruppenhierarchie enthält einen Zyklus.",
      );
    visited.add(parent);
    const ancestor = requireRecord(await tx.load(parent));
    assertPermission(actor, "group.read", groupTarget(ancestor));
    parent = ancestor.parentId;
  }
}

export async function saveGroup<Group extends GroupState>(
  command: SaveGroupCommand,
  actor: GroupsActor,
  port: Timed<GroupTransaction<Group>>,
) {
  assertWritable(actor);
  const parsed = saveGroupCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  const { input } = request;
  return port.inTransaction(async (tx) => {
    const previous =
      request.name === "groups.update.v1"
        ? requireRecord(await tx.load(request.groupId))
        : null;
    if (previous) assertPermission(actor, "group.edit", groupTarget(previous));
    assertPermission(actor, "group.edit", {
      groupIds: previous ? [previous.id] : [],
      campusId: input.campusId,
    });
    if (previous && (input.campusId ?? null) !== previous.campusId) {
      assertPermission(actor, "group.edit", { campusId: previous.campusId });
      assertPermission(actor, "group.edit", { campusId: input.campusId });
    }
    if (input.campusId && !(await tx.campusExists(input.campusId)))
      throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
    if (
      previous &&
      previous.typeId !== input.typeId &&
      (await tx.inUse(previous.id))
    )
      throw new UseCaseError(
        "invalid",
        "Der Gruppentyp wird bereits von Mitgliedschaften, Rechten oder Diensten verwendet.",
      );
    const type = requireRecord(await tx.loadType(input.typeId));
    if (type.purpose === "USER") assertPermission(actor, "access.manage");
    await verifyHierarchy(tx, actor, input.parentId, previous?.id);
    const group = previous
      ? await tx.update(previous.id, input)
      : await tx.create(input);
    if (group.state !== previous?.state)
      await tx.recordState(group.id, group.state, port.now());
    return {
      ...group,
      canEdit: true,
      canManageMembers: actor.allows("membership.edit", groupTarget(group)),
    };
  });
}

export async function recordMembership<Member>(
  command: RecordMembershipCommand,
  actor: GroupsActor,
  port: Timed<MembershipTransaction<Member>> & { today(): Date },
) {
  assertWritable(actor);
  const parsed = recordMembershipCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { groupId, input } = parsed.data;
  return port.inTransaction(async (tx) => {
    const group = requireRecord(await tx.loadGroup(groupId));
    assertPermission(actor, "membership.edit", groupTarget(group));
    if (group.purpose === "USER") assertPermission(actor, "access.manage");
    if (group.state === "ARCHIVED")
      throw new UseCaseError("invalid", "Die Gruppe ist archiviert.");
    const { personId, roleId, state } = input;
    if (!(await tx.personExists(personId)))
      throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
    if (
      (state === "ACTIVE" ||
        !(await tx.hasCurrentMembership(groupId, personId))) &&
      !(await tx.canAddPerson(personId, groupId))
    )
      throw new UseCaseError(
        "forbidden",
        "Für diese Person fehlt die Berechtigung.",
      );
    if (!(await tx.roleBelongsToType(roleId, group.typeId)))
      throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
    const { validFrom, requestedEnd } = membershipDates(
      input.validFrom,
      input.validTo,
    );
    const { current, validTo, replace } = planMembershipPeriod(
      await tx.periods(groupId, personId),
      validFrom,
      requestedEnd,
    );
    if (current) {
      if (replace) await tx.archivePeriod(current.id, port.now());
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
    if (
      group.purpose === "USER" &&
      state !== "LEFT" &&
      (!validTo || validTo > port.today())
    ) {
      if (await tx.requiresAccessVerification(personId))
        throw new UseCaseError(
          "conflict",
          "Prüfe die E-Mail-Adresse und verschicke im Personenprofil eine neue Kontoeinladung, bevor du Rechte vergibst.",
        );
      await tx.revokeDelegatedInvitations(personId);
    }
    return tx.create(groupId, { personId, roleId, state, validFrom, validTo });
  });
}
