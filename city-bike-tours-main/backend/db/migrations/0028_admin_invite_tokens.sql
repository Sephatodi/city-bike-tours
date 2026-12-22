ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "invite_token_hash" text,
  ADD COLUMN IF NOT EXISTS "invite_token_expires_at" timestamptz;

--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_invite_token_expires_at_idx" ON "users" ("invite_token_expires_at");
