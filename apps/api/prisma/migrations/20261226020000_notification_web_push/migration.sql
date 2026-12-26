-- Additive metadata and new tables: fail without partial schema if a lock is not promptly available.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "notificationPushPublications" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "pushPending" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "sessionTokenHash" TEXT NOT NULL,
    "endpointHash" TEXT NOT NULL,
    "encryptedSubscription" TEXT NOT NULL,
    "vapidFingerprint" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPushDelivery" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPushDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_sessionTokenHash_key" ON "PushSubscription"("sessionTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpointHash_key" ON "PushSubscription"("endpointHash");

-- CreateIndex
CREATE INDEX "PushSubscription_expiresAt_idx" ON "PushSubscription"("expiresAt");

-- CreateIndex
CREATE INDEX "NotificationPushDelivery_status_nextAttemptAt_idx" ON "NotificationPushDelivery"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "NotificationPushDelivery_expiresAt_idx" ON "NotificationPushDelivery"("expiresAt");

-- CreateIndex
CREATE INDEX "NotificationPushDelivery_subscriptionId_idx" ON "NotificationPushDelivery"("subscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPushDelivery_notificationId_subscriptionId_key" ON "NotificationPushDelivery"("notificationId", "subscriptionId");

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_sessionTokenHash_fkey" FOREIGN KEY ("sessionTokenHash") REFERENCES "Session"("tokenHash") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPushDelivery" ADD CONSTRAINT "NotificationPushDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPushDelivery" ADD CONSTRAINT "NotificationPushDelivery_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "PushSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;


COMMIT;
