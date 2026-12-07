import {readFileSync,statSync,writeFileSync} from 'node:fs';
import {executeRequest,validateRequest} from './protocol.mjs';
import {itemPlannerAdapter,itemPlannerScopedAdapter} from './adapters.mjs';
try{
 if(process.env.BRIDGE_PRIVATE_REPOSITORY!=='true')throw Error('PRIVATE_REPOSITORY_REQUIRED');
 const path='requests/current.json';if(statSync(path).size>16384)throw Error('REQUEST_TOO_LARGE');
 const request=validateRequest(JSON.parse(readFileSync(path,'utf8')));
 if(request.app!=='item-planner')throw Error('APP_NOT_CONFIGURED');
 const scoped=['scoped_search_items','propose_set_quantity','get_request_status'].includes(request.operation);
 const adapter=scoped?itemPlannerScopedAdapter({token:process.env.ITEM_PLANNER_BRIDGE_TOKEN}):itemPlannerAdapter({token:process.env.ITEM_PLANNER_READ_TOKEN});
 const response=await executeRequest(request,{'item-planner':adapter});
 writeFileSync('response.json',JSON.stringify(response,null,2),{mode:0o600,flag:'wx'});
 console.log('BRIDGE_READ_SUCCEEDED');
}catch{console.error('BRIDGE_READ_FAILED');process.exitCode=1}
