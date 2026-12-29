-- CreateTable
CREATE TABLE "VibeResult" (
    "round" TEXT NOT NULL,
    "entryId" TEXT,
    "ownerId" TEXT,
    "slug" TEXT,
    "name" TEXT,
    "handle" TEXT,
    "votes" INTEGER NOT NULL DEFAULT 0,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedBy" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3),
    "paidNote" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "VibeResult_pkey" PRIMARY KEY ("round")
);

-- CreateTable
CREATE TABLE "VibeSnapshot" (
    "round" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VibeSnapshot_pkey" PRIMARY KEY ("round","kind")
);
