CREATE TABLE "EventAgenda" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    CONSTRAINT "EventAgenda_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EventAgenda_eventId_key" ON "EventAgenda"("eventId");
CREATE INDEX "EventAgenda_items_idx" ON "EventAgenda" USING GIN ("items" jsonb_path_ops);

ALTER TABLE "EventAgenda" ADD CONSTRAINT "EventAgenda_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
