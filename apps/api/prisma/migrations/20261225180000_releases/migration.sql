CREATE TABLE "Release" (
    "id" TEXT NOT NULL,
    "previousId" TEXT,
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Release_pkey" PRIMARY KEY ("id")
);
