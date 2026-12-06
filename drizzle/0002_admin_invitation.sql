-- Initial administrator invitation; issued only from the authenticated Cloudflare D1 console.
CREATE TABLE IF NOT EXISTS admin_bootstrap_invites (
 id INTEGER PRIMARY KEY CHECK(id=1),
 token TEXT NOT NULL CHECK(length(token)=64),
 expires_at INTEGER NOT NULL
);
