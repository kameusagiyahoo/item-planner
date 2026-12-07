import {clean} from './validation.mjs';
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const canonical=x=>x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
export async function diagnosticRoute(req,env,me){
 const u=new URL(req.url);if(u.pathname!=='/api/diagnostics')return null;
 if(req.method!=='GET')return json({error:'Method not allowed'},405);
 if(me.role!=='admin')return json({error:'管理者のみ確認できます'},403);
 const h=me.householdId,db=env.DB,checks=[];
 const rows=(await db.prepare("SELECT l.ledger_id AS id,l.revision,l.payload IS NOT NULL AS legacyPayload,c.payload AS currentPayload,v.payload AS historyPayload,l.updated_at AS updatedAt,(SELECT MAX(day) FROM planner_daily_backups b WHERE b.household_id=l.household_id AND b.ledger_id=l.ledger_id) AS latestBackup,(SELECT COUNT(*) FROM planner_write_commands w WHERE w.household_id=l.household_id AND w.ledger_id=l.ledger_id) AS commands FROM planner_ledgers l LEFT JOIN planner_current_state c ON c.household_id=l.household_id AND c.ledger_id=l.ledger_id LEFT JOIN planner_versions v ON v.household_id=l.household_id AND v.ledger_id=l.ledger_id AND v.revision=l.revision WHERE l.household_id=? ORDER BY l.ledger_id").bind(h).all()).results;
 for(const r of rows){
  let valid=false,historyMatch=false,count=null,title='台帳';
  try{const state=clean(JSON.parse(r.currentPayload),true);valid=true;title=state.title;count=state.items.length;historyMatch=!!r.historyPayload&&canonical(clean(JSON.parse(r.historyPayload),true))===canonical(state)}catch{}
  let external=env.BACKUPS?'未検証':'未設定';
  if(env.BACKUPS&&r.latestBackup){try{let key='ledgers/'+h+'/'+r.id+'/'+r.latestBackup+'.json';let object=await env.BACKUPS.head(key);external=object?'存在確認済み（復元未検証）':'見つかりません'}catch{external='確認失敗'}}
  checks.push({id:r.id,title,count,revision:r.revision,valid,historyMatch,legacyPayload:!!r.legacyPayload,commands:r.commands,updatedAt:r.updatedAt,latestBackup:r.latestBackup,external});
 }
 let tables=(await db.prepare("SELECT name FROM sqlite_master WHERE name IN ('household_ledgers','planner_items','planner_plans','planner_legacy_insert','planner_legacy_update','planner_write_command')").all()).results.map(x=>x.name);
 return json({appVersion:'7.1.0',schemaVersion:8,checkedAt:new Date().toISOString(),externalConfigured:!!env.BACKUPS,legacyObjects:tables.filter(n=>n!=='planner_write_command'),writerPresent:tables.includes('planner_write_command'),ledgers:checks})
}
