-- Keep unread-count polling bounded to an account’s unread history.
CREATE INDEX "Notification_userId_read_idx" ON "Notification"("userId", "read");
