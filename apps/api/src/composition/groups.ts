import {
  groupsCreateCommand,
  groupsListVisibleQuery,
  groupsUpdateCommand,
  groupTypesCreateCommand,
  groupTypesListQuery,
  groupTypesUpdateCommand,
  membershipsListAtDateQuery,
  membershipsListHistoryQuery,
  recordMembershipCommand,
} from "@gemeinde/contracts/groups";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { AUDIT_READS } from "../audit-reads";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  GROUP_ENROLLMENT,
  GROUP_MEMBERSHIP_TRANSFERS,
} from "../groups-use-cases";
import { createGroupEnrollment } from "../infrastructure/groups/enrollment";
import { createGroupMembershipTransfers } from "../infrastructure/groups/membership-transfers";
import {
  createGroupsUseCases,
  type GroupsUseCases,
} from "../infrastructure/groups/use-cases";
import { PLACE_ASSIGNMENT } from "../registrations-use-cases";
import { ROUTINE_EVENTS } from "../routines-use-cases";
import { createMembershipErasure } from "../infrastructure/groups/erasure";
import {
  createMemberMetrics,
  createMembershipChangeMetrics,
} from "../infrastructure/groups/metrics";
import { recordProvider } from "./record-provider";
import {
  MEETING_RESOURCE_BOOKINGS,
  METRIC_SOURCES,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
} from "./tokens";
import { createMembershipDisclosure } from "../infrastructure/groups/disclosure";

const GROUPS_USE_CASES = Symbol("groups use cases");
export const GROUP_OPERATIONS = Symbol("group operations");

function groupOperations({ groups }: { groups: GroupsUseCases }) {
  return {
    commands: [
      operation(groupTypesCreateCommand, groups.saveType),
      operation(groupTypesUpdateCommand, groups.saveType),
      operation(groupsCreateCommand, groups.saveGroup),
      operation(groupsUpdateCommand, groups.saveGroup),
      operation(recordMembershipCommand, groups.recordMembership),
    ],
    queries: [
      operation(groupTypesListQuery, groups.listTypes),
      operation(groupsListVisibleQuery, groups.listGroups),
      operation(membershipsListAtDateQuery, groups.listMembers),
      operation(membershipsListHistoryQuery, groups.listMembers),
    ],
  };
}
export type GroupOperations = ReturnType<typeof groupOperations>;

export const groupProviders: Provider[] = [
  {
    provide: METRIC_SOURCES.members,
    inject: [Database],
    useFactory: createMemberMetrics,
  },
  {
    provide: METRIC_SOURCES.membershipChanges,
    inject: [Database],
    useFactory: createMembershipChangeMetrics,
  },
  {
    provide: GROUPS_USE_CASES,
    inject: [
      Database,
      Auth,
      Access,
      AUDIT_READS,
      PLACE_ASSIGNMENT,
      MEETING_RESOURCE_BOOKINGS,
      ROUTINE_EVENTS,
    ],
    useFactory: createGroupsUseCases,
  },
  {
    provide: GROUP_MEMBERSHIP_TRANSFERS,
    inject: [Database],
    useFactory: createGroupMembershipTransfers,
  },
  {
    provide: PERSON_DISCLOSURE.groups,
    inject: [Database],
    useFactory: createMembershipDisclosure,
  },
  {
    provide: PERSON_ERASURE.groups,
    inject: [Database],
    useFactory: createMembershipErasure,
  },
  {
    provide: GROUP_ENROLLMENT,
    inject: [Database, ROUTINE_EVENTS],
    useFactory: createGroupEnrollment,
  },
  recordProvider(
    GROUP_OPERATIONS,
    { groups: GROUPS_USE_CASES },
    groupOperations,
  ),
];
