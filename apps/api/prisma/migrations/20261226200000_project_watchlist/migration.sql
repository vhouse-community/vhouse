BEGIN;

ALTER TABLE "User" ADD COLUMN "recapWatchedProjects" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ProjectWatch" (
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "projectId" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("userId", "projectId")
);

CREATE INDEX "ProjectWatch_projectId_idx" ON "ProjectWatch"("projectId");

COMMIT;
