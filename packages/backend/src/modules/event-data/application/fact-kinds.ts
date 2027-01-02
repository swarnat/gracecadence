import type { Permission } from "@gemeinde/contracts/access";
import {
  factKindCommand,
  factKindsListQuery,
  missingFactsListQuery,
  type EventField,
  type FactKind,
  type FactKindCommand,
  type FactKindsListQuery,
  type MissingFacts,
  type MissingFactsListQuery,
} from "@gemeinde/contracts/event-data";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  slicePage,
  type FormValues,
  type Principal,
} from "@gemeinde/foundation";
import { factsOf } from "../domain/facts.js";
import type { TransactionPort } from "./ports.js";

type FactActor = Principal<Permission, never>;
const manage = "settings.manage" satisfies Permission;
/** A kind as it is stored. */
type StoredKind = Omit<FactKind, "archivedAt"> & { archivedAt: Date | null };
/** Missing entries are listed up to this number. */
const missingLimit = 50;

export interface FactKindTransaction {
  exists(id: string): Promise<boolean>;
  create(data: Pick<FactKind, "name" | "unit">): Promise<StoredKind>;
  update(
    id: string,
    data: { name?: string; archived?: boolean },
  ): Promise<StoredKind>;
}

export async function changeFactKind(
  actor: FactActor,
  command: FactKindCommand,
  port: TransactionPort<FactKindTransaction>,
) {
  assertWritable(actor);
  requireAllowed(actor.allows(manage));
  const request = parseInput(factKindCommand, command);
  return port.inTransaction(async (tx) => {
    if (request.name === "fact-kinds.create.v1")
      return tx.create(request.input);
    requireFound((await tx.exists(request.factKindId)) || null);
    return tx.update(request.factKindId, request.input);
  });
}

export async function listFactKinds(
  actor: FactActor,
  query: FactKindsListQuery,
  list: () => Promise<StoredKind[]>,
) {
  requireAllowed(actor.allows(manage));
  parseInput(factKindsListQuery, query);
  return list();
}

/** Events that lack a number for the reports, the latest first. */
export async function listMissingFacts(
  query: MissingFactsListQuery,
  port: {
    /** Past events that the actor may fill in, the latest first. */
    listEditableEvents(): Promise<
      {
        id: string;
        title: string;
        startsAt: Date;
        fields: EventField[];
        values: FormValues;
      }[]
    >;
  },
): Promise<MissingFacts> {
  parseInput(missingFactsListQuery, query);
  const missing = (await port.listEditableEvents()).flatMap(
    ({ fields, values, startsAt, ...event }) => {
      const labels = [...factsOf(fields, values).values()]
        .filter(({ value }) => value === null)
        .map(({ label }) => label);
      return labels.length
        ? [{ ...event, startsAt: startsAt.toISOString(), labels }]
        : [];
    },
  );
  const { items, hasMore } = slicePage(missing, missingLimit);
  return { entries: items, hasMore };
}
