-- CreateEnum
CREATE TYPE "SetupCategory" AS ENUM ('skills', 'prompts', 'research', 'design', 'recipes');

-- CreateTable
CREATE TABLE "Setup" (
    "id" TEXT NOT NULL,
    "category" "SetupCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "workflow" TEXT NOT NULL,
    "tools" TEXT NOT NULL DEFAULT '',
    "prompt" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voteCount" INTEGER NOT NULL DEFAULT 0,
    "makerId" TEXT NOT NULL,

    CONSTRAINT "Setup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SetupVote" (
    "setupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "SetupVote_pkey" PRIMARY KEY ("setupId","userId")
);

-- CreateIndex
CREATE INDEX "Setup_createdAt_id_idx" ON "Setup"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Setup_voteCount_createdAt_id_idx" ON "Setup"("voteCount", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Setup_category_createdAt_id_idx" ON "Setup"("category", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Setup_category_voteCount_createdAt_id_idx" ON "Setup"("category", "voteCount", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Setup_makerId_idx" ON "Setup"("makerId");

-- CreateIndex
CREATE INDEX "SetupVote_userId_idx" ON "SetupVote"("userId");

-- AddForeignKey
ALTER TABLE "Setup" ADD CONSTRAINT "Setup_makerId_fkey" FOREIGN KEY ("makerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SetupVote" ADD CONSTRAINT "SetupVote_setupId_fkey" FOREIGN KEY ("setupId") REFERENCES "Setup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SetupVote" ADD CONSTRAINT "SetupVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
