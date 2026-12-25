-- Standalone concurrent build: do not wrap this statement in a transaction.
CREATE INDEX CONCURRENTLY "Post_projectId_hidden_kind_createdAt_id_idx" ON "Post"("projectId", "hidden", "kind", "createdAt", "id");
