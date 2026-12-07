import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
const enc=new TextEncoder(),TTL=5*60*1000,MAX_KEYS=10;
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const isID=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,2048}$/.test(s);
const secureID=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const transportList=x=>Array.isArray(x)?x.filter(t=>['usb','nfc','ble','internal','hybrid','smart-card'].includes(t)):[];
export async function passkeyRoute(req,env,ctx){
 const u=new URL(req.url),path=u.pathname.slice('/api/auth/passkeys'.length),db=env.DB;
 const {reply,fail,body,context,hash,cookieToken,cookie,passwordHash,safeEqual,validPass,limit}=ctx;
 // Explicit origin pinning in production. localhost allowed for local development only.
 const expected=env.PASSKEY_ORIGIN|| (u.hostname==='localhost' ? u.origin : 'https://item-planner.nywhatisbudou.workers.dev');
 if(u.origin!==expected||!(u.protocol==='https:'||u.hostname==='localhost'))return fail('このURLではパスキーを利用できません',403);
 const rpID=u.hostname,now=Date.now(),register=path.startsWith('/register/'),manage=register||path===''||path==='/remove';
 const me=manage?await context(db,req):null;
 if(manage&&!me)return fail('ログインしてください',401);
 if(path===''&&req.method==='GET'){
  let rows=(await db.prepare('SELECT credential_id AS id,label,created_at AS createdAt,last_used_at AS lastUsedAt FROM auth_passkeys WHERE user_id=? AND rp_origin=? ORDER BY created_at DESC').bind(me.userId,expected).all()).results;
  return reply({passkeys:rows,max:MAX_KEYS})
 }
 if(req.method!=='POST')return fail('Method not allowed',405);
 if(!['/register/options','/register/verify','/login/options','/login/verify','/remove'].includes(path))return fail('Not found',404);
 if(!await limit(db,req,'passkeys:'+path,me?.email||''))return fail('試行回数が多いため、時間をおいて再試行してください',429);
 let x=await body(req,32768);
 const sessionHash=manage?await hash(cookieToken(req)):null;
 async function reauth(){
  if(!validPass(x.password))return false;
  let row=await db.prepare('SELECT password_hash,salt FROM users WHERE id=?').bind(me.userId).first();
  return !!row&&safeEqual(await passwordHash(x.password,row.salt),row.password_hash)
 }
 async function createChallenge(options,purpose){
  const id=secureID();
  await db.batch([db.prepare('DELETE FROM auth_passkey_challenges WHERE expires_at<=?').bind(now),db.prepare('INSERT INTO auth_passkey_challenges(id,challenge,purpose,user_id,session_hash,origin,expires_at) VALUES(?,?,?,?,?,?,?)').bind(id,options.challenge,purpose,me?.userId??null,sessionHash,expected,now+TTL)]);
  return reply({id,options})
 }
 async function consume(purpose){
  if(!isID(x.id))return null;
  return db.prepare('DELETE FROM auth_passkey_challenges WHERE id=? AND purpose=? AND origin=? AND expires_at>? AND user_id IS ? AND session_hash IS ? RETURNING challenge').bind(x.id,purpose,expected,Date.now(),me?.userId??null,sessionHash).first()
 }
 if(path==='/register/options'){
  if(!await reauth())return fail('現在のパスワードが違います',403);
  const rows=(await db.prepare('SELECT credential_id,transports FROM auth_passkeys WHERE user_id=? AND rp_origin=?').bind(me.userId,expected).all()).results;
  if(rows.length>=MAX_KEYS)return fail('パスキーは最大10件です');
  const options=await generateRegistrationOptions({rpName:'物品計画台帳',rpID,userID:enc.encode(me.userId),userName:me.email,userDisplayName:me.email,attestationType:'none',timeout:60000,excludeCredentials:rows.map(r=>({id:r.credential_id,transports:transportList(JSON.parse(r.transports))})),authenticatorSelection:{residentKey:'required',userVerification:'required'},supportedAlgorithmIDs:[-7,-257]});
  return createChallenge(options,'register')
 }
 if(path==='/register/verify'){
  const c=await consume('register');if(!c)return fail('登録の有効期限が切れました。最初からやり直してください',400);
  let result;try{result=await verifyRegistrationResponse({response:x.response,expectedChallenge:c.challenge,expectedOrigin:expected,expectedRPID:rpID,requireUserVerification:true,supportedAlgorithmIDs:[-7,-257]})}catch{return fail('パスキーの登録を検証できませんでした',400)}
  if(!result.verified||!result.registrationInfo)return fail('パスキーを検証できませんでした');
  const cred=result.registrationInfo.credential;
  const label=typeof x.label==='string'&&x.label.trim()?x.label.trim().slice(0,80):'パスキー';
  // Recheck membership and session at the actual write, including recovery/logout races.
  const r=await db.prepare("INSERT OR IGNORE INTO auth_passkeys(credential_id,user_id,public_key,counter,transports,label,created_at,rp_origin) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM auth_sessions s JOIN household_members m ON m.user_id=s.user_id WHERE s.token_hash=? AND s.user_id=? AND s.expires_at>?) AND (SELECT COUNT(*) FROM auth_passkeys WHERE user_id=? AND rp_origin=?)<?").bind(cred.id,me.userId,b64(cred.publicKey),cred.counter,JSON.stringify(transportList(x.response?.response?.transports)),label,Date.now(),expected,sessionHash,me.userId,Date.now(),me.userId,expected,MAX_KEYS).run();
  return r.meta.changes===1?reply({ok:true},201):fail('登録できませんでした。重複・登録上限・ログイン状態をご確認ください',409)
 }
 if(path==='/remove'){
  if(!isID(x.credentialId))return fail('パスキーIDが不正です');
  if(!await reauth())return fail('現在のパスワードが違います',403);
  const r=await db.prepare('DELETE FROM auth_passkeys WHERE credential_id=? AND user_id=? AND rp_origin=? AND EXISTS(SELECT 1 FROM auth_sessions WHERE token_hash=? AND user_id=? AND expires_at>?)').bind(x.credentialId,me.userId,expected,sessionHash,me.userId,Date.now()).run();
  return r.meta.changes===1?reply({ok:true}):fail('対象が見つかりません',404)
 }
 if(path==='/login/options'){
  const options=await generateAuthenticationOptions({rpID,allowCredentials:[],userVerification:'required',timeout:60000});
  return createChallenge(options,'login')
 }
 const c=await consume('login');if(!c)return fail('認証の有効期限が切れました。やり直してください',400);
 const id=x.response?.id;if(!isID(id))return fail('認証できませんでした',401);
 const key=await db.prepare('SELECT p.* FROM auth_passkeys p JOIN household_members m ON m.user_id=p.user_id WHERE p.credential_id=? AND p.rp_origin=?').bind(id,expected).first();
 if(!key||x.response?.response?.userHandle!==b64(enc.encode(key.user_id)))return fail('認証できませんでした',401);
 let verified;try{verified=await verifyAuthenticationResponse({response:x.response,expectedChallenge:c.challenge,expectedOrigin:expected,expectedRPID:rpID,credential:{id:key.credential_id,publicKey:bytes(key.public_key),counter:key.counter,transports:transportList(JSON.parse(key.transports))},requireUserVerification:true})}catch{return fail('パスキー認証に失敗しました',401)}
 if(!verified.verified)return fail('パスキー認証に失敗しました',401);
 // Session issuance is conditional on the credential still being valid. Batch is atomic.
 const t=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join(''),th=await hash(t),at=Date.now();
 const r=await db.batch([
  db.prepare('INSERT INTO auth_sessions(token_hash,user_id,expires_at) SELECT ?,p.user_id,? FROM auth_passkeys p JOIN household_members m ON m.user_id=p.user_id WHERE p.credential_id=? AND p.user_id=? AND p.rp_origin=? AND p.counter=? AND p.public_key=?').bind(th,at+7*86400000,id,key.user_id,expected,key.counter,key.public_key),
  db.prepare('UPDATE auth_passkeys SET counter=?,last_used_at=? WHERE credential_id=? AND EXISTS(SELECT 1 FROM auth_sessions WHERE token_hash=? AND user_id=?)').bind(verified.authenticationInfo.newCounter,at,id,th,key.user_id),
  db.prepare('DELETE FROM auth_sessions WHERE expires_at<=?').bind(at)
 ]);
 return r[0].meta.changes===1?reply({ok:true},200,{'Set-Cookie':cookie(t)}):fail('認証情報が変更されました。やり直してください',401)
}
