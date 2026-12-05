import type {
  AccessExplanation,
  AccessQuery,
  BundleCommand,
  GrantCommand,
} from "@gemeinde/contracts/access";
import type { Bundle, Grant } from "@prisma/client";
import type { Actor } from "./access";

export const ACCESS_USE_CASES = Symbol("access use cases");
export interface AccessUseCases {
  changeBundle(actor: Actor, request: BundleCommand): Promise<Bundle>;
  changeGrant(actor: Actor, request: GrantCommand): Promise<Grant>;
  listBundles(actor: Actor): Promise<Bundle[]>;
  listGrants(actor: Actor): Promise<Grant[]>;
  explain(
    actor: Actor,
    request: Extract<AccessQuery, { name: "access.explain.v1" }>,
  ): Promise<AccessExplanation>;
}
