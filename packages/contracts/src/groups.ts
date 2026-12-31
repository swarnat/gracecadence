import { z } from "zod";
import { personLabel } from "./people.js";
import { date, id, name } from "./scalars.js";

export const groupState = z.enum(["DRAFT", "ACTIVE", "ENDED", "ARCHIVED"]);
export const memberState = z.enum(["ACTIVE", "PENDING", "LEFT"]);
export const groupPurpose = z.enum(["TEAM", "USER", "OFFER", "OTHER"]);

type GroupKind = { purpose: z.infer<typeof groupPurpose> };
/** User groups only hand out rights, so they have no meetings or posts. */
export const isParishGroup = ({ purpose }: GroupKind) => purpose !== "USER";
/** Ended groups keep their meetings and posts but get no new ones. */
export const isRunningParishGroup = ({
  state,
  ...group
}: GroupKind & { state: z.infer<typeof groupState> }) =>
  isParishGroup(group) && (state === "DRAFT" || state === "ACTIVE");

export const role = z.object({ id, name, typeId: id });
export const groupTypeInput = z.object({
  name,
  purpose: groupPurpose,
  roles: z.array(name).min(1).max(25),
});
export const groupType = z.object({
  id,
  name,
  purpose: groupPurpose,
  roles: z.array(role),
});
export const groupInput = z.object({
  name,
  typeId: id,
  campusId: id.nullable().optional(),
  parentId: id.nullable().optional(),
  state: groupState,
});
export const group = groupInput.extend({
  id,
  type: groupType,
  canEdit: z.boolean(),
  canManageMembers: z.boolean(),
});
export const memberInput = z.object({
  personId: id,
  roleId: id,
  state: memberState,
  validFrom: date,
  validTo: date.nullable().optional(),
});
export const member = memberInput.extend({
  id,
  person: personLabel,
  role: role,
});
export const atQuery = z.object({ at: date.optional() });

export const groupTypesCreateCommand = z.object({
  name: z.literal("group-types.create.v1"),
  input: groupTypeInput,
});
export const groupTypesUpdateCommand = z.object({
  name: z.literal("group-types.update.v1"),
  groupTypeId: id,
  input: groupTypeInput,
});
export const saveGroupTypeCommand = z.discriminatedUnion("name", [
  groupTypesCreateCommand,
  groupTypesUpdateCommand,
]);
export const groupsCreateCommand = z.object({
  name: z.literal("groups.create.v1"),
  input: groupInput,
});
export const groupsUpdateCommand = z.object({
  name: z.literal("groups.update.v1"),
  groupId: id,
  input: groupInput,
});
export const saveGroupCommand = z.discriminatedUnion("name", [
  groupsCreateCommand,
  groupsUpdateCommand,
]);
export const recordMembershipCommand = z.object({
  name: z.literal("memberships.record-period.v1"),
  groupId: id,
  input: memberInput,
});
export const groupTypesListQuery = z.object({
  name: z.literal("group-types.list.v1"),
});
/** `id` narrows the visible groups to that group. */
export const groupsFilter = z.object({ id: id.optional() });
export const groupsListVisibleQuery = z.object({
  name: z.literal("groups.list-visible.v1"),
  ...groupsFilter.shape,
});
export const membershipsListAtDateQuery = z.object({
  name: z.literal("memberships.list-at-date.v1"),
  groupId: id,
  ...atQuery.shape,
});
export const membershipsListHistoryQuery = z.object({
  name: z.literal("memberships.list-history.v1"),
  groupId: id,
});
export const groupQueries = z.discriminatedUnion("name", [
  groupTypesListQuery,
  groupsListVisibleQuery,
  membershipsListAtDateQuery,
  membershipsListHistoryQuery,
]);

export type SaveGroupTypeCommand = z.infer<typeof saveGroupTypeCommand>;
export type SaveGroupCommand = z.infer<typeof saveGroupCommand>;
export type RecordMembershipCommand = z.infer<typeof recordMembershipCommand>;
export type GroupQuery = z.infer<typeof groupQueries>;
export type GroupTypeInput = z.infer<typeof groupTypeInput>;
export type GroupInput = z.infer<typeof groupInput>;
export type MemberInput = z.infer<typeof memberInput>;

export const transferMembershipsCommand = z.object({
  name: z.literal("memberships.transfer-person.v1"),
  fromPersonId: id,
  toPersonId: id,
  archivedAt: z.date(),
});
export type TransferMembershipsCommand = z.infer<
  typeof transferMembershipsCommand
>;

/**
 * Starts an open-ended membership for somebody whose registration was
 * confirmed. The caller has checked the rights; part of its transaction.
 */
export const enrollMemberCommand = z.object({
  name: z.literal("memberships.enroll.v1"),
  groupId: id,
  personId: id,
  roleId: id,
  validFrom: date,
});
export type EnrollMemberCommand = z.infer<typeof enrollMemberCommand>;

/**
 * Ends the memberships of somebody whose registration was cancelled. `endsOn`
 * is the first day without them. Memberships with other roles, such as staff,
 * stay. The caller has checked the rights; part of its transaction.
 */
export const withdrawMemberCommand = z.object({
  name: z.literal("memberships.withdraw.v1"),
  groupId: id,
  personId: id,
  roleIds: z.array(id).min(1),
  endsOn: date,
});
export type WithdrawMemberCommand = z.infer<typeof withdrawMemberCommand>;
