import {
  calendarPermissions,
  type Permission,
} from "@gemeinde/contracts/access";
import {
  isParishGroup,
  isRunningParishGroup,
  type GroupInput,
  type GroupTypeInput,
} from "@gemeinde/contracts/groups";
import type { Principal } from "@gemeinde/foundation";

export const editMeetings = "meeting.edit";
const readMeetings = "meeting.read";

type Target = {
  groupIds?: string[];
  campusId?: string | null;
  eventGroupId?: string;
};
export type MeetingActor = Principal<Permission, Target>;
export type MeetingGroup = {
  id: string;
  campusId: string | null;
  state: GroupInput["state"];
  purpose: GroupTypeInput["purpose"];
};
export type LinkedEvent = {
  id: string;
  title: string;
  eventGroupId: string;
  campusId: string;
};
export const meetingTarget = ({
  id,
  campusId,
}: Pick<MeetingGroup, "id" | "campusId">) => ({
  groupIds: [id],
  campusId,
});

export const maySeeEvent = (
  actor: MeetingActor,
  event: Pick<LinkedEvent, "eventGroupId" | "campusId">,
) =>
  calendarPermissions.some((permission) =>
    actor.allows(permission, {
      eventGroupId: event.eventGroupId,
      campusId: event.campusId,
    }),
  );

export const mayPlanMeetings = (actor: MeetingActor, group: MeetingGroup) =>
  isRunningParishGroup(group) &&
  actor.allows(editMeetings, meetingTarget(group));

/** Members see the meetings of their group without a right. */
export function meetingCapabilities(
  actor: MeetingActor,
  group: MeetingGroup & { isMember: boolean },
) {
  const mayEdit = actor.allows(editMeetings, meetingTarget(group));
  return {
    canRead:
      isParishGroup(group) &&
      (mayEdit ||
        group.isMember ||
        actor.allows(readMeetings, meetingTarget(group))),
    canEdit: mayPlanMeetings(actor, group),
  };
}
