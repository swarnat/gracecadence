import { factsOf } from "@gemeinde/backend/event-data";
import type { FactSource } from "@gemeinde/backend/reports";
import { customValues, eventField } from "@gemeinde/contracts/event-data";
import { factRules } from "@gemeinde/contracts/reports";
import type { Database } from "../../database";

/** What was entered for the events that began in a month, by kind of number. */
export const createEventFacts =
  (db: Database): FactSource =>
  async ({ from, until }) => {
    const reads = db.readClient("event-data");
    const kinds = await reads.factKind.findMany({ orderBy: { name: "asc" } });
    const now = new Date();
    const rows = await reads.event.findMany({
      where: {
        archivedAt: null,
        appointment: {
          archivedAt: null,
          startsAt: { gte: from, lt: until < now ? until : now },
        },
        customData: { typeId: { not: null } },
      },
      select: {
        eventGroupId: true,
        eventGroup: { select: { campusId: true } },
        customData: {
          select: { values: true, type: { select: { eventFields: true } } },
        },
      },
    });
    const events = rows.map(({ eventGroupId, eventGroup, customData }) => ({
      campusId: eventGroup.campusId,
      partId: eventGroupId,
      facts: factsOf(
        eventField.array().parse(customData?.type?.eventFields ?? []),
        customValues.parse(customData?.values ?? {}),
      ),
    }));
    return kinds.flatMap(({ id, name, unit, archivedAt }) => {
      const facts = events.flatMap(({ facts: entered, ...place }) => {
        const fact = entered.get(id);
        return fact ? [{ ...place, value: fact.value }] : [];
      });
      if (archivedAt && !facts.length) return [];
      return [
        {
          key: "fact:" + id,
          section: "EVENTS" as const,
          label: name,
          rule: factRules.events,
          unit,
          split: "EVENT_GROUP" as const,
          facts,
        },
      ];
    });
  };
