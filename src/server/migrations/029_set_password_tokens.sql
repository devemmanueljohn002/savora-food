-- Savora Food — set password token (single-use, 48h expiry)
-- One row per password-reset/set-password request per user.

CREATE TABLE IF NOT EXISTS set_password_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_set_password_tokens_hash
  ON set_password_tokens (token_hash);
CREATE INDEX IF NOT EXISTS idx_set_password_tokens_user
  ON set_password_tokens (user_id);

COMMENT ON TABLE set_password_tokens IS 'Single-use set-password tokens, 48h expiry, one per user at a time.';