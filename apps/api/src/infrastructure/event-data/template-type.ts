import type { Database } from "../../database";

export function createTemplateType(db: Database) {
  return (eventId: string, typeId: string) =>
    db.joinOwnedWrite("event-data", async (tx) => {
      await tx.eventCustomData.create({ data: { eventId, typeId } });
    });
}
