-- CreateTable
CREATE TABLE "VibeEntry" (
    "id" TEXT NOT NULL,
    "round" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "enteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VibeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VibeVote" (
    "entryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VibeVote_pkey" PRIMARY KEY ("entryId","userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "VibeEntry_round_ownerId_key" ON "VibeEntry"("round", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "VibeEntry_round_projectId_key" ON "VibeEntry"("round", "projectId");

-- CreateIndex
CREATE INDEX "VibeVote_userId_idx" ON "VibeVote"("userId");

-- AddForeignKey
ALTER TABLE "VibeEntry" ADD CONSTRAINT "VibeEntry_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VibeEntry" ADD CONSTRAINT "VibeEntry_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VibeVote" ADD CONSTRAINT "VibeVote_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "VibeEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VibeVote" ADD CONSTRAINT "VibeVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
