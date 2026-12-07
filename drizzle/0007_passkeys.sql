-- Additive migration: no account or ledger data is overwritten.
CREATE TABLE IF NOT EXISTS auth_passkeys (
 credential_id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
 public_key TEXT NOT NULL, counter INTEGER NOT NULL CHECK(counter>=0),
 transports TEXT NOT NULL DEFAULT '[]', label TEXT NOT NULL,
 created_at INTEGER NOT NULL, last_used_at INTEGER,
 rp_origin TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_passkeys_user ON auth_passkeys(user_id);
CREATE TABLE IF NOT EXISTS auth_passkey_challenges (
 id TEXT PRIMARY KEY, challenge TEXT NOT NULL, purpose TEXT NOT NULL CHECK(purpose IN ('register','login')),
 user_id TEXT, session_hash TEXT, origin TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_passkey_challenges_expiry ON auth_passkey_challenges(expires_at);
CREATE TRIGGER IF NOT EXISTS revoke_removed_member_passkeys AFTER DELETE ON household_members BEGIN
 DELETE FROM auth_passkeys WHERE user_id=OLD.user_id;
 DELETE FROM auth_passkey_challenges WHERE user_id=OLD.user_id;
END;
