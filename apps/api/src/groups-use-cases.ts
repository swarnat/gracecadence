import type {
  EnrollMemberCommand,
  TransferMembershipsCommand,
  WithdrawMemberCommand,
} from "@gemeinde/contracts/groups";
import type { Actor } from "./access";

export const GROUP_MEMBERSHIP_TRANSFERS = Symbol("group membership transfers");
/** Moves group memberships when people are merged. */
export interface GroupMembershipTransfers {
  hasUserMembershipHistory(personIds: string[]): Promise<boolean>;
  transfer(command: TransferMembershipsCommand): Promise<void>;
}

export const GROUP_ENROLLMENT = Symbol("group enrollment");
/** Memberships that follow a registration, changed in its transaction. */
export interface GroupEnrollment {
  /**
   * Whether the actor already reaches the person through every right that
   * they hold for the group.
   */
  mayEnroll(actor: Actor, personId: string, groupId: string): Promise<boolean>;
  /** Starts the membership of a confirmed registration. */
  enroll(command: EnrollMemberCommand): Promise<void>;
  /** Ends the membership of a cancelled registration. */
  withdraw(command: WithdrawMemberCommand): Promise<void>;
}
