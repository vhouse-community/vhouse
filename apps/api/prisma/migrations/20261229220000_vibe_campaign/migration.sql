-- CreateTable
CREATE TABLE "VibeCampaign" (
    "round" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VibeCampaign_pkey" PRIMARY KEY ("round")
);
