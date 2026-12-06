CREATE TABLE IF NOT EXISTS ledger (
 id INTEGER PRIMARY KEY CHECK (id=1),
 revision INTEGER NOT NULL CHECK (revision>=1),
 payload TEXT NOT NULL CHECK (json_valid(payload)),
 updated_at TEXT NOT NULL
);
