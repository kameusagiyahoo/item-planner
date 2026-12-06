const MAX=500000;
export function clean(s){
 if(!s||s.version!==1||typeof s.title!=='string'||!Array.isArray(s.periods)||!Array.isArray(s.items)||!Array.isArray(s.plans))throw Error('Invalid ledger');
 const periods=s.periods, ps=new Set(periods), ids=new Set(), pids=new Set();
 if(periods.length>500||periods.some(x=>typeof x!=='string'||!x.trim())||ps.size!==periods.length||!(s.current===''||ps.has(s.current)))throw Error('Invalid periods');
 const n=x=>Number.isSafeInteger(x)&&x>=0, str=x=>typeof x==='string', notes=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.entries(x).every(([k,v])=>fields.includes(k)&&str(v));
 for(const i of s.items){if(!i||!str(i.id)||!i.id||ids.has(i.id)||!str(i.name)||!i.name.trim()||!str(i.category)||!str(i.memo)||!n(i.have)||!notes(i.notes,['category','name','have','memo']))throw Error('Invalid item');ids.add(i.id)}
 for(const p of s.plans){if(!p||!str(p.id)||!p.id||pids.has(p.id)||!ids.has(p.itemId)||!n(p.need)||!(p.buy===''||ps.has(p.buy))||!(p.use===''||ps.has(p.use))||!notes(p.notes,['need','buy','use']))throw Error('Invalid plan');pids.add(p.id)}
 return {version:1,title:s.title,periods,current:s.current,items:s.items,plans:s.plans,updated:new Date().toISOString()};
}
