import {
  personViewCommand,
  type PeopleQuery,
  type PersonViewCommand,
  type PersonViewInput,
} from "@gemeinde/contracts/people";
import { UseCaseError } from "@gemeinde/foundation";
import { assertWrite } from "./people.js";

type ViewActor = { accountId?: string; simulation: boolean };
export interface PersonViewTransaction<View> {
  upsert(accountId: string, input: PersonViewInput): Promise<View>;
  find(accountId: string, viewId: string): Promise<{ id: string } | null>;
  archive(id: string, now: Date): Promise<void>;
}

export async function changePersonView<View>(
  command: PersonViewCommand,
  actor: ViewActor,
  port: {
    now(): Date;
    inTransaction<T>(
      work: (tx: PersonViewTransaction<View>) => Promise<T>,
    ): Promise<T>;
  },
) {
  // Personal views are writable only for an authenticated, nonsimulated account.
  assertWrite(actor);
  const accountId = actor.accountId;
  if (!accountId) throw new UseCaseError("forbidden", "Forbidden");
  const parsed = personViewCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  return port.inTransaction(async (tx) => {
    if (request.name === "people.save-view.v1")
      return tx.upsert(accountId, request.input);
    const view = await tx.find(accountId, request.viewId);
    if (!view) throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
    await tx.archive(view.id, port.now());
    return { ok: true } as const;
  });
}

export async function listPersonViews<View>(
  _query: Extract<PeopleQuery, { name: "people.list-views.v1" }>,
  accountId: string | undefined,
  list: (accountId: string) => Promise<View[]>,
) {
  return accountId ? list(accountId) : [];
}
