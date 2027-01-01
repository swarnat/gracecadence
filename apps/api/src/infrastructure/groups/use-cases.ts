import {
  listGroupTypes,
  listMemberships,
  listVisibleGroups,
  recordMembership,
  saveGroup,
  saveGroupType,
} from "@gemeinde/backend/groups";
import type { RecordMembershipCommand } from "@gemeinde/contracts/groups";
import type { MeetingResourceBookings } from "@gemeinde/contracts/resources";
import type { Prisma } from "@prisma/client";
import { groupWhere, principal, type Access, type Actor } from "../../access";
import type { AuditReads } from "../../audit-reads";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { dateObject, dayOf } from "../../primitives";
import type { PlaceAssignment } from "../../registrations-use-cases";
import type { RoutineEvents } from "../../routines-use-cases";
import type { UseCaseInput } from "../use-case-input";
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
  readonly assignPlaces: PlaceAssignment;
  readonly bookings: MeetingResourceBookings;
  readonly startRoutines: RoutineEvents;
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
      port(deps, actor, (tx) => memberships(tx, actor, deps), days),
    ),
  );
}

function listTypes(
  { db }: GroupsDeps,
  actor: Actor,
  query: UseCaseInput<typeof listGroupTypes>,
) {
  return listGroupTypes(query, principal(actor), () =>
    db.readClient("groups").groupType.findMany({
      include: { roles: { orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    }),
  );
}

function listGroups(
  { db }: GroupsDeps,
  actor: Actor,
  query: UseCaseInput<typeof listVisibleGroups>,
) {
  return listVisibleGroups(query, principal(actor), (id) =>
    db.readClient("groups").group.findMany({
      where: { AND: [groupWhere(actor, "group.read"), { id }] },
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
  ...[audit, assignPlaces, bookings, startRoutines]: [
    audit: AuditReads,
    assignPlaces: PlaceAssignment,
    bookings: MeetingResourceBookings,
    startRoutines: RoutineEvents,
  ]
) {
  const deps: GroupsDeps = {
    db,
    auth,
    access,
    audit,
    assignPlaces,
    bookings,
    startRoutines,
  };
  return {
    saveType: (actor: Actor, command: UseCaseInput<typeof saveGroupType>) =>
      saveGroupType<GroupType>(
        command,
        principal(actor),
        port(deps, actor, types),
      ),
    saveGroup: (actor: Actor, command: UseCaseInput<typeof saveGroup>) =>
      saveGroup<Group>(
        command,
        principal(actor),
        port(deps, actor, (tx) => groups(tx, deps), []),
      ),
    recordMembership: (actor: Actor, command: RecordMembershipCommand) =>
      recordMember(deps, actor, command),
    listTypes: (actor: Actor, query: UseCaseInput<typeof listGroupTypes>) =>
      listTypes(deps, actor, query),
    listGroups: (actor: Actor, query: UseCaseInput<typeof listVisibleGroups>) =>
      listGroups(deps, actor, query),
    listMembers: (actor: Actor, query: UseCaseInput<typeof listMemberships>) =>
      listMemberships(query, principal(actor), members(deps, actor)),
  };
}
export type GroupsUseCases = ReturnType<typeof createGroupsUseCases>;
