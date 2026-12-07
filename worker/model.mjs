export function normalizeMeta(s){
 const range=s?.periodRanges&&typeof s.periodRanges==='object'&&!Array.isArray(s.periodRanges)?s.periodRanges:{};
 const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 return {baseDate:validDate(s.baseDate)?s.baseDate:'',periodMode:s.periodMode==='auto'?'auto':'manual',periodRanges:Object.fromEntries((s.periods||[]).filter(p=>Object.hasOwn(range,p)&&range[p]&&Number.isInteger(range[p].start)&&Number.isInteger(range[p].end)&&range[p].start>=-3650&&range[p].end<=3650&&range[p].start<=range[p].end).map(p=>[p,{start:range[p].start,end:range[p].end}]))};
}
export function periodState(s,p,day){
 if(!p)return 'unknown';
 if(s.periodMode==='auto'&&s.baseDate){const r=s.periodRanges?.[p];if(!r)return 'unknown';const today=day||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());const d=Math.round((Date.parse(today)-Date.parse(s.baseDate))/86400000);return d<r.start?'future':d>r.end?'past':'current'}
 let curr=s.periods.indexOf(s.current),i=s.periods.indexOf(p);return curr<0||i<0?'unknown':i<curr?'past':i===curr?'current':'future';
}
export function activePeriods(s,day){return s.periods.filter(p=>periodState(s,p,day)==='current')}
export function assessmentIndex(s){const plans=new Map();for(const p of s.plans){let a=plans.get(p.itemId);if(!a)plans.set(p.itemId,a=[]);a.push(p)}return plans}
export function assess(s,p,i,day,index){
 let required=p.need,have=i.have;
 if(i.kind==='consumable'){
  const order=s.periods.indexOf(p.use);
  if(order>=0&&periodState(s,p.use,day)!=='past'){const relevant=(index?index.get(i.id)||[]:s.plans).filter(q=>q.itemId===i.id&&s.periods.indexOf(q.use)>=0&&s.periods.indexOf(q.use)<=order&&periodState(s,q.use,day)!=='past');required=relevant.some(q=>q.need==null)?null:relevant.reduce((a,q)=>a+q.need,0)}
 }
 if(required==null||have==null){const timing=required==null&&have==null?'必要数・所持数未確認':required==null?'必要数未確認':'所持数未確認';return {q:'要確認',timing,tone:'future',text:'要確認 / '+timing,delta:null,required}}
 const delta=required-have,q=delta>0?'不足'+delta:delta<0?'余剰'+(-delta):'充足',u=periodState(s,p.use,day),b=periodState(s,p.buy,day),timing=delta<=0?'充足済':['past','current'].includes(u)?'使用時期到達':b==='past'?'予定超過':b==='current'?'購入予定期':b==='future'?'将来購入':'時期未設定';
 return {q,timing,tone:delta<=0?'ok':['予定超過','使用時期到達'].includes(timing)?'late':timing==='購入予定期'?'warn':'future',text:q+' / '+timing,delta,required};
}
export function mergeLedger(base,local,remote,choices=null){
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),conflicts=[],details=[];
 const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 function merge(b,l,r,path,segments=[]){
  if(eq(l,r)||eq(b,r))return l;if(eq(b,l))return r;
  if(obj(b)&&obj(l)&&obj(r)){let out={};const coupled=segments.length===2&&segments[0]==='items';if(coupled){let stock=x=>({have:x.have,movement:x.movement});let x=mergeStock(stock(b),stock(l),stock(r),path,segments);out.have=x.have;out.movement=x.movement}for(const k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){if(coupled&&['have','movement'].includes(k))continue;const x=merge(b[k],l[k],r[k],path+'.'+k,[...segments,k]);if(x!==undefined)Object.defineProperty(out,k,{value:x,enumerable:true,writable:true,configurable:true})}return out}
  if(['.items','.plans','.groups'].includes(path)&&[b,l,r].every(Array.isArray)){const m=a=>new Map(a.map(x=>[x.id,x]));let bm=m(b),lm=m(l),rm=m(r);return [...new Set([...rm.keys(),...lm.keys(),...bm.keys()])].map(id=>merge(bm.get(id),lm.get(id),rm.get(id),path+'.'+id,[...segments,id])).filter(x=>x!==undefined)}
  return choose(b,l,r,path,segments);
 }
 function choose(b,l,r,path,segments){const key=JSON.stringify(segments);const choice=choices?.[key];if(choice==='local')return l;if(choice==='remote')return r;conflicts.push(path);details.push({key,segments,base:b,local:l,remote:r});return l}
 function mergeStock(b,l,r,path,segments){if(eq(l,r)||eq(b,r))return l;if(eq(b,l))return r;return choose(b,l,r,path+'.have',[...segments,'stock'])}
 const strip=x=>{let y={...x};delete y.updated;return y};
 return {state:{...merge(strip(base),strip(local),strip(remote),''),updated:remote.updated},conflicts,details};
}

const META_KEYS=['title','periods','current','baseDate','periodMode','periodRanges','groups','archived','budgetEnabled','budget'];
export function deltaLedger(base,local){
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const meta=Object.fromEntries(META_KEYS.filter(k=>!eq(base[k],local[k])).map(k=>[k,local[k]])),out={meta};
 for(const k of ['items','plans']){let b=new Map(base[k].map(x=>[x.id,x])),l=new Map(local[k].map(x=>[x.id,x]));out[k]={upsert:local[k].filter(x=>!eq(b.get(x.id),x)),remove:base[k].filter(x=>!l.has(x.id)).map(x=>x.id)}}
 return out;
}
export function applyDelta(base,delta){
 if(!delta||typeof delta!=='object'||Array.isArray(delta)||Object.keys(delta).some(k=>!['meta','items','plans'].includes(k))||!delta.meta||typeof delta.meta!=='object'||Array.isArray(delta.meta)||Object.keys(delta.meta).some(k=>!META_KEYS.includes(k)))throw Error('差分形式が不正です');
 let out={...base};for(const k of META_KEYS)if(Object.hasOwn(delta.meta,k))out[k]=delta.meta[k];
 for(const k of ['items','plans']){
  let d=delta[k];if(!d||!Array.isArray(d.upsert)||!Array.isArray(d.remove)||Object.keys(d).some(x=>!['upsert','remove'].includes(x)))throw Error('差分形式が不正です');
  let m=new Map(base[k].map(x=>[x.id,x])),seen=new Set();
  for(const id of d.remove){if(typeof id!=='string'||!m.has(id)||seen.has(id))throw Error('削除対象が不正です');seen.add(id);m.delete(id)}
  for(const row of d.upsert){if(!row||typeof row.id!=='string'||seen.has(row.id))throw Error('更新対象が不正です');seen.add(row.id);m.set(row.id,row)}
  out[k]=[...m.values()]
 }
 return out
}

export const MOVEMENT_REASONS=['purchase','use','discard','adjust','inventory','gift'];
export function normalizeMovement(x){
 if(!x||typeof x.id!=='string'||!x.id||x.id.length>100||!MOVEMENT_REASONS.includes(x.reason))return null;
 return {id:x.id,reason:x.reason,note:typeof x.note==='string'?x.note.slice(0,500):'',...(x.reason==='purchase'&&money(x.amount)!==null?{amount:money(x.amount)}:{})};
}
export function normalizeGroups(s,plans){
 const valid=new Set(plans.map(p=>p.id)),ids=new Set(),groups=[];
 if(s.groups!==undefined&&!Array.isArray(s.groups))throw Error('目的グループ形式が不正です');
 if((s.groups||[]).length>100)throw Error('目的グループは100件までです');
 for(const g of s.groups||[]){
  if(!g||typeof g.id!=='string'||!g.id||g.id.length>100||ids.has(g.id)||typeof g.name!=='string'||!g.name.trim()||g.name.length>100||!Array.isArray(g.planIds)||!Array.isArray(g.requires))throw Error('目的グループが不正です');
  if(g.planIds.some(x=>typeof x!=='string')||g.requires.some(x=>typeof x!=='string'))throw Error('グループ参照が不正です');
  ids.add(g.id);groups.push({id:g.id,name:g.name.trim(),planIds:[...new Set(g.planIds.filter(x=>valid.has(x)))],requires:[...new Set(g.requires)],note:typeof g.note==='string'?g.note.slice(0,500):''});
 }
 const map=new Map(groups.map(g=>[g.id,g]));
 for(const g of groups)g.requires=g.requires.filter(x=>map.has(x));
 const visiting=new Set(),done=new Set();
 function visit(id){if(visiting.has(id))throw Error('目的グループの依存関係が循環しています');if(done.has(id))return;visiting.add(id);for(const x of map.get(id).requires)visit(x);visiting.delete(id);done.add(id)}
 for(const g of groups)visit(g.id);
 return groups
}
export function goalStatus(s,id){
 const map=new Map((s.groups||[]).map(g=>[g.id,g])),plans=new Map(s.plans.map(p=>[p.id,p])),items=new Map(s.items.map(i=>[i.id,i])),seen=new Set(),all=new Set();
 function collect(g){if(!g||seen.has(g.id))return;seen.add(g.id);for(const p of g.planIds)all.add(p);for(const d of g.requires)collect(map.get(d))}
 collect(map.get(id));let done=0,unknown=0,short=0,index=assessmentIndex(s);
 for(const k of all){let p=plans.get(k),i=p&&items.get(p.itemId);if(!i)continue;let d=assess(s,p,i,undefined,index).delta;if(d===null)unknown++;else if(d>0)short++;else done++}
 return {total:done+unknown+short,done,unknown,short,planIds:[...all]};
}
export function reminders(s,day){
 const items=new Map(s.items.map(i=>[i.id,i])),out=[],index=assessmentIndex(s);
 for(const p of s.plans){let i=items.get(p.itemId);if(!i)continue;let a=assess(s,p,i,day,index),buy=periodState(s,p.buy,day),use=periodState(s,p.use,day);
  if(a.delta!==null&&a.delta<=0)continue;
  let level=['past','current'].includes(use)?'use':buy==='past'?'overdue':buy==='current'?'due':a.delta===null?'unknown':null;
  if(level)out.push({planId:p.id,name:i.name,category:i.category,level,delta:a.delta,buy:p.buy,use:p.use});
 }
 const priority={use:0,overdue:1,due:2,unknown:3};return out.sort((a,b)=>priority[a.level]-priority[b.level]||a.name.localeCompare(b.name,'ja'))
}
export function copyLedger(s,title,template=false){
 return {...s,title,archived:false,items:s.items.map(i=>{let x={...i,movement:null};if(template){x.have=null;x.notes={...x.notes};delete x.notes.have}return x}),current:template?'':s.current,baseDate:template?'':s.baseDate,periodMode:template?'manual':s.periodMode,updated:new Date().toISOString()}
}

export function money(v){return v===null||v===undefined?null:Number.isSafeInteger(v)&&v>=0&&v<=1000000000?v:null}
export function costForecast(s,planIds=null,day){
 const allowed=planIds?new Set(planIds):null,items=new Map(s.items.map(i=>[i.id,i])),by=new Map();
 const order=p=>{let k=s.periods.indexOf(p.buy);return k<0?Number.MAX_SAFE_INTEGER:k};
 const plans=s.plans.filter(p=>!allowed||allowed.has(p.id)).filter(p=>periodState(s,p.use,day)!=='past').slice().sort((a,b)=>order(a)-order(b));
 for(const p of plans){let i=items.get(p.itemId);if(!i)continue;let list=by.get(i.id)||[];list.push(p);by.set(i.id,list)}
 const rows=[];
 for(const [id,pp] of by){
  const i=items.get(id);let reserved=0,uncertain=i.have===null;
  for(const p of pp){
   if(p.need===null)uncertain=true;
   let target=p.need===null?reserved:i.kind==='consumable'?reserved+p.need:Math.max(reserved,p.need);
   let quantity=uncertain?null:Math.max(0,target-i.have)-Math.max(0,reserved-i.have);reserved=target;
   if(quantity===0)continue;
   let amount=quantity===null||i.unitPrice==null?null:quantity*i.unitPrice;
   if(amount!==null&&!Number.isSafeInteger(amount))amount=null;
   rows.push({planId:p.id,itemId:id,name:i.name,category:i.category,buy:p.buy,quantity,unitPrice:i.unitPrice??null,amount});
  }
 }
 const total=rows.reduce((a,r)=>a+(r.amount??0),0);
 return {rows,total:Number.isSafeInteger(total)?total:null,unknown:rows.filter(r=>r.amount===null).length};
}

export function consumptionForecast(s,movements,now=Date.now()){
 const start=now-30*86400000, by=new Map();
 for(const m of movements){let t=Date.parse(m.createdAt);if(!Number.isFinite(t)||t<start||t>now)continue;let list=by.get(m.itemId)||[];list.push({...m,t});by.set(m.itemId,list)}
 return s.items.filter(i=>i.kind==='consumable').map(i=>{
  const rows=by.get(i.id)||[],uses=rows.filter(m=>m.reason==='use'&&m.beforeQty!=null&&m.afterQty!=null&&m.beforeQty>m.afterQty);
  const days=rows.length?Math.max(1,(now-rows.reduce((min,m)=>Math.min(min,m.t),now))/86400000):0;
  const used=uses.reduce((a,m)=>a+m.beforeQty-m.afterQty,0),valid=uses.length>=3&&days>=7&&i.have!==null&&used>0;
  const daily=valid?used/days:null,remainingDays=valid?Math.floor(i.have/daily):null;
  return {itemId:i.id,name:i.name,have:i.have,daily,remainingDays,observedDays:Math.floor(days),events:uses.length,stockoutDate:remainingDays!==null?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now+remainingDays*86400000)):null}
 }).sort((a,b)=>(a.remainingDays??Infinity)-(b.remainingDays??Infinity))
}
