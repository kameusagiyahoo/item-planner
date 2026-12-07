import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker/index.mjs';
import {clean} from '../worker/validation.mjs';
import {deltaLedger,goalStatus,reminders} from '../worker/model.mjs';
import {dailyBackup} from '../worker/operations.mjs';
const state={version:1,title:'台帳',periods:['今'],current:'今',items:[{id:'a',name:'ガーゼ',category:'衣類',have:1,memo:'',notes:{}}],plans:[{id:'p',itemId:'a',need:2,buy:'今',use:'今',notes:{need:'予備'}}]};
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync('drizzle/0001_native_accounts.sql','utf8'));sqlite.exec(readFileSync('drizzle/0002_admin_invitation.sql','utf8'));sqlite.exec(readFileSync('drizzle/0003_ledger_v2.sql','utf8'));sqlite.exec(readFileSync('drizzle/0004_daily_operations.sql','utf8'));sqlite.exec(readFileSync('drizzle/0005_relational_read.sql','utf8'));sqlite.exec(readFileSync('drizzle/0006_relational_write.sql','utf8'));sqlite.exec(readFileSync('drizzle/0007_passkeys.sql','utf8'));sqlite.exec(readFileSync('drizzle/0008_bridge_requests.sql','utf8'));
 const DB={prepare(sql){let args=[];return {bind(...v){args=v;return this},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return {results:sqlite.prepare(sql).all(...args)}},async run(){let r=sqlite.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}}}},async batch(stmts){sqlite.exec('BEGIN');try{let results=[];for(const s of stmts)results.push(await s.run());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}}};
 const origin='https://item-planner.example.workers.dev',env={DB};const adminInvite=sqlite.prepare(readFileSync('scripts/issue-admin-invitation.sql','utf8')).get().token;
 const call=(path,method='GET',data,cookie='',override=origin)=>worker.fetch(new Request(origin+path,{method,headers:{Origin:override,'CF-Connecting-IP':'192.0.2.1',Cookie:cookie,...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})}),env);
 return {call,env,adminInvite,sqlite};
}
const authCookie=r=>r.headers.get('Set-Cookie').split(';')[0];
test('ledger schema validation',()=>{assert.equal(clean(state).items.length,1);assert.throws(()=>clean({...state,plans:[{...state.plans[0],itemId:'missing'}]}))});
test('accounts, CSRF, invitations, sessions, recovery and atomic revision',async()=>{
 const {call,adminInvite,sqlite,env}=fixture();
 assert.equal((await call('/api/ledger')).status,401);
 assert.equal((await call('/api/auth/setup','POST',{email:'admin@example.com',password:'safe-password-123',invite:adminInvite},'','https://evil.example')).status,403);
 assert.equal((await call('/api/auth/setup','POST',{email:'admin@example.com',password:'safe-password-123',invite:'0'.repeat(64)})).status,403);
 assert.equal((await (await call('/api/health')).json()).adminInvitationReady,true);
 let r=await call('/api/auth/setup','POST',{email:'admin@example.com',password:'safe-password-123',invite:adminInvite});assert.equal(r.status,201);let admin=authCookie(r);let recovery=(await r.json()).recovery;
 assert.ok(r.headers.get('Set-Cookie').includes('HttpOnly; Secure; SameSite=Strict'));
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM admin_bootstrap_invites').get().n,0);
 assert.equal(sqlite.prepare(readFileSync('scripts/issue-admin-invitation.sql','utf8')).get(),undefined);
 assert.equal((await (await call('/api/health')).json()).initialized,true);
 assert.equal((await call('/api/auth/setup','POST',{email:'other@example.com',password:'safe-password-123',invite:adminInvite})).status,409);
 assert.equal((await call('/api/ledger','PUT',{revision:0,state},admin)).status,200);
 assert.equal((await call('/api/ledger','PUT',{revision:0,state},admin)).status,409);
 r=await call('/api/invite','POST',{email:'family@example.com'},admin);assert.equal(r.status,200);let invite=(await r.json()).link.split('#invite=')[1];
 assert.equal((await call('/api/auth/register','POST',{email:'wrong@example.com',password:'safe-password-123',invite})).status,403);
 r=await call('/api/auth/register','POST',{email:'family@example.com',password:'safe-password-123',invite});assert.equal(r.status,201);let member=authCookie(r);
 assert.equal((await call('/api/invite','POST',{email:'other@example.com'},member)).status,403);
 assert.equal((await call('/api/ledger','GET',undefined,member)).status,200);
 let a={...state,items:[{...state.items[0],have:3}]}, b={...state,plans:[{...state.plans[0],need:4}]};
 let writes=await Promise.all([call('/api/ledger','PATCH',{revision:1,delta:deltaLedger(clean(state),clean(a))},admin),call('/api/ledger','PATCH',{revision:1,delta:deltaLedger(clean(state),clean(b))},member)]);assert.deepEqual(writes.map(x=>x.status).sort(),[200,200]);
 let merged=await (await call('/api/ledger','GET',undefined,admin)).json();assert.equal(merged.state.items[0].have,3);assert.equal(merged.state.plans[0].need,4);assert.equal(merged.revision,3);
 let conflict=await call('/api/ledger','PUT',{revision:1,state:{...state,items:[{...state.items[0],have:7}]}},member);assert.equal(conflict.status,409);
 assert.equal((await call('/api/ledger','PUT',{revision:1,state:a,strict:true},admin)).status,409);
 let history=await (await call('/api/history','GET',undefined,admin)).json();assert.equal(history.versions.length,3);
 assert.equal((await (await call('/api/history/version?revision=1','GET',undefined,admin)).json()).state.items[0].have,1);
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM planner_item_rows').get().n,1);
 let newLedger=await (await call('/api/ledgers','POST',{title:'旅行準備'},admin)).json();assert.ok(newLedger.id);assert.equal((await (await call('/api/ledger?id='+newLedger.id,'GET',undefined,admin)).json()).state.title,'旅行準備');
 assert.equal((await call('/api/agent/tokens','POST',{label:'test'},member)).status,403);
 let agent=await (await call('/api/agent/tokens','POST',{label:'test'},admin)).json();assert.equal(agent.token.length,64);
 let agentCall=async(params,token=agent.token)=>worker.fetch(new Request('https://item-planner.example.workers.dev/mcp',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,...params})}),env);
 assert.equal((await agentCall({method:'tools/list'},'0'.repeat(64))).status,401);
 let tools=await (await agentCall({method:'tools/list'})).json();assert.equal(tools.result.tools.length,3);
 let sr=await (await agentCall({method:'tools/call',params:{name:'search_items',arguments:{ledgerId:'main'}}})).json();assert.equal(JSON.parse(sr.result.content[0].text).rows[0].所持数,3);
 let proposal=await (await agentCall({method:'tools/call',params:{name:'prepare_quantity_changes',arguments:{ledgerId:'main',changes:[{id:'a',field:'have',value:9}]}}})).json();let change=JSON.parse(proposal.result.content[0].text);assert.equal(change.changes[0].before,3);assert.equal(change.changes[0].value,9);assert.equal((await (await call('/api/ledger','GET',undefined,admin)).json()).state.items[0].have,3);
 let tokens=(await (await call('/api/agent/tokens','GET',undefined,admin)).json()).tokens;
 assert.equal((await call('/api/agent/revoke','POST',{id:tokens[0].id},admin)).status,200);
 assert.equal((await agentCall({method:'tools/list'})).status,401);
 let members=(await (await call('/api/members','GET',undefined,admin)).json()).members;let id=members.find(x=>x.email==='family@example.com').id;
 assert.equal((await call('/api/members/remove','POST',{id},admin)).status,200);
 assert.equal((await call('/api/ledger','GET',undefined,member)).status,401);
 r=await call('/api/invite','POST',{email:'family@example.com'},admin);assert.equal(r.status,200);let reInvite=(await r.json()).link.split('#invite=')[1];
 r=await call('/api/auth/register','POST',{email:'family@example.com',password:'safe-password-123',invite:reInvite});assert.equal(r.status,200);let rejoined=authCookie(r);
 assert.equal((await call('/api/ledger','GET',undefined,rejoined)).status,200);assert.equal((await call('/api/ledger','GET',undefined,member)).status,401);
 assert.equal((await call('/api/auth/login','POST',{email:'admin@example.com',password:'bad-password-123'})).status,401);
 r=await call('/api/auth/recover','POST',{email:'admin@example.com',password:'new-password-123',recovery});assert.equal(r.status,200);assert.notEqual((await r.json()).recovery,recovery);
 assert.equal((await call('/api/ledger','GET',undefined,admin)).status,401);let fresh=authCookie(r);
 assert.equal((await call('/api/auth/logout','POST',undefined,fresh)).status,200);
 assert.equal((await call('/api/ledger','GET',undefined,fresh)).status,401);
});

test('v3 quantity movements, goals, archive, copy, backup and restore',async()=>{
 const {call,env,sqlite,adminInvite}=fixture();
 const a=await call('/api/auth/setup','POST',{email:'owner@example.com',password:'safe-password-123',invite:adminInvite});assert.equal(a.status,201);const cookie=authCookie(a);
 const initial=clean({...state,groups:[{id:'g1',name:'準備',planIds:['p'],requires:[],note:''},{id:'g2',name:'外出',planIds:['p'],requires:['g1'],note:''}]});
 assert.equal((await call('/api/ledger','PUT',{revision:0,state:initial},cookie)).status,200);
 assert.equal(goalStatus(initial,'g2').total,1);assert.equal(goalStatus(initial,'g2').short,1);
 assert.equal(reminders(initial)[0].level,'use');
 assert.throws(()=>clean({...initial,groups:[{...initial.groups[0],requires:['g2']},initial.groups[1]]}),/循環/);
 const next=structuredClone(initial);next.items[0].have=6;next.items[0].movement={id:'m1',reason:'purchase',note:'5枚購入'};
 let r=await call('/api/ledger','PATCH',{revision:1,delta:deltaLedger(initial,next)},cookie);assert.equal(r.status,200);let saved=await r.json();assert.equal(saved.state.items[0].have,6);
 let log=await (await call('/api/movements?itemId=a','GET',undefined,cookie)).json();
 assert.equal(log.movements.length,1);assert.equal(log.movements[0].beforeQty,1);assert.equal(log.movements[0].afterQty,6);assert.equal(log.movements[0].reason,'purchase');assert.equal(log.movements[0].note,'5枚購入');
 assert.equal((await (await call('/api/reminders','GET',undefined,cookie)).json()).reminders.length,0);
 let mirror=new Map();env.BACKUPS={async put(key,value){mirror.set(key,JSON.parse(value))}};
 let at=Date.parse('2026-12-07T18:00:00Z');await dailyBackup(env,at);await dailyBackup(env,at);
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM planner_daily_backups').get().n,1);assert.equal(mirror.size,1);assert.equal([...mirror.values()][0].state.items[0].have,6);
 let list=await (await call('/api/backups','GET',undefined,cookie)).json();assert.equal(list.backups[0].day,'2026-12-08');assert.equal(list.externalConfigured,true);
 let backup=await (await call('/api/backups/version?day=2026-12-08','GET',undefined,cookie)).json();assert.equal(backup.state.items[0].have,6);
 let changed=structuredClone(saved.state);changed.items[0].have=0;changed.items[0].movement={id:'m2',reason:'use',note:'使用'};
 r=await call('/api/ledger','PATCH',{revision:saved.revision,delta:deltaLedger(saved.state,changed)},cookie);assert.equal(r.status,200);saved=await r.json();
 assert.equal((await (await call('/api/reminders','GET',undefined,cookie)).json()).reminders.length,1);
 r=await call('/api/ledger','PUT',{revision:saved.revision,state:backup.state,strict:true},cookie);assert.equal(r.status,200);saved=await r.json();assert.equal(saved.state.items[0].have,6);
 log=await (await call('/api/movements','GET',undefined,cookie)).json();assert.equal(log.movements.length,3);assert.equal(log.movements[0].reason,'adjust');assert.equal(log.movements[1].reason,'use');
 r=await call('/api/ledgers','POST',{title:'複製',sourceId:'main'},cookie);assert.equal(r.status,201);let duplicate=await r.json();assert.equal(duplicate.state.items[0].have,6);assert.equal(duplicate.state.groups.length,2);assert.equal(duplicate.state.items[0].movement,null);
 r=await call('/api/ledgers','POST',{title:'テンプレート',sourceId:'main',template:true},cookie);assert.equal(r.status,201);let tpl=await r.json();assert.equal(tpl.state.items[0].have,null);assert.equal(tpl.state.plans[0].need,2);assert.equal(tpl.state.groups.length,2);assert.equal(tpl.state.current,'');
 assert.equal((await (await call('/api/movements?id='+duplicate.id,'GET',undefined,cookie)).json()).movements.length,0);
 let archive={...saved.state,archived:true};r=await call('/api/ledger','PATCH',{revision:saved.revision,delta:deltaLedger(saved.state,archive)},cookie);assert.equal(r.status,200);
 let ledgers=await (await call('/api/ledgers','GET',undefined,cookie)).json();assert.equal(ledgers.ledgers.find(l=>l.id==='main').archived,1);
 assert.equal((await (await call('/api/reminders','GET',undefined,cookie)).json()).reminders.length,0);
 assert.equal((await call('/api/backups')).status,401);assert.equal((await call('/api/movements')).status,401);
 await dailyBackup(env,at+31*86400000);assert.equal(sqlite.prepare("SELECT count(*) AS n FROM planner_daily_backups WHERE day='2026-12-08'").get().n,0);
});

test('current runtime does not require retired ledger table',async()=>{
 const {call,sqlite,adminInvite}=fixture();
 const r=await call('/api/auth/setup','POST',{email:'cleanup@example.com',password:'safe-password-123',invite:adminInvite});assert.equal(r.status,201);
 const cookie=authCookie(r);assert.equal((await call('/api/ledger','PUT',{revision:0,state},cookie)).status,200);
 // Isolated in-memory fixture only. Never execute this against production.
 sqlite.exec('DROP TABLE household_ledgers');
 const health=await (await call('/api/health')).json();assert.equal(health.database,'ready');assert.equal(health.appVersion,'7.1.0');
 const x=await (await call('/api/ledger','GET',undefined,cookie)).json();assert.equal(x.state.items[0].name,'ガーゼ');
 const changed=structuredClone(x.state);changed.items[0].have=7;
 assert.equal((await call('/api/ledger','PATCH',{revision:x.revision,delta:deltaLedger(x.state,changed)},cookie)).status,200);
 assert.equal((await (await call('/api/ledger','GET',undefined,cookie)).json()).state.items[0].have,7);
});

test('relational tables reconstruct state and retain price through edits and restore',async()=>{
 const {call,sqlite,adminInvite}=fixture();let r=await call('/api/auth/setup','POST',{email:'budget@example.com',password:'safe-password-123',invite:adminInvite});const cookie=authCookie(r);
 let s=clean({...state,budgetEnabled:true,budget:5000,baseDate:'2026-12-01',periodRanges:{今:{start:0,end:10}},groups:[{id:'g',name:'準備',planIds:['p'],requires:[],note:'補足'}],items:[{...state.items[0],unitPrice:200}]});
 r=await call('/api/ledger','PUT',{revision:0,state:s},cookie);assert.equal(r.status,200);let result=await r.json();
 let actual=(await (await call('/api/ledger','GET',undefined,cookie)).json()).state;assert.deepEqual(actual,result.state);
 assert.equal(sqlite.prepare('SELECT unit_price FROM planner_item_rows').get().unit_price,200);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM planner_goal_plan_rows').get().n,1);
 let changed=structuredClone(actual);changed.items[0].have=4;let delta=deltaLedger(actual,changed);delete delta.items.upsert[0].unitPrice;
 r=await call('/api/ledger','PATCH',{revision:result.revision,delta},cookie);assert.equal(r.status,200);actual=(await r.json()).state;assert.equal(actual.items[0].unitPrice,200);
 assert.equal(sqlite.prepare('SELECT have FROM planner_item_rows').get().have,4);
});

test('V5 writes relational rows atomically and records actual purchase cost',async()=>{
 const {call,sqlite,adminInvite}=fixture();const r=await call('/api/auth/setup','POST',{email:'v5@example.com',password:'safe-password-123',invite:adminInvite});const cookie=authCookie(r);
 const initial=clean({...state,items:[{...state.items[0],kind:'consumable'}]});
 assert.equal((await call('/api/ledger','PUT',{revision:0,state:initial},cookie)).status,200);
 assert.equal(sqlite.prepare('SELECT payload FROM planner_ledgers').get().payload,null);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM planner_write_commands').get().n,0);
 sqlite.exec("CREATE TABLE changed_items(n INTEGER);CREATE TRIGGER audit_test AFTER UPDATE ON planner_item_rows BEGIN INSERT INTO changed_items VALUES(1); END;");
 let x=await (await call('/api/ledger','GET',undefined,cookie)).json(),next=structuredClone(x.state);next.title='名称だけ変更';
 let q=await call('/api/ledger','PATCH',{revision:x.revision,delta:deltaLedger(x.state,next)},cookie);assert.equal(q.status,200);x=await q.json();
 assert.equal(sqlite.prepare('SELECT count(*) n FROM changed_items').get().n,0);
 next=structuredClone(x.state);next.items[0].have=5;next.items[0].movement={id:'purchase1',reason:'purchase',note:'購入',amount:700};
 q=await call('/api/ledger','PATCH',{revision:x.revision,delta:deltaLedger(x.state,next)},cookie);assert.equal(q.status,200);x=await q.json();
 assert.equal(sqlite.prepare('SELECT count(*) n FROM changed_items').get().n,1);
 let total=await (await call('/api/purchase-summary','GET',undefined,cookie)).json();assert.deepEqual(total,{total:700,events:1,unknown:0});
 assert.equal((await call('/api/forecast')).status,401);
 assert.equal((await (await call('/api/forecast','GET',undefined,cookie)).json()).forecast[0].daily,null);
 assert.equal((await call('/api/ledger','PUT',{revision:1,state:initial,strict:true},cookie)).status,409);
 assert.equal((await (await call('/api/ledger','GET',undefined,cookie)).json()).state.items[0].have,5);
 assert.equal((await call('/api/backups','POST',{},cookie)).status,200);
});

test('migration from V4 preserves all 129 rows, notes, history and one-row write',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 for(const f of ['0001_native_accounts.sql','0002_admin_invitation.sql','0003_ledger_v2.sql','0004_daily_operations.sql','0005_relational_read.sql'])sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
 sqlite.prepare("INSERT INTO households(id,name,created_at) VALUES('h','家族',1)").run();
 const items=Array.from({length:129},(_,i)=>({id:'i'+i,name:'品目'+i,category:'分類',have:i%3===0?null:i,memo:'備考'+i,notes:{have:'補足'},kind:i%2?'consumable':'reusable',unitPrice:i*100}));
 const plans=items.map((i,j)=>({id:'p'+j,itemId:i.id,need:j+1,buy:'今',use:'今',notes:{need:'根拠'}}));
 const original=clean({...state,items,plans,groups:[{id:'g',name:'準備',planIds:plans.map(p=>p.id),requires:[],note:'補足'}]});
 sqlite.prepare("INSERT INTO planner_ledgers(household_id,ledger_id,revision,payload,updated_at,updated_by) VALUES('h','main',7,?,?,'actor')").run(JSON.stringify(original),original.updated);
 sqlite.exec(readFileSync('drizzle/0006_relational_write.sql','utf8'));
 const get=()=>JSON.parse(sqlite.prepare("SELECT payload FROM planner_current_state WHERE household_id='h' AND ledger_id='main'").get().payload);
 assert.deepEqual(clean(get(),true),original);
 sqlite.exec("CREATE TABLE row_changes(n INTEGER); CREATE TRIGGER count_rows AFTER UPDATE ON planner_item_rows BEGIN INSERT INTO row_changes VALUES(1); END;");
 const changed=structuredClone(original);changed.items[5].have=20;changed.items[5].movement={id:'m',reason:'purchase',note:'購入',amount:300};
 const write=(id,rev,s)=>sqlite.prepare("INSERT INTO planner_write_commands(command_id,household_id,ledger_id,expected_revision,payload,updated_at,updated_by) VALUES(?,'h','main',?,?,?,'actor')").run(id,rev,JSON.stringify(s),s.updated);
 write('c',7,changed);
 assert.deepEqual(clean(get(),true),changed);assert.equal(sqlite.prepare('SELECT count(*) n FROM row_changes').get().n,1);
 assert.equal(sqlite.prepare("SELECT count(*) n FROM planner_versions WHERE household_id='h'").get().n,2);
 assert.equal(sqlite.prepare('SELECT purchase_amount FROM planner_movements').get().purchase_amount,300);
 assert.throws(()=>write('stale',7,original),/planner_revision_conflict/);
 assert.equal(get().items[5].have,20);
 sqlite.close();
});

test('diagnostics are admin-only and malformed or oversized inputs are rejected',async()=>{
 const {call,sqlite,env,adminInvite}=fixture();let r=await call('/api/auth/setup','POST',{email:'quality@example.com',password:'safe-password-123',invite:adminInvite});const cookie=authCookie(r);
 assert.equal((await call('/api/diagnostics')).status,401);
 assert.equal((await call('/api/ledger','PUT',{revision:0,state},cookie)).status,200);
 let diag=await (await call('/api/diagnostics','GET',undefined,cookie)).json();assert.equal(diag.ledgers[0].valid,true);assert.equal(diag.ledgers[0].historyMatch,true);assert.equal(diag.writerPresent,true);
 let inv=await (await call('/api/invite','POST',{email:'member@example.com'},cookie)).json();let member=authCookie(await call('/api/auth/register','POST',{email:'member@example.com',password:'safe-password-123',invite:inv.link.split('#invite=')[1]}));
 assert.equal((await call('/api/diagnostics','GET',undefined,member)).status,403);
 const url='https://item-planner.example.workers.dev';const raw=(body,path='/api/ledger')=>worker.fetch(new Request(url+path,{method:'PUT',headers:{Origin:url,Cookie:cookie,'Content-Type':'application/json'},body}),env);
 assert.equal((await raw('{')).status,400);assert.equal((await raw('null')).status,400);assert.equal((await raw('[]')).status,400);assert.equal((await raw('x'.repeat(500001))).status,413);
 assert.equal((await call('/api/ledger','GET',undefined,cookie)).status,200);
 sqlite.close()
});

test('passkey endpoints enforce origin, active sessions, password and one-use challenges',async()=>{
 const {call,sqlite,env,adminInvite}=fixture();env.PASSKEY_ORIGIN='https://item-planner.example.workers.dev';
 const r=await call('/api/auth/setup','POST',{email:'passkey@example.com',password:'safe-password-123',invite:adminInvite});const cookie=authCookie(r),recovery=(await r.json()).recovery;
 assert.equal((await call('/api/auth/passkeys')).status,401);
 assert.equal((await call('/api/auth/passkeys/register/options','POST',{password:'safe-password-123'})).status,401);
 assert.equal((await call('/api/auth/passkeys/register/options','POST',{password:'wrong-password'},cookie)).status,403);
 assert.equal((await call('/api/auth/passkeys/login/options','POST',{},'','https://evil.example')).status,403);
 let x=await (await call('/api/auth/passkeys/register/options','POST',{password:'safe-password-123'},cookie)).json();assert.equal(x.options.authenticatorSelection.residentKey,'required');assert.equal(x.options.authenticatorSelection.userVerification,'required');
 assert.equal((await call('/api/auth/passkeys/register/verify','POST',{id:x.id,response:{}},cookie)).status,400);
 assert.equal((await call('/api/auth/passkeys/register/verify','POST',{id:x.id,response:{}},cookie)).status,400);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM auth_passkey_challenges').get().n,0);
 const y=await (await call('/api/auth/passkeys/login/options','POST',{})).json();assert.equal(y.options.userVerification,'required');
 assert.equal((await call('/api/auth/passkeys/login/verify','POST',{id:y.id,response:{id:'invalid'}})).status,401);
 assert.equal((await call('/api/auth/passkeys/login/verify','POST',{id:y.id,response:{id:'invalid'}})).status,400);
 // Recovery revokes previously registered credentials and sessions.
 const uid=sqlite.prepare('SELECT id FROM users').get().id;sqlite.prepare("INSERT INTO auth_passkeys(credential_id,user_id,public_key,counter,transports,label,created_at,rp_origin) VALUES('test',?,'fake',0,'[]','dummy',1,?)").run(uid,env.PASSKEY_ORIGIN);
 assert.equal((await call('/api/auth/recover','POST',{email:'passkey@example.com',password:'new-safe-password-456',recovery})).status,200);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM auth_passkeys').get().n,0);assert.equal((await call('/api/ledger','GET',undefined,cookie)).status,401)
});

test('scoped bridge: proposal does not write, admin approval atomic, stale and duplicate denied',async()=>{
 const {call,sqlite,env,adminInvite}=fixture(),r=await call('/api/auth/setup','POST',{email:'bridge@example.com',password:'safe-password-123',invite:adminInvite}),cookie=authCookie(r);
 const sample=structuredClone(state);sample.title='合成テスト台帳';sample.periods=['陣痛・分娩','入院中'];sample.current='陣痛・分娩';sample.items[0].name='フェイスタオル';sample.plans[0].buy='';sample.plans[0].use='陣痛・分娩';sample.items.push({...sample.items[0],id:'b',have:7});sample.plans.push({...sample.plans[0],id:'q',itemId:'b',use:'入院中'});
 assert.equal((await call('/api/ledger','PUT',{revision:0,state:sample},cookie)).status,200);
 let key=await (await call('/api/bridge/tokens','POST',{label:'test'},cookie)).json();
 const external=(x,token=key.token)=>worker.fetch(new Request('https://item-planner.example.workers.dev/bridge/v1',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(x)}),env);
 const envelope=(operation,args,id=crypto.randomUUID())=>({version:'app-bridge-v1',app:'item-planner',requestId:id,operation,arguments:args});
 let read=envelope('search_items',{query:'フェイスタオル',period:'陣痛・分娩'});
 assert.equal((await external(read,'a'.repeat(64))).status,401);
 let x=(await (await external(read)).json()).result;assert.equal(x.total,1);assert.equal(x.rows[0].itemId,'a');
 let proposal=envelope('propose_set_quantity',{revision:x.revision,itemId:'a',planId:'p',before:1,value:2});
 let pending=(await (await external(proposal)).json()).result;assert.equal(pending.status,'pending');
 assert.equal((await (await call('/api/ledger','GET',undefined,cookie)).json()).state.items[0].have,1);
 assert.equal((await external({...proposal,arguments:{...proposal.arguments,value:3}})).status,409);
 assert.equal((await external(envelope('propose_set_quantity',{...proposal.arguments,planId:'q'}))).status,409);
 assert.equal((await call('/api/bridge/approve','POST',{requestId:proposal.requestId})).status,401);
 let applied=await (await call('/api/bridge/approve','POST',{requestId:proposal.requestId},cookie)).json();assert.equal(applied.status,'applied');assert.equal(applied.appliedRevision,2);
 let again=await (await call('/api/bridge/approve','POST',{requestId:proposal.requestId},cookie)).json();assert.equal(again.appliedRevision,2);
 assert.equal((await (await external(proposal)).json()).result.status,'applied');
 let live=await (await call('/api/ledger','GET',undefined,cookie)).json();assert.equal(live.revision,2);assert.equal(live.state.items[0].have,2);assert.equal(live.state.items[1].have,7);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM planner_movements').get().n,1);
 let stale=envelope('propose_set_quantity',{revision:2,itemId:'a',planId:'p',before:2,value:4});assert.equal((await external(stale)).status,200);
 live.state.items[1].have=8;assert.equal((await call('/api/ledger','PUT',{revision:2,state:live.state},cookie)).status,200);
 assert.equal((await call('/api/bridge/approve','POST',{requestId:stale.requestId},cookie)).status,409);
 let keys=await (await call('/api/bridge/tokens','GET',undefined,cookie)).json();await call('/api/bridge/revoke','POST',{id:keys.tokens[0].id},cookie);
 assert.equal((await external(read)).status,401);assert.equal((await call('/api/bridge/approve','POST',{requestId:stale.requestId},cookie)).status,409);
 sqlite.close()
});
