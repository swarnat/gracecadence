import { accountLinks } from "./application/account-links.js";
import type { AccountPorts } from "./application/ports.js";
import { sessions } from "./application/sessions.js";
import { totp } from "./application/totp.js";

export { sessionAge } from "./domain/account.js";
export type { AccountReader, AccountTransaction } from "./application/ports.js";
export type { InvitationStatus } from "./application/account-links.js";

export function createAccountUseCases(port: AccountPorts) {
  return { ...sessions(port), ...accountLinks(port), ...totp(port) };
}
export type AccountUseCases = ReturnType<typeof createAccountUseCases>;

export {
  applyAccountIdentityChange,
  type IdentityChangeTransaction,
} from "./application/identity-changes.js";
export { renderCalendar } from "./domain/ical.js";
export {
  calendarFeedStart,
  canReadCalendar,
} from "./application/calendar-feeds.js";
