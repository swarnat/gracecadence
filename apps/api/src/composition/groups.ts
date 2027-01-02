import {
  groupsGetPublicationQuery,
  groupsGetPublicQuery,
  groupsListPublicQuery,
  groupsReadPublicImageQuery,
  groupsUpdatePublicationCommand,
} from "@gemeinde/contracts/group-publication";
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
import { createAccountCheck } from "../infrastructure/followups/records";
import { createGroupEnrollment } from "../infrastructure/groups/enrollment";
import { createGroupMembershipTransfers } from "../infrastructure/groups/membership-transfers";
import {
  createGroupsUseCases,
  type GroupsUseCases,
} from "../infrastructure/groups/use-cases";
import {
  createGroupContact,
  createGroupProfiles,
  createGroupPublication,
  createPublicGroups,
  createTitleImageUsage,
  type GroupPublicationUseCases,
  type PublicGroups,
} from "../infrastructure/groups/publication";
import { limited, rateLimits, type PublicContext } from "../rate-limits";
import { IMAGE_FILES } from "./images";
import { PLACE_ASSIGNMENT } from "../registrations-use-cases";
import { ROUTINE_EVENTS } from "../routines-use-cases";
import { createMembershipErasure } from "../infrastructure/groups/erasure";
import {
  createMemberMetrics,
  createMembershipChangeMetrics,
} from "../infrastructure/groups/metrics";
import { recordProvider } from "./record-provider";
import {
  GROUP_CONTACT,
  GROUP_PROFILES,
  IMAGE_USAGE,
  MEETING_RESOURCE_BOOKINGS,
  METRIC_SOURCES,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
} from "./tokens";
import { createMembershipDisclosure } from "../infrastructure/groups/disclosure";

const GROUP_PUBLICATION = Symbol("group publication");
export const PUBLIC_GROUPS = Symbol("public groups");
const GROUPS_USE_CASES = Symbol("groups use cases");
export const GROUP_OPERATIONS = Symbol("group operations");

type GroupModule = {
  groups: GroupsUseCases;
  publication: GroupPublicationUseCases;
  publicGroups: PublicGroups;
  auth: Auth;
};

function groupOperations({
  groups,
  publication,
  publicGroups,
  auth,
}: GroupModule) {
  const open = <Query, Result>(
    run: (query: Query) => Promise<Result>,
    limit: (typeof rateLimits)[keyof typeof rateLimits] = rateLimits.publicPages,
  ) =>
    limited(auth.rateLimit, limit, (_: PublicContext, query: Query) =>
      run(query),
    );
  return {
    publicQueries: [
      operation(groupsListPublicQuery, open(publicGroups.list)),
      operation(groupsGetPublicQuery, open(publicGroups.get)),
      operation(
        groupsReadPublicImageQuery,
        open(publicGroups.readImage, rateLimits.publicImages),
      ),
    ],
    commands: [
      operation(groupTypesCreateCommand, groups.saveType),
      operation(groupTypesUpdateCommand, groups.saveType),
      operation(groupsCreateCommand, groups.saveGroup),
      operation(groupsUpdateCommand, groups.saveGroup),
      operation(groupsUpdatePublicationCommand, publication.update),
      operation(recordMembershipCommand, groups.recordMembership),
    ],
    queries: [
      operation(groupTypesListQuery, groups.listTypes),
      operation(groupsListVisibleQuery, groups.listGroups),
      operation(groupsGetPublicationQuery, publication.get),
      operation(membershipsListAtDateQuery, groups.listMembers),
      operation(membershipsListHistoryQuery, groups.listMembers),
    ],
  };
}
export type GroupOperations = ReturnType<typeof groupOperations>;

export const groupProviders: Provider[] = [
  {
    provide: GROUP_PUBLICATION,
    inject: [Database, Auth, Access],
    useFactory: (db: Database, auth: Auth, access: Access) =>
      createGroupPublication(db, auth, access, createAccountCheck(db)),
  },
  {
    provide: PUBLIC_GROUPS,
    inject: [Database, IMAGE_FILES],
    useFactory: createPublicGroups,
  },
  {
    provide: GROUP_PROFILES,
    inject: [Database],
    useFactory: createGroupProfiles,
  },
  {
    provide: GROUP_CONTACT,
    inject: [Database],
    useFactory: createGroupContact,
  },
  {
    provide: IMAGE_USAGE.groups,
    inject: [Database],
    useFactory: createTitleImageUsage,
  },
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
    {
      groups: GROUPS_USE_CASES,
      publication: GROUP_PUBLICATION,
      publicGroups: PUBLIC_GROUPS,
      auth: Auth,
    },
    groupOperations,
  ),
];
