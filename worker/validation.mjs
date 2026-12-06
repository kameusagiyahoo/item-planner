import {normalizeMeta,normalizeGroups,normalizeMovement,money} from './model.mjs';
export function clean(s,preserveUpdated=false){
 if(!s||s.version!==1||typeof s.title!=='string'||!Array.isArray(s.periods)||!Array.isArray(s.items)||!Array.isArray(s.plans))throw Error('台帳形式が不正です');
 const periods=s.periods,ps=new Set(periods),ids=new Set(),pids=new Set();
 if(periods.length>500||periods.some(x=>typeof x!=='string'||!x.trim())||ps.size!==periods.length||!(s.current===''||ps.has(s.current)))throw Error('時期が不正です');
 const n=x=>x===null||(Number.isSafeInteger(x)&&x>=0),str=x=>typeof x==='string',notes=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.entries(x).every(([k,v])=>fields.includes(k)&&str(v));
 const items=[],plans=[];
 for(const i of s.items){if(!i||!str(i.id)||!i.id||ids.has(i.id)||!str(i.name)||!i.name.trim()||!str(i.category)||!str(i.memo)||!n(i.have)||!notes(i.notes,['category','name','have','memo']))throw Error('物品データが不正です');ids.add(i.id);items.push({id:i.id,name:i.name,category:i.category,have:i.have,memo:i.memo,notes:i.notes,kind:i.kind==='consumable'?'consumable':'reusable',movement:normalizeMovement(i.movement),unitPrice:money(i.unitPrice)})}
 const keys=new Set();
 for(const p of s.plans){if(!p||!str(p.id)||!p.id||pids.has(p.id)||!ids.has(p.itemId)||!n(p.need)||!(p.buy===''||ps.has(p.buy))||!(p.use===''||ps.has(p.use))||!notes(p.notes,['need','buy','use']))throw Error('計画データが不正です');pids.add(p.id);let key=JSON.stringify([p.itemId,p.buy,p.use]);if(keys.has(key))throw Error('同じ物品・時期の計画が重複しています');keys.add(key);plans.push({id:p.id,itemId:p.itemId,need:p.need,buy:p.buy,use:p.use,notes:p.notes})}
 return {version:1,title:s.title,periods,current:s.current,items,plans,...normalizeMeta(s),groups:normalizeGroups(s,plans),archived:s.archived===true,budgetEnabled:s.budgetEnabled===true,budget:money(s.budget),updated:preserveUpdated&&typeof s.updated==='string'?s.updated:new Date().toISOString()}
}
