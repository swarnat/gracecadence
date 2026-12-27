import {
  offerFieldsListQuery,
  offerFieldsReplaceCommand,
  offersCreateCommand,
  offersListQuery,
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
import { Mail } from "../mail";
import {
  PLACE_ASSIGNMENT,
  REGISTRATION_TRANSFERS,
} from "../registrations-use-cases";

const OFFER_USE_CASES = Symbol("offer use cases");
const OFFER_FIELD_USE_CASES = Symbol("offer field use cases");
const PLACEMENT_EFFECTS = Symbol("placement effects");
const REGISTRATION_USE_CASES = Symbol("registration use cases");
export const REGISTRATION_OPERATIONS = Symbol("registration operations");

function registrationOperations(
  offers: OfferUseCases,
  fields: OfferFieldUseCases,
  registrations: RegistrationUseCases,
) {
  return {
    commands: [
      operation(offersCreateCommand, offers.create),
      operation(offersUpdateCommand, offers.update),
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
    provide: REGISTRATION_OPERATIONS,
    inject: [OFFER_USE_CASES, OFFER_FIELD_USE_CASES, REGISTRATION_USE_CASES],
    useFactory: registrationOperations,
  },
];
