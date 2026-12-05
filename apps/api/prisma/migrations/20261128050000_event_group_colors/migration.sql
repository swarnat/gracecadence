CREATE TYPE "EventGroupColor" AS ENUM ('GREEN', 'BLUE', 'PURPLE', 'ORANGE', 'TEAL', 'PINK', 'RED', 'OCHRE', 'INDIGO');

ALTER TABLE "EventGroup" ADD COLUMN "color" "EventGroupColor" NOT NULL DEFAULT 'GREEN';

WITH ranked AS (
    SELECT "id", ROW_NUMBER() OVER (
        PARTITION BY "campusId"
        ORDER BY "archivedAt" NULLS FIRST, "name", "id"
    ) - 1 AS color_index
    FROM "EventGroup"
), palette AS (
    SELECT ENUM_RANGE(NULL::"EventGroupColor") AS colors
)
UPDATE "EventGroup" AS event_group
SET "color" = palette.colors[1 + (ranked.color_index % CARDINALITY(palette.colors))::integer]
FROM ranked CROSS JOIN palette
WHERE event_group."id" = ranked."id";
