import {
  listOfferFields,
  replaceOfferFields,
  type OfferFieldReads,
  type OfferFieldTransaction,
} from "@gemeinde/backend/registrations";
import {
  offerField,
  type OfferField,
  type OfferFieldsListQuery,
  type OfferFieldsReplaceCommand,
} from "@gemeinde/contracts/registrations";
import { Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import type { WriteDeps } from "../write-transaction";
import { loadOfferableGroup } from "./offers";
import { registrationsWrite } from "./write";

export const fieldSelect = {
  id: true,
  label: true,
  kind: true,
  required: true,
  level: true,
  options: true,
  archived: true,
  defaultValue: true,
} satisfies Prisma.OfferFieldSelect;

export const fieldView = ({
  defaultValue,
  ...field
}: Prisma.OfferFieldGetPayload<{ select: typeof fieldSelect }>): OfferField =>
  offerField.parse({
    ...field,
    ...(defaultValue === null ? {} : { defaultValue }),
  });

export async function loadFields(db: DatabaseReadClient, offerId: string) {
  const fields = await db.offerField.findMany({
    where: { offerId },
    select: fieldSelect,
    orderBy: { position: "asc" },
  });
  return fields.map(fieldView);
}

function reads(db: DatabaseReadClient): OfferFieldReads {
  return {
    loadGroupOfOffer: (id) => loadOfferableGroup(db, { offer: { id } }),
    loadFields: (offerId) => loadFields(db, offerId),
  };
}

function store(tx: Prisma.TransactionClient): OfferFieldTransaction {
  const read = reads(tx);
  return {
    ...read,
    async saveFields(offerId, fields) {
      const { revision } = await tx.offer.update({
        where: { id: offerId },
        data: { revision: { increment: 1 } },
        // The audit log finds the record by the id of the result.
        select: { id: true, revision: true },
      });
      const known = new Set(
        (await read.loadFields(offerId)).map(({ id }) => id),
      );
      for (const [
        position,
        { id, defaultValue, ...field },
      ] of fields.entries()) {
        const data = {
          ...field,
          position,
          defaultValue: defaultValue ?? Prisma.DbNull,
        };
        // An id of another offer's field fails as a duplicate.
        if (known.has(id)) await tx.offerField.update({ where: { id }, data });
        else await tx.offerField.create({ data: { ...data, id, offerId } });
      }
      return { revision, fields: await read.loadFields(offerId) };
    },
  };
}

export function createOfferFieldUseCases(
  db: Database,
  auth: Auth,
  access: Access,
) {
  const deps: WriteDeps = { db, auth, access };
  return {
    list: (actor: Actor, query: OfferFieldsListQuery) =>
      listOfferFields(
        principal(actor),
        query,
        reads(db.readClient("registrations")),
      ),
    replace: (actor: Actor, command: OfferFieldsReplaceCommand) =>
      replaceOfferFields(principal(actor), command, {
        inTransaction: (work) =>
          registrationsWrite(deps, actor, (tx) => work(store(tx))),
      }),
  };
}
export type OfferFieldUseCases = ReturnType<typeof createOfferFieldUseCases>;
