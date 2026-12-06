INSERT INTO admin_bootstrap_invites (id, token, expires_at)
SELECT 1, lower(hex(randomblob(32))), (unixepoch() + 3600) * 1000
WHERE NOT EXISTS (SELECT 1 FROM bootstrap WHERE id=1)
ON CONFLICT(id) DO UPDATE SET token=excluded.token, expires_at=excluded.expires_at
RETURNING token;
