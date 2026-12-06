CREATE TABLE IF NOT EXISTS planner_ledgers (
 household_id TEXT NOT NULL REFERENCES households(id), ledger_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=0),
 payload TEXT CHECK(payload IS NULL OR json_valid(payload)), updated_at TEXT NOT NULL, updated_by TEXT,
 PRIMARY KEY(household_id,ledger_id)
);
CREATE TABLE IF NOT EXISTS planner_versions (
 household_id TEXT NOT NULL, ledger_id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), updated_at TEXT NOT NULL, updated_by TEXT,
 PRIMARY KEY(household_id,ledger_id,revision)
);
CREATE TABLE IF NOT EXISTS planner_items (
 household_id TEXT NOT NULL, ledger_id TEXT NOT NULL, item_id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)),
 PRIMARY KEY(household_id,ledger_id,item_id)
);
CREATE TABLE IF NOT EXISTS planner_plans (
 household_id TEXT NOT NULL, ledger_id TEXT NOT NULL, plan_id TEXT NOT NULL, item_id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)),
 PRIMARY KEY(household_id,ledger_id,plan_id)
);
CREATE INDEX IF NOT EXISTS planner_plans_item ON planner_plans(household_id,ledger_id,item_id);
CREATE TABLE IF NOT EXISTS planner_agent_tokens (
 token_hash TEXT PRIMARY KEY, household_id TEXT NOT NULL, user_id TEXT NOT NULL, label TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS planner_agent_tokens_user ON planner_agent_tokens(user_id);
CREATE TRIGGER IF NOT EXISTS planner_project_insert AFTER INSERT ON planner_ledgers
WHEN NEW.payload IS NOT NULL
BEGIN
 INSERT OR IGNORE INTO planner_versions(household_id,ledger_id,revision,payload,updated_at,updated_by) VALUES(NEW.household_id,NEW.ledger_id,NEW.revision,NEW.payload,NEW.updated_at,NEW.updated_by);
 DELETE FROM planner_versions WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id AND revision<NEW.revision-99;
 DELETE FROM planner_plans WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id AND plan_id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(NEW.payload,'$.plans'));
 DELETE FROM planner_items WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id AND item_id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(NEW.payload,'$.items'));
 INSERT INTO planner_items(household_id,ledger_id,item_id,payload)
 SELECT NEW.household_id,NEW.ledger_id,json_extract(value,'$.id'),json(value) FROM json_each(NEW.payload,'$.items') WHERE 1
 ON CONFLICT(household_id,ledger_id,item_id) DO UPDATE SET payload=excluded.payload WHERE payload<>excluded.payload;
 INSERT INTO planner_plans(household_id,ledger_id,plan_id,item_id,payload)
 SELECT NEW.household_id,NEW.ledger_id,json_extract(value,'$.id'),json_extract(value,'$.itemId'),json(value) FROM json_each(NEW.payload,'$.plans') WHERE 1
 ON CONFLICT(household_id,ledger_id,plan_id) DO UPDATE SET payload=excluded.payload,item_id=excluded.item_id WHERE payload<>excluded.payload;
END;
CREATE TRIGGER IF NOT EXISTS planner_project_update AFTER UPDATE ON planner_ledgers
WHEN NEW.payload IS NOT NULL
BEGIN
 INSERT OR IGNORE INTO planner_versions(household_id,ledger_id,revision,payload,updated_at,updated_by) VALUES(NEW.household_id,NEW.ledger_id,NEW.revision,NEW.payload,NEW.updated_at,NEW.updated_by);
 DELETE FROM planner_versions WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id AND revision<NEW.revision-99;
 DELETE FROM planner_plans WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id AND plan_id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(NEW.payload,'$.plans'));
 DELETE FROM planner_items WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id AND item_id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(NEW.payload,'$.items'));
 INSERT INTO planner_items(household_id,ledger_id,item_id,payload)
 SELECT NEW.household_id,NEW.ledger_id,json_extract(value,'$.id'),json(value) FROM json_each(NEW.payload,'$.items') WHERE 1
 ON CONFLICT(household_id,ledger_id,item_id) DO UPDATE SET payload=excluded.payload WHERE payload<>excluded.payload;
 INSERT INTO planner_plans(household_id,ledger_id,plan_id,item_id,payload)
 SELECT NEW.household_id,NEW.ledger_id,json_extract(value,'$.id'),json_extract(value,'$.itemId'),json(value) FROM json_each(NEW.payload,'$.plans') WHERE 1
 ON CONFLICT(household_id,ledger_id,plan_id) DO UPDATE SET payload=excluded.payload,item_id=excluded.item_id WHERE payload<>excluded.payload;
END;
INSERT OR IGNORE INTO planner_ledgers(household_id,ledger_id,revision,payload,updated_at)
 SELECT household_id,'main',revision,payload,updated_at FROM household_ledgers;
CREATE TRIGGER IF NOT EXISTS planner_legacy_insert AFTER INSERT ON household_ledgers BEGIN
 INSERT INTO planner_ledgers(household_id,ledger_id,revision,payload,updated_at)
 VALUES(NEW.household_id,'main',NEW.revision,NEW.payload,NEW.updated_at)
 ON CONFLICT(household_id,ledger_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,updated_at=excluded.updated_at WHERE planner_ledgers.revision<excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS planner_legacy_update AFTER UPDATE ON household_ledgers BEGIN
 INSERT INTO planner_ledgers(household_id,ledger_id,revision,payload,updated_at)
 VALUES(NEW.household_id,'main',NEW.revision,NEW.payload,NEW.updated_at)
 ON CONFLICT(household_id,ledger_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,updated_at=excluded.updated_at WHERE planner_ledgers.revision<excluded.revision;
END;
