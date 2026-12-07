import {clean} from './validation.mjs';
const enc=new TextEncoder(),VERSION='app-bridge-v1',DAY=86400000;
const idOK=x=>typeof x==='string'&&x.length>0&&x.length<=200;
const ledgerOK=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const fields=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const qty=x=>x===null||Number.isSafeInteger(x)&&x>=0;
const current=async(db,h,id)=>{let r=await db.prepare('SELECT revision,payload FROM planner_current_state WHERE household_id=? AND ledger_id=?').bind(h,id).first();return r?.payload?{revision:r.revision,state:clean(JSON.parse(r.payload),true)}:null};
const activeToken=(db,h,t,now)=>db.prepare("SELECT t.* FROM planner_bridge_tokens t JOIN household_members m ON m.user_id=t.user_id AND m.household_id=t.household_id AND m.role='admin' WHERE t.token_hash=? AND t.household_id=? AND t.revoked_at IS NULL AND t.expires_at>?").bind(t,h,now).first();
const view=(r,now)=>({requestId:r.request_id,ledgerId:r.ledger_id,revision:r.expected_revision,itemId:r.item_id,planId:r.plan_id,name:r.item_name,category:r.category,period:r.use_period,before:r.before_qty,value:r.after_qty,status:r.status==='pending'&&r.expires_at<=now?'expired':r.status,createdAt:r.created_at,expiresAt:r.expires_at,appliedRevision:r.applied_revision});
const find=async(db,h,id)=>db.prepare('SELECT * FROM planner_bridge_requests WHERE household_id=? AND request_id=?').bind(h,id).first();
export async function externalBridge(req,env,ctx){
 const {reply,fail,body,hash,limit}=ctx,db=env.DB,now=Date.now();
 if(req.method!=='POST')return fail('Method not allowed',405);
 if(req.headers.has('Origin'))return fail('Origin not allowed',403);
 const auth=req.headers.get('Authorization')||'';
 if(!/^Bearer [a-f0-9]{64}$/.test(auth))return fail('Unauthorized',401);
 const th=await hash(auth.slice(7));
 const key=await db.prepare("SELECT t.* FROM planner_bridge_tokens t JOIN household_members m ON m.user_id=t.user_id AND m.household_id=t.household_id AND m.role='admin' WHERE t.token_hash=? AND t.revoked_at IS NULL AND t.expires_at>?").bind(th,now).first();
 if(!key)return fail('Unauthorized',401);
 if(!await limit(db,req,'bridge',th))return fail('Rate limited',429);
 const x=await body(req,16384);
 if(!fields(x,['version','requestId','app','operation','arguments'])||x.version!==VERSION||!uuid(x.requestId)||x.app!=='item-planner'||!obj(x.arguments))return fail('Invalid request');
 const h=key.household_id,id=key.ledger_id,a=x.arguments;
 const answer=result=>reply({version:VERSION,requestId:x.requestId,app:x.app,operation:x.operation,ok:true,result});
 if(x.operation==='search_items'){
  if(!fields(a,['query','period'])||typeof a.query!=='string'||a.query.length>200||typeof a.period!=='string'||a.period.length>100)return fail('Invalid search');
  let c=await current(db,h,id);if(!c)return fail('Ledger not found',404);
  const items=new Map(c.state.items.map(i=>[i.id,i])),query=a.query.toLowerCase(),rows=[];
  for(const p of c.state.plans){let i=items.get(p.itemId);if((!query||i.name.toLowerCase().includes(query))&&(!a.period||p.use===a.period))rows.push({itemId:i.id,planId:p.id,name:i.name,category:i.category,period:p.use,have:i.have,need:p.need})}
  return answer({ledgerId:id,revision:c.revision,total:rows.length,rows:rows.slice(0,100),truncated:rows.length>100})
 }
 if(x.operation==='get_request_status'){
  if(!fields(a,['requestId'])||!uuid(a.requestId))return fail('Invalid request ID');
  const r=await find(db,h,a.requestId);if(!r||r.token_hash!==th||r.ledger_id!==id)return fail('Request not found',404);
  return answer(view(r,now))
 }
 if(x.operation!=='propose_set_quantity')return fail('Operation denied',403);
 if(!fields(a,['revision','itemId','planId','before','value'])||!Number.isSafeInteger(a.revision)||a.revision<1||!idOK(a.itemId)||!idOK(a.planId)||!qty(a.before)||a.value===null||!qty(a.value)||a.before===a.value)return fail('Invalid quantity change');
 // Deterministic body: the same request ID cannot be reused with different arguments.
 const canonical=JSON.stringify([a.revision,a.itemId,a.planId,a.before,a.value]);
 const prior=await find(db,h,x.requestId);
 if(prior){if(prior.token_hash!==th||prior.ledger_id!==id||prior.body!==canonical)return fail('Request ID conflict',409);return answer(view(prior,now))}
 let c=await current(db,h,id);if(!c||c.state.archived)return fail('Ledger unavailable',404);
 if(c.revision!==a.revision)return fail('Revision conflict',409);
 let i=c.state.items.find(i=>i.id===a.itemId),p=c.state.plans.find(p=>p.id===a.planId);
 if(!i||!p||p.itemId!==i.id||i.have!==a.before)return fail('Item, plan or quantity conflict',409);
 const pending=await db.prepare("SELECT COUNT(*) n FROM planner_bridge_requests WHERE household_id=? AND ledger_id=? AND status='pending' AND expires_at>?").bind(h,id,now).first();if(pending.n>=50)return fail('Too many pending requests',429);
 await db.prepare("INSERT OR IGNORE INTO planner_bridge_requests(household_id,request_id,ledger_id,token_hash,body,expected_revision,item_id,plan_id,item_name,category,use_period,before_qty,after_qty,created_at,expires_at,status) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending' WHERE EXISTS(SELECT 1 FROM planner_bridge_tokens t JOIN household_members m ON m.user_id=t.user_id AND m.household_id=t.household_id AND m.role='admin' WHERE t.token_hash=? AND t.revoked_at IS NULL AND t.expires_at>?)").bind(h,x.requestId,id,th,canonical,a.revision,i.id,p.id,i.name,i.category,p.use,i.have,a.value,now,Math.min(now+DAY,key.expires_at),th,Date.now()).run();
 const saved=await find(db,h,x.requestId);if(!saved||saved.token_hash!==th||saved.ledger_id!==id||saved.body!==canonical)return fail('Request conflict',409);
 return answer(view(saved,now))
}
export async function bridgeAdmin(req,env,me,ctx){
 const u=new URL(req.url),path=u.pathname.slice('/api/bridge/'.length),db=env.DB,h=me.householdId,now=Date.now(),id=u.searchParams.get('id')||'main';
 const {reply,fail,body,hash,token}=ctx;
 if(me.role!=='admin')return fail('管理者のみ操作できます',403);
 if(!ledgerOK(id))return fail('台帳ID不正');
 if(path==='tokens'&&req.method==='GET'){
  let rows=(await db.prepare("SELECT substr(token_hash,1,16) AS id,label,created_at AS createdAt,expires_at AS expiresAt FROM planner_bridge_tokens WHERE household_id=? AND ledger_id=? AND user_id=? AND revoked_at IS NULL AND expires_at>? ORDER BY created_at DESC").bind(h,id,me.userId,now).all()).results;
  return reply({tokens:rows})
 }
 if(path==='tokens'&&req.method==='POST'){
  let x=await body(req,16384);if(!await current(db,h,id))return fail('保存済み台帳が必要です',404);
  let t=token(),th=await hash(t),label=String(x.label||'App Bridge').slice(0,80);
  let r=await db.prepare("INSERT INTO planner_bridge_tokens(token_hash,household_id,ledger_id,user_id,label,created_at,expires_at) SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM planner_bridge_tokens WHERE household_id=? AND ledger_id=? AND revoked_at IS NULL AND expires_at>?)<5").bind(th,h,id,me.userId,label,now,now+30*DAY,h,id,now).run();
  return r.meta.changes===1?reply({token:t,endpoint:u.origin+'/bridge/v1',ledgerId:id,expiresAt:now+30*DAY},201):fail('有効キーは5件まで',409)
 }
 if(path==='revoke'&&req.method==='POST'){
  let x=await body(req,16384);if(typeof x.id!=='string'||!/^[a-f0-9]{16}$/.test(x.id))return fail('キーID不正');
  await db.prepare("UPDATE planner_bridge_tokens SET revoked_at=? WHERE household_id=? AND ledger_id=? AND user_id=? AND substr(token_hash,1,16)=? AND revoked_at IS NULL").bind(now,h,id,me.userId,x.id).run();return reply({ok:true})
 }
 if(path==='requests'&&req.method==='GET'){
  let rows=(await db.prepare('SELECT * FROM planner_bridge_requests WHERE household_id=? AND ledger_id=? ORDER BY created_at DESC LIMIT 100').bind(h,id).all()).results;
  return reply({requests:rows.map(r=>view(r,now))})
 }
 if(!['approve','reject'].includes(path)||req.method!=='POST')return fail('Not found',404);
 const x=await body(req,16384);if(!uuid(x.requestId))return fail('依頼ID不正');
 const r=await find(db,h,x.requestId);if(!r||r.ledger_id!==id)return fail('依頼が見つかりません',404);
 if(r.status!=='pending')return reply(view(r,now));
 if(path==='reject'){
  await db.prepare("UPDATE planner_bridge_requests SET status='rejected',resolved_at=?,resolved_by=? WHERE household_id=? AND request_id=? AND status='pending'").bind(now,me.userId,h,r.request_id).run();return reply(view(await find(db,h,r.request_id),now))
 }
 if(r.expires_at<=now||!await activeToken(db,h,r.token_hash,now))return fail('期限切れまたはキー失効です',409);
 const c=await current(db,h,id);if(!c||c.state.archived||c.revision!==r.expected_revision)return fail('台帳が更新されています。新しい変更案を作成してください',409);
 const i=c.state.items.find(i=>i.id===r.item_id),p=c.state.plans.find(p=>p.id===r.plan_id);
 if(!i||!p||p.itemId!==i.id||i.have!==r.before_qty||i.name!==r.item_name||p.use!==r.use_period)return fail('対象が変わりました',409);
 i.have=r.after_qty;i.movement={id:crypto.randomUUID(),reason:'adjust',note:'App Bridge承認 '+r.request_id};const next=clean(c.state),payload=JSON.stringify(next);if(enc.encode(payload).length>500000)return fail('台帳が大きすぎます',413);
 const nonce=crypto.randomUUID(),at=Date.now();
 try{
  // Both status and ledger write are committed atomically. CAS failures roll back the status.
  let results=await db.batch([
   db.prepare("UPDATE planner_bridge_requests SET status='applied',resolved_at=?,resolved_by=?,applied_revision=?,approval_nonce=? WHERE household_id=? AND request_id=? AND ledger_id=? AND status='pending' AND expires_at>? AND EXISTS(SELECT 1 FROM planner_bridge_tokens t JOIN household_members m ON m.user_id=t.user_id AND m.household_id=t.household_id AND m.role='admin' WHERE t.token_hash=planner_bridge_requests.token_hash AND t.revoked_at IS NULL AND t.expires_at>?) AND EXISTS(SELECT 1 FROM household_members WHERE household_id=? AND user_id=? AND role='admin')").bind(at,me.userId,c.revision+1,nonce,h,r.request_id,id,at,at,h,me.userId),
   db.prepare("INSERT INTO planner_write_commands(command_id,household_id,ledger_id,expected_revision,payload,updated_at,updated_by) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM planner_bridge_requests WHERE household_id=? AND request_id=? AND approval_nonce=?)").bind(nonce,h,id,c.revision,payload,next.updated,me.userId,h,r.request_id,nonce)
  ]);
  if(results[0].meta.changes!==1){let latest=await find(db,h,r.request_id);return latest?.status==='applied'?reply(view(latest,Date.now())):fail('依頼の状態が変わりました',409)}
 }catch(e){if(String(e?.message||e).includes('planner_revision_conflict'))return fail('台帳が更新されています',409);throw e}
 return reply(view(await find(db,h,r.request_id),Date.now()))
}
