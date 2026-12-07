import {readFileSync,statSync} from 'node:fs';
import {executeRequest} from './protocol.mjs';
import {demoAdapter} from './adapters.mjs';
// Public demo never calls production or uses secrets.
const path='bridge/requests/demo.json';
try{
 if(statSync(path).size>16384)throw Error('REQUEST_TOO_LARGE');
 const request=JSON.parse(readFileSync(path,'utf8'));
 const response=await executeRequest(request,{demo:demoAdapter},{demoOnly:true});
 console.log('BRIDGE_DEMO_RESULT '+JSON.stringify(response));
}catch{console.error('BRIDGE_DEMO_FAILED');process.exitCode=1}
