import type {
  RecordMembershipCommand,
  SaveGroupCommand,
  SaveGroupTypeCommand,
  TransferMembershipsCommand,
} from "@gemeinde/contracts/groups";
import type { Prisma } from "@prisma/client";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import type { Actor } from "./access";

export const GROUPS_USE_CASES = Symbol("groups use cases");
type GroupType = Prisma.GroupTypeGetPayload<{ include: { roles: true } }>;
type Group = Prisma.GroupGetPayload<{
  include: { type: { include: { roles: true } } };
}> & {
  canEdit: boolean;
  canManageMembers: boolean;
};
type Member = z.infer<typeof dto.member>;

export interface GroupsUseCases {
  saveType(actor: Actor, command: SaveGroupTypeCommand): Promise<GroupType>;
  saveGroup(actor: Actor, command: SaveGroupCommand): Promise<Group>;
  recordMembership(
    actor: Actor,
    command: RecordMembershipCommand,
  ): Promise<Member>;
  listTypes(actor: Actor): Promise<GroupType[]>;
  listGroups(actor: Actor): Promise<Group[]>;
  listMembers(actor: Actor, groupId: string, at?: string): Promise<Member[]>;
  listHistory(actor: Actor, groupId: string): Promise<Member[]>;
}

export const GROUP_MEMBERSHIP_TRANSFERS = Symbol("group membership transfers");
export interface GroupMembershipTransfers {
  hasUserMembershipHistory(personIds: string[]): Promise<boolean>;
  transfer(command: TransferMembershipsCommand): Promise<void>;
}
