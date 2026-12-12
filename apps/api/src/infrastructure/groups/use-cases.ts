import {
  listGroupTypes,
  listMemberships,
  listVisibleGroups,
  recordMembership,
  saveGroup,
  saveGroupType,
} from "@gemeinde/backend/groups";
import type { RecordMembershipCommand } from "@gemeinde/contracts/groups";
import type { Prisma } from "@prisma/client";
import { groupWhere, principal, type Access, type Actor } from "../../access";
import type { AuditReads } from "../../audit-reads";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { GroupsUseCases } from "../../groups-use-cases";
import { dateObject, dayOf } from "../../primitives";
import type { WriteDeps } from "../write-transaction";
import { member, membershipReader } from "./members";
import {
  groups,
  includeType,
  memberships,
  types,
  type Group,
  type GroupType,
  type Member,
} from "./transactions";
import { groupsWrite } from "./write";

interface GroupsDeps extends WriteDeps {
  readonly audit: AuditReads;
}

/**
 * The transaction port of a groups command. With `protect`, the write keeps
 * at least one access manager at each of the given days.
 */
function port<Tx>(
  deps: GroupsDeps,
  actor: Actor,
  transaction: (tx: Prisma.TransactionClient) => Tx,
  protect?: string[],
) {
  return {
    now: () => new Date(),
    today: () => dateObject(dayOf()),
    inTransaction<T>(work: (tx: Tx) => Promise<T>) {
      return groupsWrite(deps, actor, (tx) =>
        protect
          ? deps.access.preserveAccessManagers(
              () => work(transaction(tx)),
              protect,
            )
          : work(transaction(tx)),
      );
    },
  };
}

async function recordMember(
  deps: GroupsDeps,
  actor: Actor,
  command: RecordMembershipCommand,
) {
  const { validFrom, validTo } = command.input;
  const days = validTo ? [validFrom, validTo] : [validFrom];
  return member(
    await recordMembership<Member>(
      command,
      principal(actor),
      port(deps, actor, (tx) => memberships(tx, actor, deps.auth), days),
    ),
  );
}

function listTypes({ db }: GroupsDeps, actor: Actor) {
  return listGroupTypes({ name: "group-types.list.v1" }, principal(actor), () =>
    db.readClient("groups").groupType.findMany({
      include: { roles: { orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    }),
  );
}

function listGroups({ db }: GroupsDeps, actor: Actor) {
  return listVisibleGroups(
    { name: "groups.list-visible.v1" },
    principal(actor),
    () =>
      db.readClient("groups").group.findMany({
        where: groupWhere(actor, "group.read"),
        include: includeType,
        orderBy: { name: "asc" },
      }),
  );
}

const members = ({ db, audit }: GroupsDeps, actor: Actor) =>
  membershipReader(db.readClient("groups"), audit, actor);

export function createGroupsUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  audit: AuditReads,
): GroupsUseCases {
  const deps: GroupsDeps = { db, auth, access, audit };
  return {
    saveType: (actor, command) =>
      saveGroupType<GroupType>(
        command,
        principal(actor),
        port(deps, actor, types),
      ),
    saveGroup: (actor, command) =>
      saveGroup<Group>(
        command,
        principal(actor),
        port(deps, actor, groups, []),
      ),
    recordMembership: (actor, command) => recordMember(deps, actor, command),
    listTypes: (actor) => listTypes(deps, actor),
    listGroups: (actor) => listGroups(deps, actor),
    listMembers: (actor, groupId, at) =>
      listMemberships(
        { name: "memberships.list-at-date.v1", groupId, at },
        principal(actor),
        members(deps, actor),
      ),
    listHistory: (actor, groupId) =>
      listMemberships(
        { name: "memberships.list-history.v1", groupId },
        principal(actor),
        members(deps, actor),
      ),
  };
}
