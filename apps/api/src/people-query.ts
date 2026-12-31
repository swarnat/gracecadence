import type {
  peopleListMailRecipientsQuery,
  PersonInput,
} from "@gemeinde/contracts/people";
import type { z } from "zod";
import type { Actor } from "./access";
import type { personLabel } from "./primitives";

/** Whoever addresses people. A job has no account and so no saved views. */
export type RecipientReader = Pick<
  Actor,
  "personId" | "rights" | "simulation"
> & { accountId?: string };

/** People the messaging module may address, within the actor's scopes. */
export interface MailRecipientSource {
  recipients(
    actor: RecipientReader,
    query: z.infer<typeof peopleListMailRecipientsQuery>,
  ): Promise<
    (ReturnType<typeof personLabel> & {
      email: string | null;
      fields: Partial<PersonInput>;
    })[]
  >;
}
