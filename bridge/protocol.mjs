// Transport-independent read-only request/response envelope.
export const VERSION='app-bridge-v1';
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).every(k=>keys.includes(k));
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
const requestId=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(x);
const safeText=(x,max)=>typeof x==='string'&&x.length<=max;
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export const operations=Object.freeze({
 list_ledgers:{readOnly:true,validate:a=>exact(a,[])},
 search_items:{readOnly:true,validate:a=>exact(a,['ledgerId','query','period','status','offset','limit'])&&
  (a.ledgerId===undefined||id(a.ledgerId))&&(a.query===undefined||safeText(a.query,200))&&
  (a.period===undefined||safeText(a.period,100))&&(a.status===undefined||['all','short','unknown','enough'].includes(a.status))&&
  (a.offset===undefined||integer(a.offset,0,100000))&&(a.limit===undefined||integer(a.limit,1,100))}
});
export function validateRequest(x,{demoOnly=false}={}){
 if(!exact(x,['version','requestId','app','operation','arguments'])||x.version!==VERSION||!requestId(x.requestId)||
  !['demo','item-planner'].includes(x.app)||(demoOnly&&x.app!=='demo')||
  typeof x.operation!=='string'||!Object.hasOwn(operations,x.operation)||!operations[x.operation].validate(x.arguments))throw Error('INVALID_REQUEST');
 return x
}
export async function executeRequest(x,adapters,options={}){
 const r=validateRequest(x,options);
 if(!Object.hasOwn(adapters,r.app)||typeof adapters[r.app]!=='function')throw Error('APP_NOT_CONFIGURED');
 const result=await adapters[r.app](r.operation,r.arguments,r.requestId);
 return {version:VERSION,requestId:r.requestId,app:r.app,operation:r.operation,ok:true,readOnly:true,result}
}
