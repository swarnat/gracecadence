import type { PeopleFilter } from "@gemeinde/backend/people";
import type { PersonField, PersonInput } from "@gemeinde/contracts/people";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import type { Actor } from "./access";
import type { filterPerson, personLabel } from "./primitives";

export const PEOPLE_QUERIES = Symbol("people queries");
type PersonView = ReturnType<typeof filterPerson>;
type PersonDetails = PersonView & {
  relationships: z.infer<typeof dto.relationship>[];
  editableFields: PersonField[];
  canInvite: boolean;
  canArchive: boolean;
};

export interface PeopleQueries {
  list(actor: Actor, filter: PeopleFilter): Promise<PersonView[]>;
  detail(actor: Actor, personId: string): Promise<PersonDetails>;
  activity(
    actor: Actor,
    personId: string,
  ): Promise<z.infer<typeof dto.personActivity>>;
  history(actor: Actor, personId: string): Promise<z.infer<typeof dto.audit>[]>;
  exportCsv(actor: Actor, filter: PeopleFilter): Promise<string>;
  recipients(
    actor: Actor,
    groupId?: string,
    q?: string,
  ): Promise<
    (ReturnType<typeof personLabel> & {
      email: string;
      fields: Partial<PersonInput>;
    })[]
  >;
}
