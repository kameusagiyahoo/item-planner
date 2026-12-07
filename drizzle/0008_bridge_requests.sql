-- Scoped proposal keys, no external ledger-write authority.
CREATE TABLE planner_bridge_tokens(
 token_hash TEXT PRIMARY KEY, household_id TEXT NOT NULL, ledger_id TEXT NOT NULL,
 user_id TEXT NOT NULL, label TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 revoked_at INTEGER
);
CREATE INDEX planner_bridge_tokens_scope ON planner_bridge_tokens(household_id,ledger_id);
CREATE TABLE planner_bridge_requests(
 household_id TEXT NOT NULL, request_id TEXT NOT NULL, ledger_id TEXT NOT NULL,
 token_hash TEXT NOT NULL REFERENCES planner_bridge_tokens(token_hash), body TEXT NOT NULL CHECK(json_valid(body)),
 expected_revision INTEGER NOT NULL, item_id TEXT NOT NULL, plan_id TEXT NOT NULL,
 item_name TEXT NOT NULL, category TEXT NOT NULL, use_period TEXT NOT NULL,
 before_qty INTEGER, after_qty INTEGER NOT NULL CHECK(after_qty>=0),
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','applied','rejected')),
 resolved_at INTEGER, resolved_by TEXT, applied_revision INTEGER, approval_nonce TEXT,
 PRIMARY KEY(household_id,request_id)
);
CREATE INDEX planner_bridge_requests_scope ON planner_bridge_requests(household_id,ledger_id,status,created_at);
CREATE TRIGGER revoke_removed_member_bridge_tokens AFTER DELETE ON household_members BEGIN
 UPDATE planner_bridge_tokens SET revoked_at=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE user_id=OLD.user_id AND revoked_at IS NULL;
END;
