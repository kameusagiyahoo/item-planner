// No arbitrary URL, method, SQL, or tool name from a request.
export async function demoAdapter(operation,args){
 const rows=[{itemId:'dummy-gauze',planId:'dummy-plan',品名:'DEMO_GAUZE',必要数:5,所持数:2,結果:'不足3',購入時期:'demo',使用時期:'demo'}];
 if(operation==='list_ledgers')return {ledgers:[{id:'main',title:'SYNTHETIC_DEMO',revision:1}]};
 if(operation!=='search_items')throw Error('OPERATION_DENIED');
 if(args.ledgerId&&args.ledgerId!=='main')throw Error('LEDGER_NOT_FOUND');
 const filtered=rows.filter(r=>(!args.query||r.品名.toLowerCase().includes(args.query.toLowerCase()))&&(!args.period||args.period==='demo')&&(!args.status||['all','short'].includes(args.status)));
 const offset=args.offset??0,limit=args.limit??30;
 return {ledgerId:'main',revision:1,total:filtered.length,offset,rows:filtered.slice(offset,offset+limit),nextOffset:offset+limit<filtered.length?offset+limit:null}
}
const ENDPOINT='https://item-planner.nywhatisbudou.workers.dev/mcp';
export function itemPlannerAdapter({token,fetchImpl=globalThis.fetch}={}){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('APP_TOKEN_NOT_CONFIGURED');
 return async(operation,args,requestId)=>{
  if(!['list_ledgers','search_items'].includes(operation))throw Error('OPERATION_DENIED');
  const r=await fetchImpl(ENDPOINT,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2025-11-25'},
   body:JSON.stringify({jsonrpc:'2.0',id:requestId,method:'tools/call',params:{name:operation,arguments:args}})});
  if(!r.ok)throw Error('UPSTREAM_HTTP_'+r.status);
  if(!r.headers.get('content-type')?.includes('application/json'))throw Error('UPSTREAM_FORMAT');
  const stream=r.body?.getReader();if(!stream)throw Error('UPSTREAM_FORMAT');
  let n=0,chunks=[];for(;;){const x=await stream.read();if(x.done)break;n+=x.value.length;if(n>1000000){await stream.cancel();throw Error('UPSTREAM_TOO_LARGE')}chunks.push(x.value)}
  const data=new Uint8Array(n);let at=0;for(const x of chunks){data.set(x,at);at+=x.length}
  let envelope;try{envelope=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))}catch{throw Error('UPSTREAM_FORMAT')}
  if(envelope.jsonrpc!=='2.0'||envelope.id!==requestId||envelope.error||envelope.result?.isError||!Array.isArray(envelope.result?.content))throw Error('UPSTREAM_ERROR');
  const content=envelope.result.content;if(content.length!==1||content[0].type!=='text'||typeof content[0].text!=='string')throw Error('UPSTREAM_FORMAT');
  try{return JSON.parse(content[0].text)}catch{throw Error('UPSTREAM_FORMAT')}
 }
}

const SCOPED_ENDPOINT='https://item-planner.nywhatisbudou.workers.dev/bridge/v1';
export function itemPlannerScopedAdapter({token,fetchImpl=globalThis.fetch}={}){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('APP_TOKEN_NOT_CONFIGURED');
 return async(operation,args,requestId)=>{
  if(!['scoped_search_items','propose_set_quantity','get_request_status'].includes(operation))throw Error('OPERATION_DENIED');
  const op=operation==='scoped_search_items'?'search_items':operation;
  const r=await fetchImpl(SCOPED_ENDPOINT,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({version:'app-bridge-v1',requestId,app:'item-planner',operation:op,arguments:args})});
  if(!r.ok)throw Error('UPSTREAM_HTTP_'+r.status);
  if(!r.headers.get('content-type')?.includes('application/json'))throw Error('UPSTREAM_FORMAT');
  let n=0,chunks=[];const reader=r.body?.getReader();if(!reader)throw Error('UPSTREAM_FORMAT');
  for(;;){let x=await reader.read();if(x.done)break;n+=x.value.length;if(n>1000000){await reader.cancel();throw Error('UPSTREAM_TOO_LARGE')}chunks.push(x.value)}
  const data=new Uint8Array(n);let at=0;for(let chunk of chunks){data.set(chunk,at);at+=chunk.length}
  const x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
  if(x.version!=='app-bridge-v1'||x.requestId!==requestId||x.operation!==op||x.app!=='item-planner'||x.ok!==true||!x.result)throw Error('UPSTREAM_ERROR');
  return x.result
 }
}
