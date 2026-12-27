BEGIN;

CREATE TABLE "TestRequest" (
    "postId" TEXT PRIMARY KEY REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "openProjectId" TEXT UNIQUE,
    "audience" TEXT NOT NULL,
    "demoUrl" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "target" INTEGER NOT NULL
);

CREATE TABLE "TestResult" (
    "requestId" TEXT NOT NULL REFERENCES "TestRequest"("postId") ON DELETE CASCADE ON UPDATE CASCADE,
    "testerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "replyId" TEXT NOT NULL UNIQUE REFERENCES "Reply"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "reviewed" BOOLEAN NOT NULL DEFAULT false,
    "helpful" BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY ("requestId", "testerId")
);

CREATE INDEX "TestResult_testerId_idx" ON "TestResult"("testerId");

COMMIT;
