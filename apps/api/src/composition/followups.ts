import {
  followUpsCompleteCommand,
  followUpsCountDueQuery,
  followUpsCreateCommand,
  followUpsDeleteCommand,
  followUpsGetContactFormQuery,
  followUpsGetPublicFormQuery,
  followUpsGetSettingsQuery,
  followUpsListAssigneesQuery,
  followUpsListQuery,
  followUpsPostponeCommand,
  followUpsRecordContactCommand,
  followUpsRequestContactCommand,
  followUpsUpdateCommand,
  followUpsUpdateSettingsCommand,
} from "@gemeinde/contracts/followups";
import type { GroupContactOf } from "@gemeinde/contracts/followups";
import type { Notifier } from "@gemeinde/contracts/notifications";
import type { Provider } from "@nestjs/common";
import { Access, personWhere, principal } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  FOLLOW_UP_TRANSFERS,
  ROUTINE_FOLLOW_UPS,
} from "../followups-use-cases";
import {
  createContactUseCases,
  type ContactUseCases,
} from "../infrastructure/followups/contact";
import {
  createFollowUpNotifications,
  createFollowUpReminders,
  createFollowUpUseCases,
  createRoutineFollowUps,
  type FollowUpUseCases,
} from "../infrastructure/followups/followups";
import {
  createFollowUpDisclosure,
  createFollowUpErasure,
  createFollowUpTransfers,
} from "../infrastructure/followups/person-data";
import type { FollowUpPorts } from "../infrastructure/followups/ports";
import { possibleGuestDuplicates } from "../known-people";
import { Mail } from "../mail";
import { GUEST_CREATION, type GuestCreation } from "../people-use-cases";
import { activeMemberships, dateLabel, dateObject, dayOf } from "../primitives";
import {
  limited,
  limitContactRequests,
  rateLimits,
  type PublicContext,
} from "../rate-limits";
import { verifyWriteActor } from "../security";
import { recordProvider } from "./record-provider";
import {
  GROUP_CONTACT,
  NOTIFICATION_SOURCES,
  NOTIFIER,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
  PUBLIC_AREAS,
} from "./tokens";

const FOLLOW_UP_PORTS = Symbol("follow-up ports");
const FOLLOW_UP_USE_CASES = Symbol("follow-up use cases");
const CONTACT_USE_CASES = Symbol("contact use cases");
export const FOLLOW_UP_OPERATIONS = Symbol("follow-up operations");

const days: FollowUpPorts["days"] = {
  today: () => dayOf(),
  read: dateLabel,
  write: dateObject,
};

function followUpOperations({
  followUps,
  contact,
  auth,
}: {
  followUps: FollowUpUseCases;
  contact: ContactUseCases;
  auth: Auth;
}) {
  return {
    publicQueries: [
      operation(
        followUpsGetPublicFormQuery,
        limited(
          auth.rateLimit,
          rateLimits.contactForm,
          (
            _: PublicContext,
            query: Parameters<ContactUseCases["publicForm"]>[0],
          ) => contact.publicForm(query),
        ),
      ),
    ],
    credentials: [
      operation(
        followUpsRequestContactCommand,
        limited(
          auth.rateLimit,
          rateLimits.contactRequest,
          async (
            _: PublicContext,
            command: Parameters<ContactUseCases["request"]>[0],
          ) => {
            await limitContactRequests(auth.rateLimit);
            return contact.request(command);
          },
        ),
      ),
    ],
    commands: [
      operation(followUpsCreateCommand, followUps.create),
      operation(followUpsUpdateCommand, followUps.update),
      operation(followUpsCompleteCommand, followUps.complete),
      operation(followUpsPostponeCommand, followUps.postpone),
      operation(followUpsDeleteCommand, followUps.delete),
      operation(followUpsRecordContactCommand, contact.record),
      operation(followUpsUpdateSettingsCommand, contact.updateSettings),
    ],
    queries: [
      operation(followUpsListQuery, followUps.list),
      operation(followUpsListAssigneesQuery, followUps.listAssignees),
      operation(followUpsCountDueQuery, followUps.countDue),
      operation(followUpsGetContactFormQuery, contact.form),
      operation(followUpsGetSettingsQuery, contact.settings),
    ],
  };
}
export type FollowUpOperations = ReturnType<typeof followUpOperations>;

function followUpPorts({
  auth,
  access,
  ...ports
}: {
  auth: Auth;
  access: Access;
  notifier: Notifier;
  createGuests: GuestCreation;
  contactOf: GroupContactOf;
}): FollowUpPorts {
  return {
    ...ports,
    verify: (actor) => verifyWriteActor(auth, access, actor),
    principal: (actor) => ({ ...principal(actor), personId: actor.personId }),
    peopleWith: personWhere,
    rightsOf: (personId) => access.resolve(personId),
    holders: (permission, target) => access.holders(permission, target),
    activeMemberships: () => activeMemberships(),
    possibleDuplicates: possibleGuestDuplicates,
    days,
  };
}

export const followUpProviders: Provider[] = [
  {
    provide: PERSON_DISCLOSURE.followUps,
    inject: [Database],
    useFactory: (db: Database) => createFollowUpDisclosure(db, { days }),
  },
  {
    provide: PERSON_ERASURE.followUps,
    inject: [Database],
    useFactory: createFollowUpErasure,
  },
  {
    provide: FOLLOW_UP_TRANSFERS,
    inject: [Database],
    useFactory: createFollowUpTransfers,
  },
  recordProvider(
    FOLLOW_UP_PORTS,
    {
      auth: Auth,
      access: Access,
      notifier: NOTIFIER,
      createGuests: GUEST_CREATION,
      contactOf: GROUP_CONTACT,
    },
    followUpPorts,
  ),
  {
    provide: ROUTINE_FOLLOW_UPS,
    inject: [Database, FOLLOW_UP_PORTS],
    useFactory: createRoutineFollowUps,
  },
  {
    provide: NOTIFICATION_SOURCES.TASK,
    inject: [Database, FOLLOW_UP_PORTS],
    useFactory: createFollowUpNotifications,
  },
  {
    provide: Symbol("follow-up reminders"),
    inject: [Database, FOLLOW_UP_PORTS, Mail],
    useFactory: (db: Database, ports: FollowUpPorts, mail: Mail) => ({
      onApplicationBootstrap: () =>
        mail.dailyFollowUpReminders(createFollowUpReminders(db, ports)),
    }),
  },
  {
    provide: FOLLOW_UP_USE_CASES,
    inject: [Database, FOLLOW_UP_PORTS],
    useFactory: createFollowUpUseCases,
  },
  {
    provide: CONTACT_USE_CASES,
    inject: [Database, FOLLOW_UP_PORTS],
    useFactory: createContactUseCases,
  },
  {
    provide: PUBLIC_AREAS.contact,
    inject: [CONTACT_USE_CASES],
    useFactory: (contact: ContactUseCases) => async () =>
      (await contact.publicForm({ name: "followups.get-public-form.v1" }))
        .enabled,
  },
  recordProvider(
    FOLLOW_UP_OPERATIONS,
    {
      followUps: FOLLOW_UP_USE_CASES,
      contact: CONTACT_USE_CASES,
      auth: Auth,
    },
    followUpOperations,
  ),
];
