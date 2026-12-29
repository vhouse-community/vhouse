-- AlterTable
ALTER TABLE "VibeEntry" ADD COLUMN     "device" TEXT,
ADD COLUMN     "disqualifiedAt" TIMESTAMP(3),
ADD COLUMN     "disqualifiedReason" TEXT,
ADD COLUMN     "network" TEXT;

-- AlterTable
ALTER TABLE "VibeVote" ADD COLUMN     "device" TEXT,
ADD COLUMN     "network" TEXT,
ADD COLUMN     "reason" TEXT,
ADD COLUMN     "reviewed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'counted';

-- CreateTable
CREATE TABLE "VibeDecision" (
    "id" TEXT NOT NULL,
    "round" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "project" TEXT NOT NULL,
    "voter" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "admin" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VibeDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VibeDecision_round_createdAt_idx" ON "VibeDecision"("round", "createdAt");
