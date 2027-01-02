import {
  offerFieldsListQuery,
  offerFieldsReplaceCommand,
  offersCreateCommand,
  offersGetPublicQuery,
  offersListPublicQuery,
  offersListQuery,
  offersPublishCommand,
  offersRecordAttendanceCommand,
  offersUpdateCommand,
  offerTypesListQuery,
  registrationsApproveCommand,
  registrationsCancelCommand,
  registrationsExportCsvQuery,
  registrationsGetFormQuery,
  registrationsListOwnQuery,
  registrationsListQuery,
  registrationsPrioritizeCommand,
  registrationsRegisterCommand,
  registrationsDeleteCommand,
  registrationsRejectCommand,
  registrationsSubmitCommand,
} from "@gemeinde/contracts/registrations";
import {
  registrationsCancelGuestCommand,
  registrationsConfirmGuestCommand,
  registrationsPreviewGuestQuery,
  registrationsRegisterGuestCommand,
  registrationsRequestGuestCommand,
} from "@gemeinde/contracts/guest-registrations";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { AppConfig } from "../config";
import { Database } from "../database";
import { GROUP_ENROLLMENT, type GroupEnrollment } from "../groups-use-cases";
import {
  createGuestRegistrations,
  type GuestRegistrations,
} from "../infrastructure/registrations/guest-registrations";
import {
  createOfferFieldUseCases,
  type OfferFieldUseCases,
} from "../infrastructure/registrations/offer-fields";
import {
  createOfferUseCases,
  type OfferUseCases,
} from "../infrastructure/registrations/offers";
import {
  createPlaceAssignment,
  type PlacementEffects,
} from "../infrastructure/registrations/placement";
import {
  promotionMail,
  rejectionMail,
} from "../infrastructure/registrations/registration-mail";
import { registerPromotionMailCheck } from "../infrastructure/registrations/promotion-mail-check";
import {
  createRegistrationUseCases,
  type RegistrationUseCases,
} from "../infrastructure/registrations/registrations";
import { createRegistrationTransfers } from "../infrastructure/registrations/transfers";
import {
  createPublicOffers,
  type PublicOffers,
} from "../infrastructure/registrations/public-offers";
import { Mail } from "../mail";
import { GUEST_CREATION, GUEST_REDUCTION } from "../people-use-cases";
import {
  limited,
  limitMails,
  rateLimits,
  type PublicContext,
} from "../rate-limits";
import {
  PLACE_ASSIGNMENT,
  REGISTRATION_TRANSFERS,
} from "../registrations-use-cases";
import { createRegistrationErasure } from "../infrastructure/registrations/erasure";
import {
  createOfferAttendance,
  createRegistrationMetrics,
} from "../infrastructure/registrations/metrics";
import { recordProvider } from "./record-provider";
import {
  FACT_SOURCES,
  GROUP_PROFILES,
  METRIC_SOURCES,
  PUBLIC_AREAS,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
} from "./tokens";
import { createRegistrationDisclosure } from "../infrastructure/registrations/disclosure";

import type { PublicGroups } from "../infrastructure/groups/publication";
import { PUBLIC_GROUPS } from "./groups";

const OFFER_USE_CASES = Symbol("offer use cases");
const OFFER_FIELD_USE_CASES = Symbol("offer field use cases");
const GUEST_REGISTRATIONS = Symbol("guest registrations");
const PUBLIC_OFFERS = Symbol("public offers");
const PLACEMENT_EFFECTS = Symbol("placement effects");
const REGISTRATION_USE_CASES = Symbol("registration use cases");
export const REGISTRATION_OPERATIONS = Symbol("registration operations");

function registrationOperations({
  offers,
  fields,
  registrations,
  publicOffers,
  guests,
  auth,
}: {
  offers: OfferUseCases;
  fields: OfferFieldUseCases;
  registrations: RegistrationUseCases;
  publicOffers: PublicOffers;
  guests: GuestRegistrations;
  auth: Auth;
}) {
  /** Without sign-in; `kind` names the limit per client address. */
  const open = <Input, Result>(
    kind: "publicOffers" | "guestLink" | "guestRequest",
    handler: (input: Input) => Promise<Result>,
  ) =>
    limited(
      auth.rateLimit,
      rateLimits[kind],
      (_: PublicContext, input: Input) => handler(input),
    );
  return {
    publicQueries: [
      operation(offersListPublicQuery, open("publicOffers", publicOffers.list)),
      operation(offersGetPublicQuery, open("publicOffers", publicOffers.get)),
      operation(
        registrationsPreviewGuestQuery,
        open("guestLink", guests.preview),
      ),
    ],
    credentials: [
      operation(
        registrationsRequestGuestCommand,
        open("guestRequest", guests.request),
      ),
      operation(
        registrationsConfirmGuestCommand,
        open("guestLink", guests.confirm),
      ),
      operation(
        registrationsCancelGuestCommand,
        open("guestLink", guests.cancel),
      ),
    ],
    commands: [
      operation(offersCreateCommand, offers.create),
      operation(offersUpdateCommand, offers.update),
      operation(offersPublishCommand, offers.publish),
      operation(offersRecordAttendanceCommand, offers.recordAttendance),
      operation(offerFieldsReplaceCommand, fields.replace),
      operation(registrationsSubmitCommand, registrations.submit),
      operation(registrationsRegisterCommand, registrations.register),
      operation(registrationsRegisterGuestCommand, guests.register),
      operation(registrationsCancelCommand, registrations.cancel),
      operation(registrationsApproveCommand, registrations.approve),
      operation(registrationsPrioritizeCommand, registrations.prioritize),
      operation(registrationsRejectCommand, registrations.reject),
      operation(registrationsDeleteCommand, registrations.delete),
    ],
    queries: [
      operation(offersListQuery, offers.list),
      operation(offerTypesListQuery, offers.listTypes),
      operation(offerFieldsListQuery, fields.list),
      operation(registrationsListOwnQuery, registrations.listOwn),
      operation(registrationsGetFormQuery, registrations.getForm),
      operation(registrationsListQuery, registrations.list),
      operation(registrationsExportCsvQuery, registrations.exportCsv),
    ],
  };
}
export type RegistrationOperations = ReturnType<typeof registrationOperations>;

export const registrationProviders: Provider[] = [
  {
    provide: METRIC_SOURCES.registrations,
    inject: [Database],
    useFactory: createRegistrationMetrics,
  },
  {
    provide: FACT_SOURCES.offers,
    inject: [Database],
    useFactory: createOfferAttendance,
  },
  {
    provide: PLACEMENT_EFFECTS,
    inject: [Database, Mail, AppConfig, GROUP_ENROLLMENT],
    useFactory(
      db: Database,
      mail: Mail,
      config: AppConfig,
      enrollment: GroupEnrollment,
    ): PlacementEffects {
      registerPromotionMailCheck(db, mail);
      return {
        enrollment,
        queueMail: promotionMail(mail, config),
        queueRejection: rejectionMail(mail),
      };
    },
  },
  {
    provide: PLACE_ASSIGNMENT,
    inject: [Database, PLACEMENT_EFFECTS],
    useFactory: createPlaceAssignment,
  },
  {
    provide: OFFER_USE_CASES,
    inject: [Database, Auth, Access, PLACE_ASSIGNMENT],
    useFactory: createOfferUseCases,
  },
  {
    provide: OFFER_FIELD_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: createOfferFieldUseCases,
  },
  recordProvider(
    REGISTRATION_USE_CASES,
    {
      db: Database,
      auth: Auth,
      access: Access,
      effects: PLACEMENT_EFFECTS,
      shortenGuests: GUEST_REDUCTION,
    },
    createRegistrationUseCases,
  ),
  {
    provide: PERSON_DISCLOSURE.registrations,
    inject: [Database],
    useFactory: createRegistrationDisclosure,
  },
  {
    provide: PERSON_ERASURE.registrations,
    inject: [Database],
    useFactory: createRegistrationErasure,
  },
  {
    provide: REGISTRATION_TRANSFERS,
    inject: [Database, PLACE_ASSIGNMENT],
    useFactory: createRegistrationTransfers,
  },
  {
    provide: PUBLIC_OFFERS,
    inject: [Database, GROUP_PROFILES],
    useFactory: createPublicOffers,
  },
  {
    provide: PUBLIC_AREAS.offers,
    inject: [PUBLIC_OFFERS, PUBLIC_GROUPS],
    // Groups and offers share a page.
    useFactory: (offers: PublicOffers, groups: PublicGroups) => async () => {
      const filter = { limit: 1 };
      return (
        (await offers.list({ name: "offers.list-public.v1", filter })).length >
          0 ||
        (await groups.list({ name: "groups.list-public.v1", filter })).length >
          0
      );
    },
  },
  recordProvider(
    GUEST_REGISTRATIONS,
    {
      db: Database,
      auth: Auth,
      access: Access,
      mail: Mail,
      effects: PLACEMENT_EFFECTS,
      createGuests: GUEST_CREATION,
    },
    (deps: Omit<Parameters<typeof createGuestRegistrations>[0], "limitMail">) =>
      createGuestRegistrations({
        ...deps,
        limitMail: (email) => limitMails(deps.auth.rateLimit, email),
      }),
  ),
  recordProvider(
    REGISTRATION_OPERATIONS,
    {
      offers: OFFER_USE_CASES,
      fields: OFFER_FIELD_USE_CASES,
      registrations: REGISTRATION_USE_CASES,
      publicOffers: PUBLIC_OFFERS,
      guests: GUEST_REGISTRATIONS,
      auth: Auth,
    },
    registrationOperations,
  ),
];
