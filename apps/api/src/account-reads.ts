import type {
  AccountActor,
  CalendarFeedIssued,
  CalendarFeedView,
} from "@gemeinde/contracts/accounts";

export const ACCOUNT_READS = Symbol("account reads");

export interface AccountReads {
  hasActiveAccount(personId: string): Promise<boolean>;
  accountReference(personId: string): Promise<{ id: string } | null>;
  mayDeliverLink(tokenId: string, email: string, now: Date): Promise<boolean>;
}

export interface CalendarFeedUseCases {
  issue(
    actor: AccountActor,
    eventGroupId: string | null,
  ): Promise<CalendarFeedIssued>;
  revoke(actor: AccountActor, id: string): Promise<{ ok: true }>;
  list(actor: AccountActor): Promise<CalendarFeedView[]>;
  read(token: string): Promise<string>;
  event(actor: AccountActor, id: string): Promise<string>;
}
export const CALENDAR_FEEDS = Symbol("calendar subscriptions");
