CREATE TABLE IF NOT EXISTS planner_ledger_meta (household_id TEXT NOT NULL,ledger_id TEXT NOT NULL,title TEXT NOT NULL,current_period TEXT NOT NULL,base_date TEXT NOT NULL,period_mode TEXT NOT NULL,archived INTEGER NOT NULL,budget_enabled INTEGER NOT NULL,budget INTEGER,PRIMARY KEY(household_id,ledger_id));
CREATE TABLE IF NOT EXISTS planner_period_rows (household_id TEXT NOT NULL,ledger_id TEXT NOT NULL,name TEXT NOT NULL,ordinal INTEGER NOT NULL,start_day INTEGER,end_day INTEGER,PRIMARY KEY(household_id,ledger_id,name));
CREATE TABLE IF NOT EXISTS planner_item_rows (household_id TEXT NOT NULL,ledger_id TEXT NOT NULL,item_id TEXT NOT NULL,ordinal INTEGER NOT NULL,name TEXT NOT NULL,category TEXT NOT NULL,have INTEGER,memo TEXT NOT NULL,notes TEXT NOT NULL,kind TEXT NOT NULL,movement TEXT,unit_price INTEGER,PRIMARY KEY(household_id,ledger_id,item_id));
CREATE TABLE IF NOT EXISTS planner_plan_rows (household_id TEXT NOT NULL,ledger_id TEXT NOT NULL,plan_id TEXT NOT NULL,ordinal INTEGER NOT NULL,item_id TEXT NOT NULL,need INTEGER,buy TEXT NOT NULL,use_period TEXT NOT NULL,notes TEXT NOT NULL,PRIMARY KEY(household_id,ledger_id,plan_id));
CREATE TABLE IF NOT EXISTS planner_goal_rows (household_id TEXT NOT NULL,ledger_id TEXT NOT NULL,goal_id TEXT NOT NULL,ordinal INTEGER NOT NULL,name TEXT NOT NULL,note TEXT NOT NULL,PRIMARY KEY(household_id,ledger_id,goal_id));
CREATE TABLE IF NOT EXISTS planner_goal_plan_rows (household_id TEXT NOT NULL,ledger_id TEXT NOT NULL,goal_id TEXT NOT NULL,ordinal INTEGER NOT NULL,plan_id TEXT NOT NULL,PRIMARY KEY(household_id,ledger_id,goal_id,plan_id));
CREATE TABLE IF NOT EXISTS planner_goal_dependency_rows (household_id TEXT NOT NULL,ledger_id TEXT NOT NULL,goal_id TEXT NOT NULL,ordinal INTEGER NOT NULL,requires_id TEXT NOT NULL,PRIMARY KEY(household_id,ledger_id,goal_id,requires_id));
CREATE INDEX IF NOT EXISTS planner_plan_rows_item ON planner_plan_rows(household_id,ledger_id,item_id);
CREATE TRIGGER IF NOT EXISTS planner_relational_insert AFTER INSERT ON planner_ledgers WHEN NEW.payload IS NOT NULL BEGIN
DELETE FROM planner_goal_dependency_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_goal_plan_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_goal_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_plan_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_item_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_period_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_ledger_meta WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
INSERT INTO planner_ledger_meta(household_id,ledger_id,title,current_period,base_date,period_mode,archived,budget_enabled,budget) SELECT NEW.household_id,NEW.ledger_id,json_extract(NEW.payload,'$.title'),COALESCE(json_extract(NEW.payload,'$.current'),''),COALESCE(json_extract(NEW.payload,'$.baseDate'),''),COALESCE(json_extract(NEW.payload,'$.periodMode'),'manual'),COALESCE(json_extract(NEW.payload,'$.archived'),0),COALESCE(json_extract(NEW.payload,'$.budgetEnabled'),0),json_extract(NEW.payload,'$.budget');
INSERT INTO planner_period_rows(household_id,ledger_id,name,ordinal,start_day,end_day) SELECT NEW.household_id,NEW.ledger_id,p.value,CAST(p.key AS INTEGER),json_extract(r.value,'$.start'),json_extract(r.value,'$.end') FROM json_each(NEW.payload,'$.periods') p LEFT JOIN json_each(NEW.payload,'$.periodRanges') r ON r.key=p.value;
INSERT INTO planner_item_rows(household_id,ledger_id,item_id,ordinal,name,category,have,memo,notes,kind,movement,unit_price) SELECT NEW.household_id,NEW.ledger_id,json_extract(i.value,'$.id'),CAST(i.key AS INTEGER),json_extract(i.value,'$.name'),json_extract(i.value,'$.category'),json_extract(i.value,'$.have'),json_extract(i.value,'$.memo'),json_extract(i.value,'$.notes'),COALESCE(json_extract(i.value,'$.kind'),'reusable'),json_extract(i.value,'$.movement'),json_extract(i.value,'$.unitPrice') FROM json_each(NEW.payload,'$.items') i;
INSERT INTO planner_plan_rows(household_id,ledger_id,plan_id,ordinal,item_id,need,buy,use_period,notes) SELECT NEW.household_id,NEW.ledger_id,json_extract(p.value,'$.id'),CAST(p.key AS INTEGER),json_extract(p.value,'$.itemId'),json_extract(p.value,'$.need'),json_extract(p.value,'$.buy'),json_extract(p.value,'$.use'),json_extract(p.value,'$.notes') FROM json_each(NEW.payload,'$.plans') p;
INSERT INTO planner_goal_rows(household_id,ledger_id,goal_id,ordinal,name,note) SELECT NEW.household_id,NEW.ledger_id,json_extract(g.value,'$.id'),CAST(g.key AS INTEGER),json_extract(g.value,'$.name'),COALESCE(json_extract(g.value,'$.note'),'') FROM json_each(NEW.payload,'$.groups') g;
INSERT INTO planner_goal_plan_rows(household_id,ledger_id,goal_id,ordinal,plan_id) SELECT NEW.household_id,NEW.ledger_id,json_extract(g.value,'$.id'),CAST(p.key AS INTEGER),p.value FROM json_each(NEW.payload,'$.groups') g,json_each(g.value,'$.planIds') p;
INSERT INTO planner_goal_dependency_rows(household_id,ledger_id,goal_id,ordinal,requires_id) SELECT NEW.household_id,NEW.ledger_id,json_extract(g.value,'$.id'),CAST(d.key AS INTEGER),d.value FROM json_each(NEW.payload,'$.groups') g,json_each(g.value,'$.requires') d;
END;
CREATE TRIGGER IF NOT EXISTS planner_relational_update AFTER UPDATE ON planner_ledgers WHEN NEW.payload IS NOT NULL BEGIN
DELETE FROM planner_goal_dependency_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_goal_plan_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_goal_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_plan_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_item_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_period_rows WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
DELETE FROM planner_ledger_meta WHERE household_id=NEW.household_id AND ledger_id=NEW.ledger_id;
INSERT INTO planner_ledger_meta(household_id,ledger_id,title,current_period,base_date,period_mode,archived,budget_enabled,budget) SELECT NEW.household_id,NEW.ledger_id,json_extract(NEW.payload,'$.title'),COALESCE(json_extract(NEW.payload,'$.current'),''),COALESCE(json_extract(NEW.payload,'$.baseDate'),''),COALESCE(json_extract(NEW.payload,'$.periodMode'),'manual'),COALESCE(json_extract(NEW.payload,'$.archived'),0),COALESCE(json_extract(NEW.payload,'$.budgetEnabled'),0),json_extract(NEW.payload,'$.budget');
INSERT INTO planner_period_rows(household_id,ledger_id,name,ordinal,start_day,end_day) SELECT NEW.household_id,NEW.ledger_id,p.value,CAST(p.key AS INTEGER),json_extract(r.value,'$.start'),json_extract(r.value,'$.end') FROM json_each(NEW.payload,'$.periods') p LEFT JOIN json_each(NEW.payload,'$.periodRanges') r ON r.key=p.value;
INSERT INTO planner_item_rows(household_id,ledger_id,item_id,ordinal,name,category,have,memo,notes,kind,movement,unit_price) SELECT NEW.household_id,NEW.ledger_id,json_extract(i.value,'$.id'),CAST(i.key AS INTEGER),json_extract(i.value,'$.name'),json_extract(i.value,'$.category'),json_extract(i.value,'$.have'),json_extract(i.value,'$.memo'),json_extract(i.value,'$.notes'),COALESCE(json_extract(i.value,'$.kind'),'reusable'),json_extract(i.value,'$.movement'),json_extract(i.value,'$.unitPrice') FROM json_each(NEW.payload,'$.items') i;
INSERT INTO planner_plan_rows(household_id,ledger_id,plan_id,ordinal,item_id,need,buy,use_period,notes) SELECT NEW.household_id,NEW.ledger_id,json_extract(p.value,'$.id'),CAST(p.key AS INTEGER),json_extract(p.value,'$.itemId'),json_extract(p.value,'$.need'),json_extract(p.value,'$.buy'),json_extract(p.value,'$.use'),json_extract(p.value,'$.notes') FROM json_each(NEW.payload,'$.plans') p;
INSERT INTO planner_goal_rows(household_id,ledger_id,goal_id,ordinal,name,note) SELECT NEW.household_id,NEW.ledger_id,json_extract(g.value,'$.id'),CAST(g.key AS INTEGER),json_extract(g.value,'$.name'),COALESCE(json_extract(g.value,'$.note'),'') FROM json_each(NEW.payload,'$.groups') g;
INSERT INTO planner_goal_plan_rows(household_id,ledger_id,goal_id,ordinal,plan_id) SELECT NEW.household_id,NEW.ledger_id,json_extract(g.value,'$.id'),CAST(p.key AS INTEGER),p.value FROM json_each(NEW.payload,'$.groups') g,json_each(g.value,'$.planIds') p;
INSERT INTO planner_goal_dependency_rows(household_id,ledger_id,goal_id,ordinal,requires_id) SELECT NEW.household_id,NEW.ledger_id,json_extract(g.value,'$.id'),CAST(d.key AS INTEGER),d.value FROM json_each(NEW.payload,'$.groups') g,json_each(g.value,'$.requires') d;
END;
-- Backfill without advancing revisions or altering existing history.
UPDATE planner_ledgers SET payload=payload WHERE payload IS NOT NULL;
CREATE VIEW IF NOT EXISTS planner_current_state AS
SELECT l.household_id,l.ledger_id,l.revision,l.updated_at,l.updated_by,
json_object('version',1,'title',m.title,'current',m.current_period,'baseDate',m.base_date,'periodMode',m.period_mode,
 'archived',json(CASE WHEN m.archived THEN 'true' ELSE 'false' END),
 'budgetEnabled',json(CASE WHEN m.budget_enabled THEN 'true' ELSE 'false' END),'budget',m.budget,'updated',l.updated_at,
 'periods',json(COALESCE((SELECT json_group_array(name) FROM (SELECT name FROM planner_period_rows p WHERE p.household_id=l.household_id AND p.ledger_id=l.ledger_id ORDER BY ordinal)), '[]')),
 'periodRanges',json(COALESCE((SELECT json_group_object(name,json_object('start',start_day,'end',end_day)) FROM planner_period_rows p WHERE p.household_id=l.household_id AND p.ledger_id=l.ledger_id AND start_day IS NOT NULL AND end_day IS NOT NULL),'{}')),
 'items',json(COALESCE((SELECT json_group_array(json(x)) FROM (SELECT json_object('id',item_id,'name',name,'category',category,'have',have,'memo',memo,'notes',json(notes),'kind',kind,'movement',json(movement),'unitPrice',unit_price) x FROM planner_item_rows i WHERE i.household_id=l.household_id AND i.ledger_id=l.ledger_id ORDER BY ordinal)),'[]')),
 'plans',json(COALESCE((SELECT json_group_array(json(x)) FROM (SELECT json_object('id',plan_id,'itemId',item_id,'need',need,'buy',buy,'use',use_period,'notes',json(notes)) x FROM planner_plan_rows p WHERE p.household_id=l.household_id AND p.ledger_id=l.ledger_id ORDER BY ordinal)),'[]')),
 'groups',json(COALESCE((SELECT json_group_array(json(x)) FROM (SELECT json_object('id',goal_id,'name',name,'note',note,
  'planIds',json(COALESCE((SELECT json_group_array(plan_id) FROM (SELECT plan_id FROM planner_goal_plan_rows gp WHERE gp.household_id=g.household_id AND gp.ledger_id=g.ledger_id AND gp.goal_id=g.goal_id ORDER BY ordinal)),'[]')),
  'requires',json(COALESCE((SELECT json_group_array(requires_id) FROM (SELECT requires_id FROM planner_goal_dependency_rows gd WHERE gd.household_id=g.household_id AND gd.ledger_id=g.ledger_id AND gd.goal_id=g.goal_id ORDER BY ordinal)),'[]'))) x
  FROM planner_goal_rows g WHERE g.household_id=l.household_id AND g.ledger_id=l.ledger_id ORDER BY ordinal)),'[]'))
 ) AS payload
FROM planner_ledgers l JOIN planner_ledger_meta m ON m.household_id=l.household_id AND m.ledger_id=l.ledger_id;
