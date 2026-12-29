import { z } from "zod";
import { effective } from "./access.js";
import { email, id, instant, token } from "./scalars.js";

const passwordMaxLength = 128;
export const password = z.string().min(1).max(passwordMaxLength);
export const passwordMinimum = z.number().int().min(8).max(passwordMaxLength);
export const passwordPolicy = z.object({ minLength: passwordMinimum });
export const actor = z.object({
  personId: id,
  name: z.string(),
  simulation: z.boolean(),
  totpEnabled: z.boolean(),
  /** The rights require a second factor; until it is set up nothing else works. */
  secondFactorMissing: z.boolean(),
  rights: z.array(effective),
});
export const credentials = z.object({
  email,
  password,
  code: z.string().trim().max(40).optional(),
});
export const resetRequest = z.object({ email });
export const tokenPassword = z.object({ token, password });
export const totpCode = z.object({ code: z.string().regex(/^\d{6}$/) });
export const totpSetupInput = credentials.pick({ password: true });
export const totpDisable = credentials
  .pick({ password: true, code: true })
  .required({ code: true });
export const totpSetup = z.object({ secret: z.string(), uri: z.string() });
export const recoveryCodes = z.object({ codes: z.array(z.string()) });

export const signInCommand = z.object({
  name: z.literal("accounts.sign-in.v1"),
  credentials,
});
export const signOutCommand = z.object({
  name: z.literal("accounts.sign-out.v1"),
});
export const requestPasswordResetCommand = z.object({
  name: z.literal("accounts.request-password-reset.v1"),
  input: resetRequest,
});
export const resetPasswordCommand = z.object({
  name: z.literal("accounts.reset-password.v1"),
  input: tokenPassword,
});
export const acceptInvitationCommand = z.object({
  name: z.literal("accounts.accept-invitation.v1"),
  input: tokenPassword,
});
export const issueInvitationCommand = z.object({
  name: z.literal("accounts.issue-invitation.v1"),
  personId: id,
  /** The address the sender checked; required if there is an account. */
  confirmedEmail: email.optional(),
});
export const startTotpEnrollmentCommand = z.object({
  name: z.literal("accounts.start-totp-enrollment.v1"),
  input: totpSetupInput,
});
export const confirmTotpEnrollmentCommand = z.object({
  name: z.literal("accounts.confirm-totp-enrollment.v1"),
  input: totpCode,
});
export const disableTotpCommand = z.object({
  name: z.literal("accounts.disable-totp.v1"),
  input: totpDisable,
});
export type SignInCommand = z.infer<typeof signInCommand>;
export type SignOutCommand = z.infer<typeof signOutCommand>;
export type RequestPasswordResetCommand = z.infer<
  typeof requestPasswordResetCommand
>;
export type ResetPasswordCommand = z.infer<typeof resetPasswordCommand>;
export type AcceptInvitationCommand = z.infer<typeof acceptInvitationCommand>;
export type IssueInvitationCommand = z.infer<typeof issueInvitationCommand>;
export type StartTotpEnrollmentCommand = z.infer<
  typeof startTotpEnrollmentCommand
>;
export type ConfirmTotpEnrollmentCommand = z.infer<
  typeof confirmTotpEnrollmentCommand
>;
export type DisableTotpCommand = z.infer<typeof disableTotpCommand>;

export const getCurrentAccountQuery = z.object({
  name: z.literal("accounts.get-current-account.v1"),
});
export type GetCurrentAccountQuery = z.infer<typeof getCurrentAccountQuery>;
export const getPasswordPolicyQuery = z.object({
  name: z.literal("accounts.get-password-policy.v1"),
});
export type GetPasswordPolicyQuery = z.infer<typeof getPasswordPolicyQuery>;
export type GetInvitationStatusQuery = {
  personId: string;
};

export type AccountActor = z.infer<typeof actor> & {
  accountId: string;
  sessionId: string;
};

export const accountsRevokeInvitationsCommand = z.object({
  name: z.literal("accounts.revoke-invitations.v1"),
  personId: id,
  delegatedOnly: z.boolean().optional(),
});
export const accountsRevokePersonAccessCommand = z.object({
  name: z.literal("accounts.revoke-person-access.v1"),
  personId: id,
  revokedAt: z.date(),
});
export const accountsRevokeAccountLinksCommand = z.object({
  name: z.literal("accounts.revoke-account-links.v1"),
  personId: id,
  revokedAt: z.date(),
});
export const accountsTransferPersonAccountCommand = z.object({
  name: z.literal("accounts.transfer-person-account.v1"),
  accountId: id,
  fromPersonId: id,
  toPersonId: id,
  revokedAt: z.date(),
  requiresVerification: z.boolean(),
});
export const accountIdentityChange = z.discriminatedUnion("name", [
  accountsRevokeInvitationsCommand,
  accountsRevokePersonAccessCommand,
  accountsRevokeAccountLinksCommand,
  accountsTransferPersonAccountCommand,
]);
export type AccountIdentityChange = z.infer<typeof accountIdentityChange>;

export const calendarFeedInput = z.object({ eventGroupId: id.nullable() });
export const calendarFeedView = calendarFeedInput.extend({
  id,
  createdAt: instant,
  eventGroupName: z.string().nullable(),
});
export const calendarFeedIssued = calendarFeedView.extend({ url: z.url() });
export const calendarToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const calendarFeedCommands = {
  issue: z.object({
    name: z.literal("calendar.feeds.issue.v1"),
    input: calendarFeedInput,
  }),
  revoke: z.object({ name: z.literal("calendar.feeds.revoke.v1"), feedId: id }),
};
export const calendarFeedQueries = {
  list: z.object({ name: z.literal("calendar.feeds.list.v1") }),
  read: z.object({
    name: z.literal("calendar.feeds.read.v1"),
    token: calendarToken,
  }),
  event: z.object({
    name: z.literal("calendar.events.download.v1"),
    eventId: id,
  }),
};
export type CalendarFeedView = z.infer<typeof calendarFeedView>;
export type CalendarFeedIssued = z.infer<typeof calendarFeedIssued>;
