export type PostState = "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
type PostAction = "edit" | "schedule" | "publish" | "archive" | "delete";
export type EditorRights = { edit: boolean; publish: boolean };

type ActionRule = {
  states: readonly PostState[];
  /** Whether the rights suffice for a post in the state. */
  allowed(rights: EditorRights, state: PostState): boolean;
  /** Ended groups get nothing new to read. */
  needsRunningGroup?: true;
};

/** Whoever changes what members read or will read needs the right to publish. */
const rules: Record<PostAction, ActionRule> = {
  edit: {
    states: ["DRAFT", "SCHEDULED", "PUBLISHED"],
    allowed: ({ edit, publish }, state) =>
      edit && (publish || state === "DRAFT"),
    needsRunningGroup: true,
  },
  schedule: {
    states: ["DRAFT", "SCHEDULED"],
    allowed: ({ publish }) => publish,
    needsRunningGroup: true,
  },
  publish: {
    states: ["DRAFT", "SCHEDULED", "ARCHIVED"],
    allowed: ({ publish }) => publish,
    needsRunningGroup: true,
  },
  archive: {
    states: ["PUBLISHED"],
    allowed: ({ publish }) => publish,
  },
  delete: {
    states: ["DRAFT", "SCHEDULED", "ARCHIVED"],
    allowed: ({ edit, publish }, state) => (state === "DRAFT" ? edit : publish),
  },
};

export const mayDo = (
  action: PostAction,
  rights: EditorRights,
  state: PostState,
) => rules[action].allowed(rights, state);

export const fitsState = (
  action: PostAction,
  state: PostState,
  groupIsRunning: boolean,
) =>
  rules[action].states.includes(state) &&
  (groupIsRunning || !rules[action].needsRunningGroup);

/**
 * Whether a post reaches a member with the given roles in its group. Somebody
 * without a role there is no member.
 */
export const reachesMember = (
  postRoleIds: readonly string[],
  memberRoleIds: readonly string[],
) =>
  memberRoleIds.length > 0 &&
  (postRoleIds.length === 0 ||
    postRoleIds.some((id) => memberRoleIds.includes(id)));
