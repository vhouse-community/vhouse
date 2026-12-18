CREATE TABLE "BlogImage" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL DEFAULT 'image/webp',
    "data" BYTEA NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlogImage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogImage_dimensions_check" CHECK ("width" > 0 AND "height" > 0)
);

CREATE TABLE "BlogImageReference" (
    "id" TEXT NOT NULL,
    "imageId" TEXT NOT NULL,
    "submissionId" TEXT,
    "revision" INTEGER,
    "articleId" TEXT,
    "contentVersion" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlogImageReference_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogImageReference_target_check" CHECK (
        ("submissionId" IS NOT NULL AND "revision" IS NOT NULL AND "articleId" IS NULL AND "contentVersion" IS NULL)
        OR
        ("articleId" IS NOT NULL AND "contentVersion" IS NOT NULL AND "submissionId" IS NULL AND "revision" IS NULL)
    )
);

CREATE UNIQUE INDEX "BlogImageReference_imageId_submissionId_revision_key"
    ON "BlogImageReference"("imageId", "submissionId", "revision");
CREATE UNIQUE INDEX "BlogImageReference_imageId_articleId_contentVersion_key"
    ON "BlogImageReference"("imageId", "articleId", "contentVersion");
CREATE INDEX "BlogImage_authorId_createdAt_idx" ON "BlogImage"("authorId", "createdAt");
CREATE INDEX "BlogImage_createdAt_idx" ON "BlogImage"("createdAt");
CREATE INDEX "BlogImageReference_imageId_idx" ON "BlogImageReference"("imageId");
CREATE INDEX "BlogImageReference_submissionId_revision_idx" ON "BlogImageReference"("submissionId", "revision");
CREATE INDEX "BlogImageReference_articleId_contentVersion_idx" ON "BlogImageReference"("articleId", "contentVersion");

ALTER TABLE "BlogImage"
    ADD CONSTRAINT "BlogImage_authorId_fkey"
    FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BlogImageReference"
    ADD CONSTRAINT "BlogImageReference_imageId_fkey"
    FOREIGN KEY ("imageId") REFERENCES "BlogImage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "BlogImageReference_submissionId_fkey"
    FOREIGN KEY ("submissionId") REFERENCES "BlogSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "BlogImageReference_articleId_fkey"
    FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;
