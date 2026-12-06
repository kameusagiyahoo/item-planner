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
export function assess(s,p,i){
 let required=p.need,have=i.have;
 if(i.kind==='consumable'){
  const order=s.periods.indexOf(p.use);
  if(order>=0&&periodState(s,p.use)!=='past'){const relevant=s.plans.filter(q=>q.itemId===i.id&&s.periods.indexOf(q.use)>=0&&s.periods.indexOf(q.use)<=order&&periodState(s,q.use)!=='past');required=relevant.some(q=>q.need==null)?null:relevant.reduce((a,q)=>a+q.need,0)}
 }
 if(required==null||have==null){const timing=required==null&&have==null?'必要数・所持数未確認':required==null?'必要数未確認':'所持数未確認';return {q:'要確認',timing,tone:'future',text:'要確認 / '+timing,delta:null,required}}
 const delta=required-have,q=delta>0?'不足'+delta:delta<0?'余剰'+(-delta):'充足',u=periodState(s,p.use),b=periodState(s,p.buy),timing=delta<=0?'充足済':['past','current'].includes(u)?'使用時期到達':b==='past'?'予定超過':b==='current'?'購入予定期':b==='future'?'将来購入':'時期未設定';
 return {q,timing,tone:delta<=0?'ok':['予定超過','使用時期到達'].includes(timing)?'late':timing==='購入予定期'?'warn':'future',text:q+' / '+timing,delta,required};
}
export function mergeLedger(base,local,remote){
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),conflicts=[];
 const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 function merge(b,l,r,path){
  if(eq(l,r)||eq(b,r))return l;if(eq(b,l))return r;
  if(obj(b)&&obj(l)&&obj(r)){let out={};for(const k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){const x=merge(b[k],l[k],r[k],path+'.'+k);if(x!==undefined)Object.defineProperty(out,k,{value:x,enumerable:true,writable:true,configurable:true})}return out}
  if(['.items','.plans'].includes(path)&&[b,l,r].every(Array.isArray)){const m=a=>new Map(a.map(x=>[x.id,x]));let bm=m(b),lm=m(l),rm=m(r);return [...new Set([...rm.keys(),...lm.keys(),...bm.keys()])].map(id=>merge(bm.get(id),lm.get(id),rm.get(id),path+'.'+id)).filter(x=>x!==undefined)}
  conflicts.push(path);return l;
 }
 const strip=x=>{let y={...x};delete y.updated;return y};
 return {state:{...merge(strip(base),strip(local),strip(remote),''),updated:remote.updated},conflicts};
}

const META_KEYS=['title','periods','current','baseDate','periodMode','periodRanges'];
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
