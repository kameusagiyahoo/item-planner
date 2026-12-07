import {plannerRoute,mcpRoute} from './planner-api.mjs';
import {dailyBackup,operationsRoute} from './operations.mjs';
import {diagnosticRoute} from './diagnostics.mjs';
import {passkeyRoute} from './passkeys.mjs';
import {externalBridge,bridgeAdmin} from './bridge.mjs';
const enc=new TextEncoder(), COOKIE='__Host-item_planner_session', DAY=86400000, MAX=500000;
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const safeEqual=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0};
const passwordHash=async (p,salt)=>{let k=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveBits']);let b=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},k,256);return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')};
const emailOf=x=>typeof x==='string'?x.trim().toLowerCase():'';
const validEmail=e=>e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const validPass=p=>typeof p==='string'&&p.length>=12&&p.length<=128;
const reply=(x,status=200,headers={})=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const fail=(error,status=400)=>reply({error},status);
const cookie=t=>COOKIE+'='+t+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+ (t?604800:0);
const cookieToken=req=>{let p=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='));return p?p.slice(COOKIE.length+1):''};
class InputError extends Error{constructor(message,status=400){super(message);this.status=status}}
async function body(req,max=MAX){if(Number(req.headers.get('Content-Length')||0)>max)throw new InputError('入力が大きすぎます',413);let r=req.body?.getReader();if(!r)throw new InputError('入力がありません');let parts=[],n=0;for(;;){let x=await r.read();if(x.done)break;n+=x.value.length;if(n>max){await r.cancel();throw new InputError('入力が大きすぎます',413)}parts.push(x.value)}let b=new Uint8Array(n),at=0;for(const p of parts){b.set(p,at);at+=p.length}let x;try{x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b))}catch{throw new InputError('JSON形式が不正です')}if(!x||typeof x!=='object'||Array.isArray(x))throw new InputError('JSONオブジェクトを指定してください');return x}
async function limit(db,req,kind,email=''){let ip=req.headers.get('CF-Connecting-IP')||'unknown',now=Date.now(),start=Math.floor(now/600000)*600000;let keys=[await hash(kind+':ip:'+ip)];if(email)keys.push(await hash(kind+':email:'+email));for(const k of keys){let r=await db.prepare('INSERT INTO auth_limits(key,window_start,attempts) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN window_start=excluded.window_start THEN attempts+1 ELSE 1 END,window_start=excluded.window_start RETURNING attempts').bind(k,start).first();if(r.attempts>10)return false}return true}
async function context(db,req){let t=cookieToken(req);if(!/^[0-9a-f]{64}$/.test(t))return null;return db.prepare('SELECT u.id AS userId,u.email,m.household_id AS householdId,m.role,h.name AS householdName FROM auth_sessions s JOIN users u ON u.id=s.user_id JOIN household_members m ON m.user_id=u.id JOIN households h ON h.id=m.household_id WHERE s.token_hash=? AND s.expires_at>?').bind(await hash(t),Date.now()).first()}
async function session(db,userId){let t=token();await db.batch([db.prepare('DELETE FROM auth_sessions WHERE expires_at<=?').bind(Date.now()),db.prepare('DELETE FROM auth_limits WHERE window_start<?').bind(Date.now()-86400000),db.prepare('INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await hash(t),userId,Date.now()+7*DAY)]);return cookie(t)}
async function account(db,req,env,path){
 if(path==='/api/auth/status'&&req.method==='GET'){let b;try{b=await db.prepare('SELECT id FROM bootstrap WHERE id=1').first()}catch(e){const message=String(e?.message||e);console.error('D1 auth status failed',message.slice(0,300));return reply({error:/no such table/i.test(message)?'D1の初期テーブルが未作成です。マイグレーションを実行してください。':'D1の読み取りに失敗しました。Cloudflareのログを確認してください。',code:/no such table/i.test(message)?'MIGRATION_REQUIRED':'D1_QUERY_FAILED'},503)}return reply({user:await context(db,req),initialized:!!b,adminInvitationReady:!b&&!!(await db.prepare('SELECT id FROM admin_bootstrap_invites WHERE id=1 AND expires_at>?').bind(Date.now()).first())})}
 if(req.method!=='POST')return fail('Method not allowed',405);
 if(path==='/api/auth/logout'){let t=cookieToken(req);if(t)await db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await hash(t)).run();return reply({ok:true},200,{'Set-Cookie':cookie('')})}
 let x=await body(req,16384),email=emailOf(x.email),p=x.password;if(!validEmail(email)||!validPass(p))return fail('メールアドレス・12〜128文字のパスワードを確認してください');
 if(!await limit(db,req,'auth',email))return fail('試行回数が多いため、時間をおいて再試行してください',429);
 if(path==='/api/auth/login'){let u=await db.prepare('SELECT id,password_hash,salt FROM users WHERE email=?').bind(email).first();let calculated=await passwordHash(p,u?.salt||'invalid-user-salt');if(!u||!safeEqual(calculated,u.password_hash))return fail('メールアドレスまたはパスワードが違います',401);return reply({ok:true},200,{'Set-Cookie':await session(db,u.id)})}
 if(path==='/api/auth/recover'){if(typeof x.recovery!=='string'||!/^[0-9a-f]{64}$/.test(x.recovery))return fail('復旧情報が違います',401);let u=await db.prepare('SELECT id,recovery_hash FROM users WHERE email=?').bind(email).first();let old=await hash(x.recovery);if(!u||!safeEqual(old,u.recovery_hash))return fail('復旧情報が違います',401);let salt=token(),recovery=token(),ph=await passwordHash(p,salt);let r=await db.batch([db.prepare('UPDATE users SET password_hash=?,salt=?,recovery_hash=? WHERE id=? AND recovery_hash=?').bind(ph,salt,await hash(recovery),u.id,old),db.prepare('DELETE FROM auth_sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND recovery_hash=?)').bind(u.id,u.id,await hash(recovery)),db.prepare('UPDATE planner_bridge_tokens SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND EXISTS(SELECT 1 FROM users WHERE id=? AND recovery_hash=?)').bind(Date.now(),u.id,u.id,await hash(recovery)),db.prepare('DELETE FROM auth_passkeys WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND recovery_hash=?)').bind(u.id,u.id,await hash(recovery)),db.prepare('DELETE FROM auth_passkey_challenges WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND recovery_hash=?)').bind(u.id,u.id,await hash(recovery))]);if(r[0].meta.changes!==1)return fail('復旧情報が違います',409);return reply({ok:true,recovery},200,{'Set-Cookie':await session(db,u.id)})}
 if(path!=='/api/auth/setup'&&path!=='/api/auth/register')return fail('Not found',404);
 let id=crypto.randomUUID(),salt=token(),recovery=token(),now=Date.now(),h=crypto.randomUUID(),inviteHash='',admin=path.endsWith('/setup');
 if(admin){if(await db.prepare('SELECT id FROM bootstrap WHERE id=1').first())return fail('初期設定済みです',409);if(typeof x.invite!=='string'||!/^[0-9a-f]{64}$/.test(x.invite))return fail('管理者招待コードを入力してください',403);let i=await db.prepare('SELECT id FROM admin_bootstrap_invites WHERE id=1 AND token=? AND expires_at>?').bind(x.invite,now).first();if(!i)return fail('管理者招待コードが無効または期限切れです',403)}
 else{if(typeof x.invite!=='string'||!/^[0-9a-f]{64}$/.test(x.invite))return fail('招待が無効です',403);inviteHash=await hash(x.invite);let i=await db.prepare('SELECT household_id FROM invitations WHERE token_hash=? AND email=? AND consumed_at IS NULL AND expires_at>?').bind(inviteHash,email,now).first();if(!i)return fail('招待が無効または期限切れです',403);h=i.household_id}
 if(!admin){
  let existing=await db.prepare('SELECT id,password_hash,salt FROM users WHERE email=?').bind(email).first();
  if(existing){
   if(!safeEqual(await passwordHash(p,existing.salt),existing.password_hash))return fail('既存アカウントのパスワードが違います',401);
   if(await db.prepare('SELECT user_id FROM household_members WHERE user_id=?').bind(existing.id).first())return fail('既に共有へ参加しています',409);
   try{
    let now2=Date.now(),r=await db.batch([
     db.prepare("INSERT INTO household_members(household_id,user_id,role) SELECT household_id,?,'member' FROM invitations WHERE token_hash=? AND household_id=? AND email=? AND consumed_at IS NULL AND expires_at>?").bind(existing.id,inviteHash,h,email,now2),
     db.prepare('UPDATE invitations SET consumed_at=? WHERE token_hash=? AND consumed_at IS NULL AND EXISTS (SELECT 1 FROM household_members WHERE household_id=? AND user_id=?)').bind(now2,inviteHash,h,existing.id),
     db.prepare('DELETE FROM auth_sessions WHERE user_id=? AND EXISTS (SELECT 1 FROM household_members WHERE household_id=? AND user_id=?)').bind(existing.id,h,existing.id)
    ]);
    if(r[0].meta.changes!==1)return fail('招待が無効または期限切れです',409);
    return reply({ok:true,rejoined:true},200,{'Set-Cookie':await session(db,existing.id)})
   }catch{return fail('招待の承認に失敗しました',409)}
  }
 }
 let ph=await passwordHash(p,salt),rh=await hash(recovery);
 try{
  const statements=admin?[db.prepare('INSERT INTO households(id,name,created_at) SELECT ?,?,? FROM admin_bootstrap_invites WHERE id=1 AND token=? AND expires_at>? AND NOT EXISTS (SELECT 1 FROM bootstrap WHERE id=1)').bind(h,String(x.household||'家族の台帳').trim().slice(0,100)||'家族の台帳',now,x.invite,Date.now()),db.prepare('INSERT INTO bootstrap(id,household_id) VALUES(1,?)').bind(h),db.prepare('INSERT INTO users(id,email,password_hash,salt,recovery_hash,created_at) VALUES(?,?,?,?,?,?)').bind(id,email,ph,salt,rh,now),db.prepare("INSERT INTO household_members(household_id,user_id,role) VALUES(?,?,'admin')").bind(h,id),db.prepare('DELETE FROM admin_bootstrap_invites WHERE id=1').bind()]:[
  db.prepare('INSERT INTO users(id,email,password_hash,salt,recovery_hash,created_at) SELECT ?,?,?,?,?,? FROM invitations WHERE token_hash=? AND household_id=? AND email=? AND consumed_at IS NULL AND expires_at>?').bind(id,email,ph,salt,rh,now,inviteHash,h,email,now),
  db.prepare("INSERT INTO household_members(household_id,user_id,role) VALUES(?,?,'member')").bind(h,id),
  db.prepare('UPDATE invitations SET consumed_at=? WHERE token_hash=? AND consumed_at IS NULL').bind(now,inviteHash)];
  await db.batch(statements)
 }catch{return fail('初期設定済み、登録済みメール、または招待が無効です',409)}
 return reply({ok:true,recovery},201,{'Set-Cookie':await session(db,id)})
}
export default {async scheduled(event,env,ctx){ctx.waitUntil(dailyBackup(env,event.scheduledTime))},async fetch(req,env){
 const u=new URL(req.url),path=u.pathname;
 if(path==='/bridge/v1'){if(!env.DB)return fail('Database not configured',503);try{return await externalBridge(req,env,{reply,fail,body,hash,limit})}catch(e){if(e instanceof InputError)return fail(e.message,e.status);return fail('Bridge request failed',500)}}
 if(path==='/mcp'){if(!env.DB)return fail('Database not configured',503);try{return await mcpRoute(req,env.DB,body)}catch{return fail('Agent request failed',500)}}
 if(!path.startsWith('/api/')){let res=await env.ASSETS.fetch(req);let h=new Headers(res.headers);h.set('Referrer-Policy','no-referrer');h.set('X-Content-Type-Options','nosniff');h.set('X-Frame-Options','SAMEORIGIN');h.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');h.set('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com https://apis.google.com https://*.gstatic.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; connect-src 'self' https://accounts.google.com https://*.googleapis.com https://apis.google.com https://*.gstatic.com; frame-src https://accounts.google.com https://docs.google.com https://drive.google.com https://*.googleusercontent.com; img-src 'self' data: https://*.googleusercontent.com https://*.gstatic.com; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'; worker-src 'self'");return new Response(res.body,{status:res.status,headers:h})}
 if(!['GET','HEAD'].includes(req.method)&&req.headers.get('Origin')!==u.origin)return fail('Origin not allowed',403);
 if(path==='/api/health'&&req.method==='GET'){
  
  if(!env.DB)return reply({ok:false,database:'binding_missing'},503);
  const required=['households','users','household_members','bootstrap','auth_sessions','invitations','auth_limits','admin_bootstrap_invites','planner_ledgers','planner_versions','planner_agent_tokens','planner_daily_backups','planner_movements','planner_ledger_meta','planner_period_rows','planner_item_rows','planner_plan_rows','planner_goal_rows','planner_goal_plan_rows','planner_goal_dependency_rows','planner_write_commands','auth_passkeys','auth_passkey_challenges','planner_bridge_tokens','planner_bridge_requests'];
  try{
   await env.DB.prepare('SELECT 1 AS ok').first();
   const rows=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
   const names=new Set(rows.results.map(r=>r.name)),missingTables=required.filter(n=>!names.has(n));
   if(missingTables.length)return reply({ok:false,database:'migration_required',missingTables},503);
   const initialized=!!(await env.DB.prepare('SELECT id FROM bootstrap WHERE id=1').first());
   const adminInvitationReady=!initialized&&!!(await env.DB.prepare('SELECT id FROM admin_bootstrap_invites WHERE id=1 AND expires_at>?').bind(Date.now()).first());
   return reply({ok:true,database:'ready',initialized,adminInvitationReady,schemaVersion:8,appVersion:'7.1.0'});
  }catch(e){console.error('D1 readiness check failed',String(e?.message||e).slice(0,300));return reply({ok:false,database:'query_failed'},503)}
 }
 if(!env.DB)return fail('Database not configured',503);
 const db=env.DB;
 try{
 if(path==='/api/auth/passkeys'||path.startsWith('/api/auth/passkeys/'))return await passkeyRoute(req,env,{reply,fail,body,context,hash,cookieToken,cookie,passwordHash,safeEqual,validPass,limit});
 if(path.startsWith('/api/auth/'))return await account(db,req,env,path);
 const me=await context(db,req);if(!me)return fail('ログインしてください',401);
 if(path.startsWith('/api/bridge/'))return await bridgeAdmin(req,env,me,{reply,fail,body,hash,token});
 const diagnostic=await diagnosticRoute(req,env,me);if(diagnostic)return diagnostic;
 const operation=await operationsRoute(req,env,me,body);if(operation)return operation;
 const planned=await plannerRoute(req,db,me,body);if(planned)return planned;
 if(path==='/api/members'&&req.method==='GET'){let r=await db.prepare('SELECT u.id,u.email,m.role FROM household_members m JOIN users u ON u.id=m.user_id WHERE m.household_id=? ORDER BY m.role,u.email').bind(me.householdId).all();return reply({members:r.results})}
 if(path==='/api/invite'&&req.method==='POST'){if(me.role!=='admin')return fail('管理者のみ招待できます',403);let x=await body(req,16384),email=emailOf(x.email);if(!validEmail(email))return fail('メールアドレスが不正です');if(await db.prepare('SELECT u.id FROM users u JOIN household_members m ON m.user_id=u.id WHERE u.email=?').bind(email).first())return fail('既に共有へ参加しています',409);let t=token(),now=Date.now();await db.batch([db.prepare('DELETE FROM invitations WHERE household_id=? AND email=? AND consumed_at IS NULL').bind(me.householdId,email),db.prepare('INSERT INTO invitations(token_hash,household_id,email,expires_at) VALUES(?,?,?,?)').bind(await hash(t),me.householdId,email,now+7*DAY)]);return reply({link:u.origin+'/#invite='+t,expiresAt:now+7*DAY})}
 if(path==='/api/members/remove'&&req.method==='POST'){if(me.role!=='admin')return fail('管理者のみ変更できます',403);let x=await body(req,16384);if(typeof x.id!=='string'||x.id===me.userId)return fail('管理者は削除できません');let r=await db.batch([db.prepare('DELETE FROM auth_sessions WHERE user_id=? AND EXISTS (SELECT 1 FROM household_members WHERE user_id=? AND household_id=? AND role=\'member\')').bind(x.id,x.id,me.householdId),db.prepare("DELETE FROM household_members WHERE household_id=? AND user_id=? AND role='member'").bind(me.householdId,x.id)]);return r[1].meta.changes?reply({ok:true}):fail('対象が見つかりません',404)}
 return fail('Not found',404)
 }catch(e){if(e instanceof InputError)return fail(e.message,e.status);console.error('API request failed',path);return fail('処理に失敗しました。設定・入力内容を確認してください',500)}
}};
