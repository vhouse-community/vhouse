-- Additive only: historical notifications keep their original unstructured text.
ALTER TABLE "User" ADD COLUMN "notificationLocale" TEXT;
ALTER TABLE "Notification" ADD COLUMN "kind" TEXT,
  ADD COLUMN "actorName" TEXT, ADD COLUMN "resourceTitle" TEXT, ADD COLUMN "eventKey" TEXT;
CREATE UNIQUE INDEX "Notification_userId_eventKey_key" ON "Notification"("userId", "eventKey");
