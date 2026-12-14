export const ACCOUNT_READS = Symbol("account reads");

export interface AccountReads {
  hasActiveAccount(personId: string): Promise<boolean>;
  accountReference(personId: string): Promise<{ id: string } | null>;
  mayDeliverLink(tokenId: string, email: string, now: Date): Promise<boolean>;
}
