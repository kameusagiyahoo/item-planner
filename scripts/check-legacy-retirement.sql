-- READ ONLY. Run in the item-planner-native D1 Console, not another DB.
-- This does not delete or change records. Inspect table existence first.
SELECT name,type FROM sqlite_master
WHERE name IN ('household_ledgers','planner_ledgers','planner_daily_backups','planner_legacy_insert','planner_legacy_update')
ORDER BY type,name;

-- Run the following only when household_ledgers still exists.
-- Newer current revisions are expected. Equal revisions must have identical stored payloads.
SELECT COUNT(*) AS legacy_ledgers,
 COALESCE(SUM(CASE WHEN p.household_id IS NULL OR p.payload IS NULL THEN 1 ELSE 0 END),0) AS missing_current,
 COALESCE(SUM(CASE WHEN p.revision<l.revision THEN 1 ELSE 0 END),0) AS current_behind,
 COALESCE(SUM(CASE WHEN p.revision=l.revision AND p.payload IS NOT l.payload THEN 1 ELSE 0 END),0) AS equal_revision_payload_mismatch
FROM household_ledgers l
LEFT JOIN planner_ledgers p ON p.household_id=l.household_id AND p.ledger_id='main';

-- Backups are separate from the old table. This is an aggregate check, not a full restore test.
SELECT COUNT(*) AS current_ledgers,
 COALESCE(SUM(CASE WHEN EXISTS(SELECT 1 FROM planner_daily_backups b WHERE b.household_id=p.household_id AND b.ledger_id=p.ledger_id AND b.payload IS NOT NULL) THEN 0 ELSE 1 END),0) AS without_daily_backup
FROM planner_ledgers p WHERE p.payload IS NOT NULL;
-- All missing/behind/mismatch counts should be zero before considering retirement.
-- Separately verify actual app contents, recent full JSON backup, and no old Worker traffic.
