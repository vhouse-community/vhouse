-- AlterTable
ALTER TABLE "Article" ADD COLUMN "contentVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "publishedAt" TIMESTAMP(3);

-- Grandfather already-published articles without fabricating reviewer records.
UPDATE "Article"
SET "publishedAt" = "createdAt"
WHERE "published" = true AND "publishedAt" IS NULL;

-- CreateTable
CREATE TABLE "BlogSubmission" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "articleId" TEXT,
    "baseVersion" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "title" TEXT NOT NULL DEFAULT '',
    "summary" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "proposedSlug" TEXT NOT NULL DEFAULT '',
    "projectSlug" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "reviewerId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionReason" TEXT,

    CONSTRAINT "BlogSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Article_kind_published_publishedAt_id_idx" ON "Article"("kind", "published", "publishedAt", "id");

-- CreateIndex
CREATE INDEX "BlogSubmission_authorId_updatedAt_id_idx" ON "BlogSubmission"("authorId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "BlogSubmission_status_submittedAt_id_idx" ON "BlogSubmission"("status", "submittedAt", "id");

-- CreateIndex
CREATE INDEX "BlogSubmission_articleId_status_idx" ON "BlogSubmission"("articleId", "status");

-- CreateIndex
CREATE INDEX "BlogSubmission_reviewerId_idx" ON "BlogSubmission"("reviewerId");

-- AddForeignKey
ALTER TABLE "BlogSubmission" ADD CONSTRAINT "BlogSubmission_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BlogSubmission" ADD CONSTRAINT "BlogSubmission_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BlogSubmission" ADD CONSTRAINT "BlogSubmission_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
