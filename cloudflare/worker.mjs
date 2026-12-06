// Single-workspace snapshot API. Atomic revision comparison in D1.
const MAX=500000;
const originDefault='https://kameusagiyahoo.github.io';
function clean(s){
 if(!s||s.version!==1||typeof s.title!=='string'||!Array.isArray(s.periods)||!Array.isArray(s.items)||!Array.isArray(s.plans))throw Error('Invalid ledger');
 const periods=s.periods, ps=new Set(periods), ids=new Set(), pids=new Set();
 if(periods.length>500||periods.some(x=>typeof x!=='string'||!x.trim())||ps.size!==periods.length||!(s.current===''||ps.has(s.current)))throw Error('Invalid periods');
 const n=x=>Number.isSafeInteger(x)&&x>=0, str=x=>typeof x==='string', notes=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.entries(x).every(([k,v])=>fields.includes(k)&&str(v));
 for(const i of s.items){if(!i||!str(i.id)||!i.id||ids.has(i.id)||!str(i.name)||!i.name.trim()||!str(i.category)||!str(i.memo)||!n(i.have)||!notes(i.notes,['category','name','have','memo']))throw Error('Invalid item');ids.add(i.id)}
 for(const p of s.plans){if(!p||!str(p.id)||!p.id||pids.has(p.id)||!ids.has(p.itemId)||!n(p.need)||!(p.buy===''||ps.has(p.buy))||!(p.use===''||ps.has(p.use))||!notes(p.notes,['need','buy','use']))throw Error('Invalid plan');pids.add(p.id)}
 return {version:1,title:s.title,periods,current:s.current,items:s.items,plans:s.plans,updated:new Date().toISOString()};
}
async function same(a,b){
 const enc=new TextEncoder(), x=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(a))),y=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(b)));let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0
}
async function limited(req){
 if(Number(req.headers.get('content-length')||0)>MAX)throw Error('Too large');
 const rd=req.body?.getReader();if(!rd)throw Error('Missing body');let length=0,parts=[];
 while(true){const {done,value}=await rd.read();if(done)break;length+=value.length;if(length>MAX){await rd.cancel();throw Error('Too large')}parts.push(value)}
 const all=new Uint8Array(length);let p=0;for(const part of parts){all.set(part,p);p+=part.length}return JSON.parse(new TextDecoder().decode(all));
}
async function get(db){const row=await db.prepare('SELECT revision, payload, updated_at FROM ledger WHERE id=1').first();return row?{revision:row.revision,state:JSON.parse(row.payload),updatedAt:row.updated_at}:{revision:0,state:null,updatedAt:null}}
export default {async fetch(req,env){
 const origin=req.headers.get('Origin'),allowed=env.ALLOWED_ORIGIN||originDefault;
 const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
 if(origin===allowed)Object.assign(h,{'Access-Control-Allow-Origin':allowed,'Access-Control-Allow-Methods':'GET, PUT, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'});
 const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:h});
 if(origin&&origin!==allowed)return reply({error:'Origin not allowed'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
 const path=new URL(req.url).pathname;
 if(path==='/health'&&req.method==='GET')return reply({ok:true,configured:typeof env.FAMILY_ACCESS_KEY==='string'&&env.FAMILY_ACCESS_KEY.length>=32&&!!env.DB});
 if(path!=='/api/ledger')return reply({error:'Not found'},404);
 if(!env.DB||typeof env.FAMILY_ACCESS_KEY!=='string'||env.FAMILY_ACCESS_KEY.length<32)return reply({error:'Server not configured'},503);
 const token=req.headers.get('Authorization')||'';
 if(!token.startsWith('Bearer ')||token.length>512||!await same(token.slice(7),env.FAMILY_ACCESS_KEY))return reply({error:'Unauthorized'},401);
 try{
  if(req.method==='GET')return reply(await get(env.DB));
  if(req.method!=='PUT')return reply({error:'Method not allowed'},405);
  let data,s;try{data=await limited(req);if(!Number.isSafeInteger(data.revision)||data.revision<0)throw Error('Invalid revision');s=clean(data.state)}catch(e){return reply({error:e.message},400)}
  const payload=JSON.stringify(s), time=s.updated;
  if(new TextEncoder().encode(payload).length>MAX)return reply({error:'Too large'},413);
  const result=data.revision===0?await env.DB.prepare('INSERT INTO ledger(id,revision,payload,updated_at) VALUES(1,1,?,?) ON CONFLICT(id) DO NOTHING').bind(payload,time).run():await env.DB.prepare('UPDATE ledger SET revision=revision+1,payload=?,updated_at=? WHERE id=1 AND revision=?').bind(payload,time,data.revision).run();
  if(result.meta.changes!==1)return reply({error:'Revision conflict'},409);
  return reply({revision:data.revision+1,state:s,updatedAt:time});
 }catch(e){console.error('Ledger operation failed');return reply({error:'Database operation failed'},500)}
}};
