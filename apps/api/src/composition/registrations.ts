import {
  offerFieldsListQuery,
  offerFieldsReplaceCommand,
  offersCreateCommand,
  offersGetPublicQuery,
  offersListPublicQuery,
  offersListQuery,
  offersPublishCommand,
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
  registrationsRejectCommand,
  registrationsSubmitCommand,
} from "@gemeinde/contracts/registrations";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { AppConfig } from "../config";
import { Database } from "../database";
import { GROUP_ENROLLMENT, type GroupEnrollment } from "../groups-use-cases";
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
import { limited, rateLimits } from "../rate-limits";
import {
  PLACE_ASSIGNMENT,
  REGISTRATION_TRANSFERS,
} from "../registrations-use-cases";
import { recordProvider } from "./record-provider";

const OFFER_USE_CASES = Symbol("offer use cases");
const OFFER_FIELD_USE_CASES = Symbol("offer field use cases");
const PUBLIC_OFFERS = Symbol("public offers");
const PLACEMENT_EFFECTS = Symbol("placement effects");
const REGISTRATION_USE_CASES = Symbol("registration use cases");
export const REGISTRATION_OPERATIONS = Symbol("registration operations");

type PublicContext = { ip?: string };

function registrationOperations({
  offers,
  fields,
  registrations,
  publicOffers,
  auth,
}: {
  offers: OfferUseCases;
  fields: OfferFieldUseCases;
  registrations: RegistrationUseCases;
  publicOffers: PublicOffers;
  auth: Auth;
}) {
  const open = <Query, Result>(handler: (query: Query) => Promise<Result>) =>
    limited(
      auth.rateLimit,
      rateLimits.publicOffers,
      (_: PublicContext, query: Query) => handler(query),
    );
  return {
    publicQueries: [
      operation(offersListPublicQuery, open(publicOffers.list)),
      operation(offersGetPublicQuery, open(publicOffers.get)),
    ],
    commands: [
      operation(offersCreateCommand, offers.create),
      operation(offersUpdateCommand, offers.update),
      operation(offersPublishCommand, offers.publish),
      operation(offerFieldsReplaceCommand, fields.replace),
      operation(registrationsSubmitCommand, registrations.submit),
      operation(registrationsRegisterCommand, registrations.register),
      operation(registrationsCancelCommand, registrations.cancel),
      operation(registrationsApproveCommand, registrations.approve),
      operation(registrationsPrioritizeCommand, registrations.prioritize),
      operation(registrationsRejectCommand, registrations.reject),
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
  {
    provide: REGISTRATION_USE_CASES,
    inject: [Database, Auth, Access, PLACEMENT_EFFECTS],
    useFactory: createRegistrationUseCases,
  },
  {
    provide: REGISTRATION_TRANSFERS,
    inject: [Database, PLACE_ASSIGNMENT],
    useFactory: createRegistrationTransfers,
  },
  {
    provide: PUBLIC_OFFERS,
    inject: [Database],
    useFactory: createPublicOffers,
  },
  recordProvider(
    REGISTRATION_OPERATIONS,
    {
      offers: OFFER_USE_CASES,
      fields: OFFER_FIELD_USE_CASES,
      registrations: REGISTRATION_USE_CASES,
      publicOffers: PUBLIC_OFFERS,
      auth: Auth,
    },
    registrationOperations,
  ),
];
