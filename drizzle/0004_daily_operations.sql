CREATE TABLE IF NOT EXISTS planner_daily_backups (
 household_id TEXT NOT NULL, ledger_id TEXT NOT NULL, day TEXT NOT NULL, revision INTEGER NOT NULL,
 payload TEXT NOT NULL CHECK(json_valid(payload)), created_at TEXT NOT NULL,
 PRIMARY KEY(household_id,ledger_id,day)
);
CREATE TABLE IF NOT EXISTS planner_movements (
 household_id TEXT NOT NULL, ledger_id TEXT NOT NULL, revision INTEGER NOT NULL, item_id TEXT NOT NULL,
 item_name TEXT NOT NULL, before_qty INTEGER, after_qty INTEGER, reason TEXT NOT NULL, note TEXT NOT NULL,
 created_at TEXT NOT NULL, actor_id TEXT,
 PRIMARY KEY(household_id,ledger_id,revision,item_id)
);
CREATE INDEX IF NOT EXISTS planner_movements_item ON planner_movements(household_id,ledger_id,item_id,revision DESC);
CREATE TRIGGER IF NOT EXISTS planner_quantity_history AFTER UPDATE OF payload ON planner_ledgers
WHEN NEW.payload IS NOT NULL AND OLD.payload IS NOT NULL AND NEW.revision>OLD.revision
BEGIN
 INSERT OR IGNORE INTO planner_movements(household_id,ledger_id,revision,item_id,item_name,before_qty,after_qty,reason,note,created_at,actor_id)
 SELECT NEW.household_id,NEW.ledger_id,NEW.revision,json_extract(n.value,'$.id'),json_extract(n.value,'$.name'),
 json_extract(o.value,'$.have'),json_extract(n.value,'$.have'),
 CASE WHEN json_extract(n.value,'$.movement.id') IS NOT NULL AND json_extract(n.value,'$.movement.id') IS NOT json_extract(o.value,'$.movement.id')
 THEN COALESCE(json_extract(n.value,'$.movement.reason'),'adjust') ELSE 'adjust' END,
 CASE WHEN json_extract(n.value,'$.movement.id') IS NOT NULL AND json_extract(n.value,'$.movement.id') IS NOT json_extract(o.value,'$.movement.id')
 THEN COALESCE(json_extract(n.value,'$.movement.note'),'') ELSE '' END,
 NEW.updated_at,NEW.updated_by
 FROM json_each(NEW.payload,'$.items') n JOIN json_each(OLD.payload,'$.items') o ON json_extract(n.value,'$.id')=json_extract(o.value,'$.id')
 WHERE json_extract(n.value,'$.have') IS NOT json_extract(o.value,'$.have');
END;
-- Keep an initial safety snapshot on upgrade, without rewriting any ledger.
INSERT OR IGNORE INTO planner_daily_backups(household_id,ledger_id,day,revision,payload,created_at)
 SELECT household_id,ledger_id,date('now','+9 hours'),revision,payload,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM planner_ledgers WHERE payload IS NOT NULL;
