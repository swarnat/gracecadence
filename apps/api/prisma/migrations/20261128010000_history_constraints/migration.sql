CREATE TABLE "BundleRevision" (
    "id" TEXT NOT NULL,
    "bundleId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "entries" JSONB NOT NULL,
    "from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BundleRevision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BundleRevision_bundleId_fkey" FOREIGN KEY ("bundleId") REFERENCES "Bundle"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "BundleRevision_bundleId_from_idx" ON "BundleRevision"("bundleId", "from");
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Membership" ADD CONSTRAINT "membership_periods_do_not_overlap"
  EXCLUDE USING gist ("groupId" WITH =, "personId" WITH =, tsrange("validFrom", "validTo", '[)') WITH &&)
  WHERE ("archivedAt" IS NULL);
