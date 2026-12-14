import type { PersonInput } from "@gemeinde/contracts/people";
import type { Actor } from "./access";
import type { personLabel } from "./primitives";

/** People the messaging module may address, within the actor's scopes. */
export interface MailRecipientSource {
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
