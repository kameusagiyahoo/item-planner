import {readFileSync,statSync,writeFileSync} from 'node:fs';
import {executeRequest,validateRequest} from './protocol.mjs';
import {itemPlannerAdapter} from './adapters.mjs';
try{
 if(process.env.BRIDGE_PRIVATE_REPOSITORY!=='true')throw Error('PRIVATE_REPOSITORY_REQUIRED');
 const path='requests/current.json';if(statSync(path).size>16384)throw Error('REQUEST_TOO_LARGE');
 const request=validateRequest(JSON.parse(readFileSync(path,'utf8')));
 if(request.app!=='item-planner')throw Error('APP_NOT_CONFIGURED');
 const response=await executeRequest(request,{'item-planner':itemPlannerAdapter({token:process.env.ITEM_PLANNER_READ_TOKEN})});
 writeFileSync('response.json',JSON.stringify(response,null,2),{mode:0o600,flag:'wx'});
 console.log('BRIDGE_READ_SUCCEEDED');
}catch{console.error('BRIDGE_READ_FAILED');process.exitCode=1}
