import {clean} from './validation.mjs';
import {mergeLedger,assess,activePeriods,applyDelta,copyLedger} from './model.mjs';
const encoder=new TextEncoder(),MAX=500000;
const resp=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const err=(error,status=400,extra={})=>resp({error,...extra},status);
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const idOK=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
const get=async(db,h,id)=>{let r=await db.prepare('SELECT revision,payload,updated_at FROM planner_current_state WHERE household_id=? AND ledger_id=?').bind(h,id).first();return r?{revision:r.revision,state:r.payload?clean(JSON.parse(r.payload),true):null,updatedAt:r.updated_at}:id==='main'?{revision:0,state:null,updatedAt:null}:null};
const list=async(db,h)=>{let r=await db.prepare("SELECT ledger_id AS id,revision,updated_at AS updatedAt,COALESCE(json_extract(payload,'$.title'),'新しい台帳') AS title,COALESCE(json_extract(payload,'$.archived'),0) AS archived FROM planner_current_state WHERE household_id=? ORDER BY CASE WHEN ledger_id='main' THEN 0 ELSE 1 END,updated_at DESC").bind(h).all();return r.results.some(x=>x.id==='main')?r.results:[{id:'main',title:'既存台帳',revision:0,updatedAt:null},...r.results]};
const project=(s,id)=>({ledgerId:id,title:s.title,currentPeriods:activePeriods(s),updatedAt:s.updated,rows:s.plans.map(p=>{let i=s.items.find(x=>x.id===p.itemId);return {planId:p.id,itemId:i.id,カテゴリー:i.category,品名:i.name,必要数:p.need,所持数:i.have,購入時期:p.buy,使用時期:p.use,備考:i.memo,種類:i.kind||'reusable',結果:assess(s,p,i).text,補足:{...i.notes,...p.notes}}})});
export async function plannerRoute(req,db,me,body){
 const url=new URL(req.url),path=url.pathname,h=me.householdId,id=url.searchParams.get('id')||'main';
 if(!idOK(id))return err('台帳IDが不正です');
 if(path==='/api/ledgers'&&req.method==='GET')return resp({ledgers:await list(db,h)});
 if(path==='/api/ledgers'&&req.method==='POST'){
  let x=await body(req,16384),title=typeof x.title==='string'?x.title.trim().slice(0,100):'';
  if(!title)return err('台帳名を入力してください');
  if((await list(db,h)).length>=30)return err('台帳は30件まで作成できます');
  let source=null;if(x.sourceId!==undefined){if(!idOK(x.sourceId))return err('コピー元が不正です');source=(await get(db,h,x.sourceId))?.state;if(!source)return err('コピー元が見つかりません',404)}
  let s=clean(source?copyLedger(source,title,x.template===true):{version:1,title,periods:[],current:'',items:[],plans:[]}),newId=crypto.randomUUID();
  await db.prepare('INSERT INTO planner_ledgers(household_id,ledger_id,revision,payload,updated_at,updated_by) VALUES(?,?,1,?,?,?)').bind(h,newId,JSON.stringify(s),s.updated,me.userId).run();
  return resp({id:newId,revision:1,state:s,updatedAt:s.updated},201)
 }
 if(path==='/api/ledger'&&req.method==='GET'){let x=await get(db,h,id);return x?resp(x):err('台帳が見つかりません',404)}
 if(path==='/api/ledger'&&['PUT','PATCH'].includes(req.method)){
  let x=await body(req),s;if(!Number.isSafeInteger(x.revision)||x.revision<0)return err('Invalid revision');
  if(req.method==='PATCH'){
   if(x.revision<1||x.strict===true)return err('差分更新の版が不正です');
   let v=await db.prepare('SELECT payload FROM planner_versions WHERE household_id=? AND ledger_id=? AND revision=?').bind(h,id,x.revision).first();
   if(!v)return err('古い版のため自動統合できません。JSONを退避してください',409);
   try{let base=clean(JSON.parse(v.payload),true);const prices=new Map(base.items.map(i=>[i.id,i.unitPrice]));if(Array.isArray(x.delta?.items?.upsert))for(const i of x.delta.items.upsert)if(i&&typeof i==='object'&&!Object.hasOwn(i,'unitPrice'))i.unitPrice=prices.get(i.id)??null;s=clean(applyDelta(base,x.delta))}catch(e){return err(e.message)}
  }else try{s=clean(x.state)}catch(e){return err(e.message)}
  for(let retry=0;retry<3;retry++){
   let current=await get(db,h,id);if(!current)return err('台帳が見つかりません',404);
   let next=s,merged=false;
   if(current.revision!==x.revision){
    if(x.strict===true||!current.state||x.revision===0)return err('他の端末で更新されました',409);
    let v=await db.prepare('SELECT payload FROM planner_versions WHERE household_id=? AND ledger_id=? AND revision=?').bind(h,id,x.revision).first();
    if(!v)return err('古い版のため自動統合できません。JSONを退避してください',409);
    let m=mergeLedger(clean(JSON.parse(v.payload),true),s,current.state);
    if(m.conflicts.length)return err('同じ項目で変更が競合しました',409,{conflicts:m.conflicts.slice(0,30)});
    try{next=clean(m.state)}catch{return err('変更を安全に統合できません',409)}
    merged=true
   }
   if(current.state){const old=new Map(current.state.items.map(i=>[i.id,i]));for(const i of next.items){const prev=old.get(i.id);if(prev&&i.have!==prev.have){if(x.strict===true||i.movement?.id===prev.movement?.id||!i.movement)i.movement={id:crypto.randomUUID(),reason:'adjust',note:x.strict===true?'台帳の置換・復元':''}}else if(prev)i.movement=prev.movement;else i.movement=null}}
   let payload=JSON.stringify(next);if(encoder.encode(payload).length>MAX)return err('台帳が大きすぎます',413);
   let r=current.revision===0?await db.prepare('INSERT INTO planner_ledgers(household_id,ledger_id,revision,payload,updated_at,updated_by) VALUES(?,?,1,?,?,?) ON CONFLICT(household_id,ledger_id) DO NOTHING RETURNING revision').bind(h,id,payload,next.updated,me.userId).first():await db.prepare('UPDATE planner_ledgers SET revision=revision+1,payload=?,updated_at=?,updated_by=? WHERE household_id=? AND ledger_id=? AND revision=? RETURNING revision').bind(payload,next.updated,me.userId,h,id,current.revision).first();
   if(r?.revision===current.revision+1)return resp({revision:current.revision+1,state:next,updatedAt:next.updated,merged})
  }return err('同時更新が集中しています。再試行してください',409)
 }
 if(path==='/api/history'&&req.method==='GET'){
  if(!await get(db,h,id))return err('台帳が見つかりません',404);
  let r=await db.prepare("SELECT v.revision,v.updated_at AS updatedAt,u.email AS actor, json_array_length(v.payload,'$.plans') AS count FROM planner_versions v LEFT JOIN users u ON u.id=v.updated_by WHERE v.household_id=? AND v.ledger_id=? ORDER BY revision DESC LIMIT 100").bind(h,id).all();return resp({versions:r.results})
 }
 if(path==='/api/history/version'&&req.method==='GET'){
  let rev=Number(url.searchParams.get('revision'));if(!Number.isSafeInteger(rev)||rev<1)return err('版が不正です');
  let v=await db.prepare('SELECT payload,updated_at FROM planner_versions WHERE household_id=? AND ledger_id=? AND revision=?').bind(h,id,rev).first();return v?resp({revision:rev,state:clean(JSON.parse(v.payload),true),updatedAt:v.updated_at}):err('履歴が見つかりません',404)
 }
 if(path==='/api/agent/tokens'&&req.method==='GET'){let r=await db.prepare('SELECT substr(token_hash,1,16) AS id,label,created_at AS createdAt,expires_at AS expiresAt FROM planner_agent_tokens WHERE household_id=? AND user_id=? AND expires_at>? ORDER BY created_at DESC').bind(h,me.userId,Date.now()).all();return resp({tokens:r.results})}
 if(path==='/api/agent/tokens'&&req.method==='POST'){
  if(me.role!=='admin')return err('管理者のみ発行できます',403);
  let x=await body(req,16384),label=String(x.label||'AIエージェント').slice(0,100),now=Date.now(),t=token();
  let c=await db.prepare('SELECT count(*) AS n FROM planner_agent_tokens WHERE household_id=? AND user_id=? AND expires_at>?').bind(h,me.userId,now).first();if(c.n>=10)return err('トークンは10件まで発行できます');
  await db.batch([db.prepare('DELETE FROM planner_agent_tokens WHERE expires_at<=?').bind(now),db.prepare('INSERT INTO planner_agent_tokens(token_hash,household_id,user_id,label,created_at,expires_at) VALUES(?,?,?,?,?,?)').bind(await hash(t),h,me.userId,label,now,now+30*86400000)]);
  return resp({token:t,expiresAt:now+30*86400000,endpoint:url.origin+'/mcp'},201)
 }
 if(path==='/api/agent/revoke'&&req.method==='POST'){
  let x=await body(req,16384);if(typeof x.id!=='string'||!/^[a-f0-9]{16}$/.test(x.id))return err('ID不正');
  await db.prepare('DELETE FROM planner_agent_tokens WHERE household_id=? AND user_id=? AND substr(token_hash,1,16)=?').bind(h,me.userId,x.id).run();return resp({ok:true})
 }
 return null
}
const tools=[
 {name:'list_ledgers',description:'家族の共有台帳一覧を取得（読み取り専用）',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'search_items',description:'台帳の最新の物品・必要数・所持数・時期・補足を取得。nullは未確認。検索語・時期・状態で絞り込み可能。',inputSchema:{type:'object',properties:{ledgerId:{type:'string',default:'main'},query:{type:'string'},period:{type:'string'},status:{type:'string',enum:['all','short','unknown','enough']},offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:100}},additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'prepare_quantity_changes',description:'数量の変更案JSONを生成する。台帳には書き込まない。検索で得たitemId/planIdを指定し、利用者がアプリのAI変更案画面で内容を確認してから保存する。',inputSchema:{type:'object',required:['ledgerId','changes'],properties:{ledgerId:{type:'string'},changes:{type:'array',minItems:1,maxItems:50,items:{type:'object',required:['id','field','value'],properties:{id:{type:'string'},field:{type:'string',enum:['have','need']},value:{type:['integer','null'],minimum:0}},additionalProperties:false}}},additionalProperties:false},annotations:{readOnlyHint:true}}
];
export async function mcpRoute(req,db,body){
 const origin=req.headers.get('Origin');if(origin&&origin!==new URL(req.url).origin)return err('Origin not allowed',403);
 const t=req.headers.get('Authorization')||'';if(!/^Bearer [a-f0-9]{64}$/.test(t))return new Response('Unauthorized',{status:401,headers:{'WWW-Authenticate':'Bearer','Cache-Control':'no-store'}});
 const me=await db.prepare("SELECT t.household_id AS householdId FROM planner_agent_tokens t JOIN household_members m ON m.household_id=t.household_id AND m.user_id=t.user_id WHERE t.token_hash=? AND t.expires_at>? AND m.role='admin'").bind(await hash(t.slice(7)),Date.now()).first();if(!me)return err('Unauthorized',401);
 if(req.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
 let x;try{x=await body(req,32768)}catch{return err('Invalid request')};
 const answer=(result,error)=>resp({jsonrpc:'2.0',id:x?.id??null,...(error?{error}:{result})});
 if(!x||Array.isArray(x)||x.jsonrpc!=='2.0'||typeof x.method!=='string')return answer(null,{code:-32600,message:'Invalid Request'});
 if(x.method.startsWith('notifications/')&&x.id===undefined)return new Response(null,{status:202});
 if(x.id===undefined)return new Response(null,{status:202});
 if(x.method==='initialize')return answer({protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(x.params?.protocolVersion)?x.params.protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'item-planner-readonly',version:'1.0.0'}});
 if(x.method==='ping')return answer({});
 if(x.method==='tools/list')return answer({tools});
 if(x.method!=='tools/call')return answer(null,{code:-32601,message:'Method not found'});
 const a=x.params?.arguments||{},name=x.params?.name;let result;
 if(name==='list_ledgers')result={ledgers:await list(db,me.householdId)};
 else if(name==='search_items'){
  let id=a.ledgerId||'main';if(!idOK(id))return answer(null,{code:-32602,message:'Invalid ledger id'});
  let current=await get(db,me.householdId,id);if(!current)return answer(null,{code:-32602,message:'Ledger not found'});
  if(!current.state)result={ledgerId:id,rows:[],total:0};
  else{let p=project(current.state,id),q=String(a.query||'').toLowerCase(),rows=p.rows.filter(r=>(!q||JSON.stringify(r).toLowerCase().includes(q))&&(!a.period||r.購入時期===a.period||r.使用時期===a.period)&&(!a.status||a.status==='all'||(a.status==='unknown'?r.結果.startsWith('要確認'):a.status==='short'?r.結果.startsWith('不足'):a.status==='enough'?/^(充足|余剰)/.test(r.結果):false))),offset=Math.max(0,Math.min(100000,Math.floor(Number(a.offset)||0))),limit=Math.max(1,Math.min(100,Math.floor(Number(a.limit)||30)));result={...p,total:rows.length,offset,rows:rows.slice(offset,offset+limit),nextOffset:offset+limit<rows.length?offset+limit:null,revision:current.revision}}
 }else if(name==='prepare_quantity_changes'){
  let id=a.ledgerId;if(!idOK(id)||!Array.isArray(a.changes)||!a.changes.length||a.changes.length>50)return answer(null,{code:-32602,message:'Invalid changes'});
  let current=await get(db,me.householdId,id);if(!current?.state)return answer(null,{code:-32602,message:'Ledger not found'});
  let seen=new Set(),changes=[];for(const c of a.changes){
   if(!c||typeof c.id!=='string'||!['have','need'].includes(c.field)||!(c.value===null||Number.isSafeInteger(c.value)&&c.value>=0)||seen.has(c.field+':'+c.id))return answer(null,{code:-32602,message:'Invalid or duplicate quantity change'});
   let target=c.field==='have'?current.state.items.find(i=>i.id===c.id):current.state.plans.find(p=>p.id===c.id);if(!target)return answer(null,{code:-32602,message:'Item or plan not found'});
   seen.add(c.field+':'+c.id);let item=c.field==='have'?target:current.state.items.find(i=>i.id===target.itemId);changes.push({id:c.id,field:c.field,before:target[c.field],value:c.value,name:item.name,period:c.field==='need'?target.use:''})
  }
  result={format:'item-planner-quantity-proposal-v1',ledgerId:id,revision:current.revision,title:current.state.title,changes};
 }else return answer(null,{code:-32602,message:'Unknown tool'});
 return answer({content:[{type:'text',text:JSON.stringify(result)}],isError:false})
}
