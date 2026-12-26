import type {
  EnrollMemberCommand,
  TransferMembershipsCommand,
} from "@gemeinde/contracts/groups";

export const GROUP_MEMBERSHIP_TRANSFERS = Symbol("group membership transfers");
/** Moves group memberships when people are merged. */
export interface GroupMembershipTransfers {
  hasUserMembershipHistory(personIds: string[]): Promise<boolean>;
  transfer(command: TransferMembershipsCommand): Promise<void>;
}

export const GROUP_ENROLLMENT = Symbol("group enrollment");
/** Starts the membership of a confirmed registration in its transaction. */
export type GroupEnrollment = (command: EnrollMemberCommand) => Promise<void>;
