-- Startup refreshes super_admin but preserves the stored grants of existing admins.
UPDATE "Role"
SET "permissions" = "permissions" || '["articles.moderate"]'::jsonb
WHERE "key" = 'admin' AND NOT ("permissions" @> '["articles.moderate"]'::jsonb);
