import {clean} from './validation.mjs';
import {reminders,consumptionForecast} from './model.mjs';
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const dayOf=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const idOK=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
export async function dailyBackup(env,now=Date.now()){
 const db=env.DB,day=dayOf(now),created=new Date(now).toISOString();
 await db.prepare('INSERT OR IGNORE INTO planner_daily_backups(household_id,ledger_id,day,revision,payload,created_at) SELECT household_id,ledger_id,?,revision,payload,? FROM planner_current_state WHERE payload IS NOT NULL').bind(day,created).run();
 const cutoff=dayOf(now-29*86400000);
 await db.prepare('DELETE FROM planner_daily_backups WHERE day<?').bind(cutoff).run();
 if(env.BACKUPS){
  // Fixed keys make retries idempotent; private bucket only. Exclude authentication material.
  let rows=(await db.prepare('SELECT household_id,ledger_id,day,revision,payload,created_at FROM planner_daily_backups WHERE day=?').bind(day).all()).results;
  for(const r of rows){const key='ledgers/'+r.household_id+'/'+r.ledger_id+'/'+day+'.json';await env.BACKUPS.put(key,JSON.stringify({format:'item-planner-backup-v1',day,revision:r.revision,state:JSON.parse(r.payload),createdAt:r.created_at}),{httpMetadata:{contentType:'application/json'}})}
 }
 return {day}
}
export async function operationsRoute(req,env,me,body){
 const u=new URL(req.url),path=u.pathname,db=env.DB,h=me.householdId,id=u.searchParams.get('id')||'main';
 if(!['/api/movements','/api/backups','/api/backups/version','/api/reminders','/api/forecast','/api/purchase-summary'].includes(path))return null;
 if(!idOK(id))return json({error:'台帳IDが不正です'},400);
 const row=await db.prepare('SELECT revision,payload FROM planner_current_state WHERE household_id=? AND ledger_id=?').bind(h,id).first();
 if(!row)return json({error:'台帳が見つかりません'},404);
 if(path==='/api/movements'&&req.method==='GET'){
  let item=u.searchParams.get('itemId')||'',offset=Math.max(0,Math.min(100000,Math.floor(Number(u.searchParams.get('offset'))||0)));
  let q=await db.prepare("SELECT m.revision,m.item_id AS itemId,m.item_name AS name,m.before_qty AS beforeQty,m.after_qty AS afterQty,m.reason,m.note,m.purchase_amount AS amount,m.created_at AS createdAt,u.email AS actor FROM planner_movements m LEFT JOIN users u ON u.id=m.actor_id WHERE m.household_id=? AND m.ledger_id=? AND (?='' OR m.item_id=?) ORDER BY m.revision DESC,m.item_id LIMIT 101 OFFSET ?").bind(h,id,item,item,offset).all();return json({movements:q.results.slice(0,100),nextOffset:q.results.length>100?offset+100:null})
 }
 if(path==='/api/reminders'&&req.method==='GET'){const s=row.payload?clean(JSON.parse(row.payload),true):null;return json({day:dayOf(Date.now()),reminders:s&&!s.archived?reminders(s):[]})}
 if(path==='/api/forecast'&&req.method==='GET'){
  let now=Date.now(),q=await db.prepare("SELECT item_id AS itemId,before_qty AS beforeQty,after_qty AS afterQty,reason,created_at AS createdAt FROM planner_movements WHERE household_id=? AND ledger_id=? AND created_at>=? ORDER BY created_at DESC").bind(h,id,new Date(now-30*86400000).toISOString()).all();
  return json({forecast:consumptionForecast(clean(JSON.parse(row.payload),true),q.results,now),windowDays:30})
 }
 if(path==='/api/purchase-summary'&&req.method==='GET'){
  let q=await db.prepare("SELECT COALESCE(SUM(purchase_amount),0) AS total,COUNT(*) AS events,COALESCE(SUM(CASE WHEN purchase_amount IS NULL THEN 1 ELSE 0 END),0) AS unknown FROM planner_movements WHERE household_id=? AND ledger_id=? AND reason='purchase'").bind(h,id).first();
  return json(q)
 }
 if(path==='/api/backups'&&req.method==='GET'){
  let q=await db.prepare('SELECT day,revision,created_at AS createdAt FROM planner_daily_backups WHERE household_id=? AND ledger_id=? ORDER BY day DESC LIMIT 30').bind(h,id).all();return json({backups:q.results,externalConfigured:!!env.BACKUPS})
 }
 if(path==='/api/backups'&&req.method==='POST'){
  if(me.role!=='admin')return json({error:'管理者のみ作成できます'},403);
  let day=dayOf(Date.now()),created=new Date().toISOString();
  await db.prepare('INSERT OR IGNORE INTO planner_daily_backups(household_id,ledger_id,day,revision,payload,created_at) SELECT household_id,ledger_id,?,revision,payload,? FROM planner_current_state WHERE household_id=? AND ledger_id=? AND payload IS NOT NULL').bind(day,created,h,id).run();
  let b=await db.prepare('SELECT revision,payload,created_at FROM planner_daily_backups WHERE household_id=? AND ledger_id=? AND day=?').bind(h,id,day).first();
  if(b&&env.BACKUPS)await env.BACKUPS.put('ledgers/'+h+'/'+id+'/'+day+'.json',JSON.stringify({format:'item-planner-backup-v1',day,revision:b.revision,state:JSON.parse(b.payload),createdAt:b.created_at}),{httpMetadata:{contentType:'application/json'}});
  return json({ok:true,day,revision:b?.revision??null,externalConfigured:!!env.BACKUPS})
 }
 if(path==='/api/backups/version'&&req.method==='GET'){
  let day=u.searchParams.get('day');if(!validDay(day))return json({error:'日付不正'},400);
  let b=await db.prepare('SELECT revision,payload,created_at FROM planner_daily_backups WHERE household_id=? AND ledger_id=? AND day=?').bind(h,id,day).first();
  if(!b)return json({error:'バックアップが見つかりません'},404);
  return json({day,revision:b.revision,state:clean(JSON.parse(b.payload),true),createdAt:b.created_at})
 }
 return json({error:'Method not allowed'},405)
}
