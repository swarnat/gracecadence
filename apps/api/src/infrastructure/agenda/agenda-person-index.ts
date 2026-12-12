import { Prisma } from "@prisma/client";
import type { Database } from "../../database";

/** Ids of the agendas with a task assigned to the person. */
export async function agendaIdsForPerson(db: Database, personId: string) {
  const rows = await db.rawRead<{ id: string }>(
    "agenda",
    Prisma.sql`
      SELECT id FROM "EventAgenda"
      WHERE items @> jsonb_build_array(
        jsonb_build_object('tasks', jsonb_build_array(jsonb_build_object('personId', ${personId}::text)))
      )
    `,
  );
  return rows.map(({ id }) => id);
}
