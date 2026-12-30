import { sessionAge, type CredentialContext } from "@gemeinde/backend/accounts";
import {
  acceptInvitationCommand,
  calendarFeedCommands,
  calendarFeedQueries,
  confirmTotpEnrollmentCommand,
  disableTotpCommand,
  getCurrentAccountQuery,
  getPasswordPolicyQuery,
  requestPasswordResetCommand,
  resetPasswordCommand,
  signInCommand,
  signOutCommand,
  startTotpEnrollmentCommand,
} from "@gemeinde/contracts/accounts";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { ACCOUNT_READS, type AccountReads } from "../account-reads";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { AppConfig } from "../config";
import { Database } from "../database";
import { createAccountReads } from "../infrastructure/accounts/account-reads";
import {
  createCalendarFeeds,
  type CalendarFeedUseCases,
} from "../infrastructure/accounts/calendar-feeds";
import { createAuth } from "../infrastructure/accounts/use-cases";
import { Mail } from "../mail";
import { AUDIT_READS, type AuditReads } from "../audit-reads";
import { createSimulationLog } from "../infrastructure/accounts/simulation-log";
import { accountLinkMail } from "../mail-kinds";
import { limited, rateLimits } from "../rate-limits";
import { verifyWriteActor } from "../security";
import { createAccountErasure } from "../infrastructure/accounts/erasure";
import { recordProvider } from "./record-provider";
import { PERSON_DISCLOSURE, PERSON_ERASURE } from "./tokens";
import { createAccountDisclosure } from "../infrastructure/accounts/disclosure";

const CALENDAR_FEEDS = Symbol("calendar subscriptions");
const SIMULATION_LOG = Symbol("simulation log");
export const ACCOUNT_OPERATIONS = Symbol("account operations");

type PublicContext = { ip?: string };

function accountOperations({
  auth,
  calendar,
}: {
  auth: Auth;
  calendar: CalendarFeedUseCases;
}) {
  return {
    commands: [
      operation(startTotpEnrollmentCommand, auth.startTotpEnrollment),
      operation(confirmTotpEnrollmentCommand, auth.confirmTotpEnrollment),
      operation(disableTotpCommand, auth.disableTotp),
      operation(calendarFeedCommands.issue, calendar.issue),
      operation(calendarFeedCommands.revoke, calendar.revoke),
    ],
    queries: [
      operation(getCurrentAccountQuery, auth.getCurrentAccount),
      operation(calendarFeedQueries.list, calendar.list),
      operation(calendarFeedQueries.event, calendar.event),
    ],
    publicQueries: [
      operation(getPasswordPolicyQuery, (_context: PublicContext, query) =>
        auth.getPasswordPolicy(query),
      ),
      operation(
        calendarFeedQueries.read,
        limited(
          auth.rateLimit,
          rateLimits.calendarFeed,
          (_context: PublicContext, query) => calendar.read(query),
        ),
      ),
    ],
    credentials: [
      operation(signInCommand, async (context: CredentialContext, command) => ({
        session: await auth.signIn(context, command),
        maxAge: sessionAge,
      })),
      operation(signOutCommand, auth.signOut),
      operation(requestPasswordResetCommand, auth.requestPasswordReset),
      operation(resetPasswordCommand, auth.resetPassword),
      operation(acceptInvitationCommand, auth.acceptInvitation),
    ],
  };
}
export type AccountOperations = ReturnType<typeof accountOperations>;

/** Registers the check that keeps outdated account link mails from going out. */
function accountMailChecks(mail: Mail, accounts: AccountReads) {
  return {
    onModuleInit: () =>
      mail.registerDeliveryCheck(accountLinkMail, ({ tokenId }, { to }, now) =>
        accounts.mayDeliverLink(tokenId, to, now),
      ),
  };
}

export const accountProviders: Provider[] = [
  {
    provide: PERSON_DISCLOSURE.accounts,
    inject: [Database],
    useFactory: createAccountDisclosure,
  },
  {
    provide: PERSON_ERASURE.accounts,
    inject: [Database],
    useFactory: createAccountErasure,
  },
  {
    provide: ACCOUNT_READS,
    inject: [Database],
    useFactory: createAccountReads,
  },
  {
    provide: SIMULATION_LOG,
    inject: [Database, AUDIT_READS],
    useFactory: (db: Database, audit: AuditReads) =>
      createSimulationLog(db, (...entry) => audit.accessLogged(...entry)),
  },
  recordProvider(
    Auth,
    {
      db: Database,
      access: Access,
      config: AppConfig,
      mail: Mail,
      logSimulation: SIMULATION_LOG,
    },
    createAuth,
  ),
  {
    provide: CALENDAR_FEEDS,
    inject: [Database, Access, AppConfig, Auth],
    useFactory: (db: Database, access: Access, config: AppConfig, auth: Auth) =>
      createCalendarFeeds(db, access, config, (actor) =>
        verifyWriteActor(auth, access, actor),
      ),
  },
  {
    provide: Symbol("account mail checks"),
    inject: [Mail, ACCOUNT_READS],
    useFactory: accountMailChecks,
  },
  recordProvider(
    ACCOUNT_OPERATIONS,
    { auth: Auth, calendar: CALENDAR_FEEDS },
    accountOperations,
  ),
];
