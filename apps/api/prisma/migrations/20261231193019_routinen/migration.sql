-- CreateEnum
CREATE TYPE "RoutineOutcome" AS ENUM ('WAITING', 'DONE', 'SKIPPED');

-- AlterEnum
ALTER TYPE "FollowUpSource" ADD VALUE 'ROUTINE';

-- CreateTable
CREATE TABLE "Routine" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "groupId" TEXT,
    "fromState" "MembershipState",
    "toState" "MembershipState",
    "fromStatusId" TEXT,
    "toStatusId" TEXT,
    "templateId" TEXT,
    "taskTitle" TEXT,
    "taskNote" TEXT NOT NULL DEFAULT '',
    "taskDays" INTEGER NOT NULL DEFAULT 0,
    "responsibleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Routine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoutineRun" (
    "id" TEXT NOT NULL,
    "routineId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "dueOn" DATE NOT NULL,
    "outcome" "RoutineOutcome" NOT NULL DEFAULT 'WAITING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "RoutineRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Routine_groupId_idx" ON "Routine"("groupId");

-- CreateIndex
CREATE INDEX "Routine_responsibleId_idx" ON "Routine"("responsibleId");

-- CreateIndex
CREATE INDEX "RoutineRun_outcome_dueOn_idx" ON "RoutineRun"("outcome", "dueOn");

-- CreateIndex
CREATE INDEX "RoutineRun_personId_idx" ON "RoutineRun"("personId");

-- CreateIndex
CREATE UNIQUE INDEX "RoutineRun_routineId_eventId_key" ON "RoutineRun"("routineId", "eventId");

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_fromStatusId_fkey" FOREIGN KEY ("fromStatusId") REFERENCES "PersonStatus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_toStatusId_fkey" FOREIGN KEY ("toStatusId") REFERENCES "PersonStatus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "MailTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineRun" ADD CONSTRAINT "RoutineRun_routineId_fkey" FOREIGN KEY ("routineId") REFERENCES "Routine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineRun" ADD CONSTRAINT "RoutineRun_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
