import type { StaffContactInput } from "./types";

/** The id stays the same while the form is open, so a retry counts once. */
export const blankContact = (): StaffContactInput => ({
  id: crypto.randomUUID(),
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  message: "",
  campusId: null,
  occasionId: null,
});

/** Fields left empty stay unknown. */
export const contactInput = ({
  email,
  phone,
  ...draft
}: StaffContactInput): StaffContactInput => ({
  ...draft,
  email: email || null,
  phone: phone || null,
});
