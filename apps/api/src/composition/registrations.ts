import {
  offerFieldsListQuery,
  offerFieldsReplaceCommand,
  offersCreateCommand,
  offersListQuery,
  offersUpdateCommand,
  offerTypesListQuery,
} from "@gemeinde/contracts/registrations";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createOfferFieldUseCases,
  type OfferFieldUseCases,
} from "../infrastructure/registrations/offer-fields";
import {
  createOfferUseCases,
  type OfferUseCases,
} from "../infrastructure/registrations/offers";

const OFFER_USE_CASES = Symbol("offer use cases");
const OFFER_FIELD_USE_CASES = Symbol("offer field use cases");
export const REGISTRATION_OPERATIONS = Symbol("registration operations");

function registrationOperations(
  offers: OfferUseCases,
  fields: OfferFieldUseCases,
) {
  return {
    commands: [
      operation(offersCreateCommand, offers.create),
      operation(offersUpdateCommand, offers.update),
      operation(offerFieldsReplaceCommand, fields.replace),
    ],
    queries: [
      operation(offersListQuery, offers.list),
      operation(offerTypesListQuery, offers.listTypes),
      operation(offerFieldsListQuery, fields.list),
    ],
  };
}
export type RegistrationOperations = ReturnType<typeof registrationOperations>;

export const registrationProviders: Provider[] = [
  {
    provide: OFFER_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: createOfferUseCases,
  },
  {
    provide: OFFER_FIELD_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: createOfferFieldUseCases,
  },
  {
    provide: REGISTRATION_OPERATIONS,
    inject: [OFFER_USE_CASES, OFFER_FIELD_USE_CASES],
    useFactory: registrationOperations,
  },
];
