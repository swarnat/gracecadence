import { activeValues, defaultValues } from "./event-fields";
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

/** The only role, otherwise the one named after participants. */
const defaultRole = (roles: RegistrationQuestions["roles"]) =>
  roles.length === 1
    ? roles[0]
    : roles.find(({ name }) => /^teilnehme/i.test(name));

export const blankAnswers = ({
  roles,
  fields,
}: RegistrationQuestions): RegistrationAnswers => ({
  birthDate: "",
  roleId: defaultRole(roles)?.id ?? "",
  values: defaultValues(fields),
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
