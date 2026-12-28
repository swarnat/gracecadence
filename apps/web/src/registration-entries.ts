import { activeValues } from "./event-fields";
import type { FieldValues, Registration, RegistrationForm } from "./types";

/** What the form of an offer asks for, however people are chosen. */
export type RegistrationQuestions = Pick<
  RegistrationForm,
  "roles" | "fields" | "minAge" | "maxAge"
>;
/** What the registration dialog needs to know about an offer. */
export type RegistrationTarget = {
  id: string;
  name: string;
  /** Whether the actor may register others, with or without a record. */
  manageable: boolean;
  /** Current registrations; their people cannot be registered again. */
  registrations: Pick<Registration, "person">[];
  /** The form for the actor and their children, where they are offered. */
  own?: RegistrationForm;
};
export type RegistrationAnswers = {
  birthDate: string;
  roleId: string;
  values: FieldValues;
};

export const blankAnswers = ({
  roles,
}: RegistrationQuestions): RegistrationAnswers => ({
  birthDate: "",
  roleId: roles.length === 1 ? (roles[0]?.id ?? "") : "",
  values: {},
});

/** Role and answers as sent, without hidden and empty fields. */
export const answersInput = (
  { fields }: RegistrationQuestions,
  { roleId, values }: RegistrationAnswers,
) => ({
  roleId,
  values: Object.fromEntries(
    Object.entries(activeValues(fields, values)).flatMap(([id, value]) =>
      value === null ? [] : [[id, value]],
    ),
  ),
});
