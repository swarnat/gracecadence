-- CreateTable
CREATE TABLE "PluginState" (
    "id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "signature" TEXT NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "PluginState_pkey" PRIMARY KEY ("id")
);
