-- Replace naive unique with case-insensitive, soft-delete-aware partial functional index.
DROP INDEX IF EXISTS "user_tenant_email_unique";
CREATE UNIQUE INDEX "user_tenant_email_unique" ON "users" ("tenant_id", LOWER("email")) WHERE "deleted_at" IS NULL;
