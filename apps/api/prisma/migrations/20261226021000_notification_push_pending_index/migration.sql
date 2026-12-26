-- Standalone concurrent build on existing inbox rows: do not wrap in a transaction.
CREATE INDEX CONCURRENTLY "Notification_pushPending_createdAt_idx" ON "Notification"("pushPending", "createdAt");
