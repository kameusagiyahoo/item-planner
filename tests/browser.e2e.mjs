import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {chromium} from 'playwright';
import worker from '../worker/index.mjs';
const sqlite=new DatabaseSync(':memory:');
for(const f of ['0001_native_accounts.sql','0002_admin_invitation.sql','0003_ledger_v2.sql','0004_daily_operations.sql','0005_relational_read.sql','0006_relational_write.sql','0007_passkeys.sql','0008_bridge_requests.sql'])sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const DB={prepare(sql){let args=[];return {bind(...v){args=v;return this},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return {results:sqlite.prepare(sql).all(...args)}},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}}}},async batch(stmts){sqlite.exec('BEGIN');try{let a=[];for(const s of stmts)a.push(await s.run());sqlite.exec('COMMIT');return a}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const files={'/':'index.html','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/sw.js':'sw.js'};
const types={'/':'text/html; charset=utf-8','/manifest.webmanifest':'application/manifest+json','/icon.svg':'image/svg+xml','/sw.js':'text/javascript'};
const env={DB,ASSETS:{async fetch(req){let p=new URL(req.url).pathname;return files[p]?new Response(readFileSync('dist/'+files[p]),{headers:{'Content-Type':types[p]}}):new Response('not found',{status:404})}}};
let origin,server=createServer(async(req,res)=>{try{let chunks=[];for await(const b of req)chunks.push(b);let r=await worker.fetch(new Request(origin+req.url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})}),env);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))}catch(e){res.writeHead(500);res.end(String(e))}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://localhost:'+server.address().port;
const invite=sqlite.prepare(readFileSync('scripts/issue-admin-invitation.sql','utf8')).get().token;
const call=(path,method,data,cookie='')=>worker.fetch(new Request(origin+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})}),env);
let auth=await call('/api/auth/setup','POST',{email:'browser@example.com',password:'safe-password-123',invite});assert.equal(auth.status,201);
const cookie=auth.headers.get('Set-Cookie').split(';')[0];
const s={version:1,title:'実機相当テスト',periods:['今','次'],current:'今',items:[{id:'a',name:'ガーゼ',category:'衣類',have:1,memo:'',notes:{},unitPrice:200}],plans:[{id:'p',itemId:'a',need:5,buy:'今',use:'今',notes:{}}],budgetEnabled:true,budget:3000,groups:[]};
assert.equal((await call('/api/ledger','PUT',{revision:0,state:s},cookie)).status,200);
let browser;
try{
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto(origin);await page.locator('#auth-form').waitFor();assert.equal(await page.locator('[data-action="cf-setup"]').count(),0);await page.locator('[data-action="cf-password-toggle"]').click();assert.equal(await page.locator('#auth-password').getAttribute('type'),'text');await page.locator('[data-action="cf-password-toggle"]').click();await page.locator('[data-action="cf-recover"]').click();await page.locator('#auth-recovery').waitFor();await page.locator('[data-action="cf-login"]').click();await page.locator('#auth-email').fill('browser@example.com');await page.locator('#auth-password').fill('safe-password-123');await page.locator('button[data-action="cf-auth"]').click();await page.getByText('実機相当テスト',{exact:false}).first().waitFor();
 await page.locator('.mobile-list button[data-action="detail"]').first().waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 const click=async(a,extra='')=>page.locator('button[data-action="'+a+'"]'+extra).filter({visible:true}).first().click();
 // Mobile quick review: change actual on-hand quantity, close, await server commit.
 await click('mobile-review');await click('op-review-start','[data-field="have"]');await page.locator('#op-review-value').fill('2');await click('op-review-save');await click('close');
 await page.waitForFunction(()=>document.querySelector('#cf-status')?.textContent==='共有保存済み');
 let live=await (await call('/api/ledger','GET',null,cookie)).json();assert.equal(live.state.items[0].have,2);
 await click('nav-more');await click('tab','[data-tab="cost"]');await page.getByText('購入費用の見込み').waitFor();assert.equal(await page.locator('.cost-total').innerText(),'600円');
 await click('cost-prices');await page.locator('[data-price-item="a"]').fill('300');await click('cost-prices-save');
 await page.waitForFunction(()=>document.querySelector('#cf-status')?.textContent==='共有保存済み');assert.equal(await page.locator('.cost-total').innerText(),'900円');
 await page.reload();await page.locator('.mobile-list button[data-action="detail"]').first().waitFor();await click('detail','[data-id="p"]');
 assert.equal(await page.locator('#detail-price').inputValue(),'300');await click('close');
 // Existing open page may edit offline, then reconcile via local draft and online event.
 await ctx.setOffline(true);await click('mobile-review');await click('op-review-start','[data-field="have"]');await page.locator('#op-review-value').fill('3');await click('op-review-save');await click('close');
 assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.includes('-draft-'))),true);
 await ctx.setOffline(false);await page.waitForFunction(()=>document.querySelector('#cf-status')?.textContent==='共有保存済み');
 live=await (await call('/api/ledger','GET',null,cookie)).json();assert.equal(live.state.items[0].have,3);assert.equal(live.state.items[0].unitPrice,300);

 // Verify unsynced Undo and a real stale revision conflict (server-side second editor).
 await ctx.setOffline(true);
 await click('mobile-review');await click('op-review-start','[data-field="have"]');await page.locator('#op-review-value').fill('9');await click('op-review-save');await click('close');
 await page.locator('button[data-action="cf-undo"]').waitFor();await click('cf-undo');
 assert.equal(await page.locator('#cf-status').textContent(),'共有保存済み');
 await ctx.setOffline(false);
 await ctx.setOffline(true);
 await click('mobile-review');await click('op-review-start','[data-field="have"]');await page.locator('#op-review-value').fill('5');await click('op-review-save');await click('close');
 let second=await (await call('/api/ledger','GET',null,cookie)).json();let other=structuredClone(second.state);other.items[0].have=7;other.items[0].memo='共有側の補足';
 assert.equal((await call('/api/ledger','PUT',{revision:second.revision,state:other},cookie)).status,200);
 await ctx.setOffline(false);
 await page.locator('button[data-action="cf-resolve"]').waitFor();await click('cf-resolve');
 await page.getByRole('heading',{name:'編集内容の競合'}).waitFor();
 await page.locator('input[name="resolve-0"][value="local"]').check();await click('cf-resolve-apply');
 await page.waitForFunction(()=>document.querySelector('#cf-status')?.textContent==='共有保存済み');
 live=await (await call('/api/ledger','GET',null,cookie)).json();assert.equal(live.state.items[0].have,5);assert.equal(live.state.items[0].memo,'共有側の補足');
 await click('nav-more');await click('tab','[data-tab="settings"]');await page.getByText('保存・履歴・管理',{exact:true}).click();await click('cf-diagnostics');await page.getByRole('heading',{name:'システム診断'}).waitFor();assert.ok((await page.locator('#dialog').innerText()).includes('一致'));await click('close');

 // WebAuthn resident credential on a virtual authenticator; verify real signatures.
 const cdp=await ctx.newCDPSession(page);await cdp.send('WebAuthn.enable');
 const {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 await click('cf-passkeys');await page.getByRole('heading',{name:'パスキー管理'}).waitFor();await click('cf-passkey-add');
 await page.locator('#passkey-label').fill('テスト端末');await page.locator('#passkey-password').fill('safe-password-123');await click('cf-passkey-register-options');await page.locator('button[data-action="cf-passkey-verify"]').waitFor();await click('cf-passkey-verify');
 await page.locator('#dialog').getByText('テスト端末',{exact:true}).waitFor();await click('close');
 let keys=await (await call('/api/auth/passkeys','GET',null,cookie)).json();assert.equal(keys.passkeys.length,1);
 const credential=await cdp.send('WebAuthn.getCredentials',{authenticatorId});assert.equal(credential.credentials.length,1);
 await click('cf-logout');await page.locator('#auth-form').waitFor();assert.equal(await page.locator('#auth-email').inputValue(),'');
 await click('cf-passkey-login-options');await page.locator('button[data-action="cf-passkey-verify"]').waitFor();
 let signed=page.waitForRequest(r=>r.url().endsWith('/api/auth/passkeys/login/verify')&&r.method()==='POST');await click('cf-passkey-verify');let assertion=(await signed).postDataJSON();
 await page.locator('.mobile-list button[data-action="detail"]').first().waitFor();
 assert.equal((await call('/api/auth/passkeys/login/verify','POST',assertion)).status,400);
 await click('nav-more');await click('tab','[data-tab="settings"]');await click('cf-passkeys');await page.locator('#dialog').getByText('テスト端末',{exact:true}).waitFor();await click('cf-passkey-remove');await page.locator('#passkey-password').fill('safe-password-123');await click('cf-passkey-remove-confirm');
 await page.locator('#dialog').getByText('パスキーはまだ登録されていません。',{exact:true}).waitFor();await click('close');assert.equal((await (await call('/api/auth/passkeys','GET',null,cookie)).json()).passkeys.length,0);
 await cdp.send('WebAuthn.removeVirtualAuthenticator',{authenticatorId});

 // The admin inbox receives a synthetic request from a scoped external key.
 const scoped=await (await call('/api/bridge/tokens','POST',{label:'E2E bridge'},cookie)).json();
 const ext=(operation,args,id=crypto.randomUUID())=>worker.fetch(new Request(origin+'/bridge/v1',{method:'POST',headers:{Authorization:'Bearer '+scoped.token,'Content-Type':'application/json'},body:JSON.stringify({version:'app-bridge-v1',requestId:id,app:'item-planner',operation,arguments:args})}),env);
 const search=(await (await ext('search_items',{query:'ガーゼ',period:'今'})).json()).result;
 const reqId=crypto.randomUUID();assert.equal((await (await ext('propose_set_quantity',{revision:search.revision,itemId:'a',planId:'p',before:5,value:2},reqId)).json()).result.status,'pending');
 await page.getByText('保存・履歴・管理',{exact:true}).click();await click('cf-bridge');await page.getByRole('heading',{name:'外部連携・変更依頼'}).waitFor();await click('cf-bridge-approve');
 await page.locator('#dialog').getByText(/反映済み/).waitFor();await click('close');
 assert.equal((await (await call('/api/ledger','GET',null,cookie)).json()).state.items[0].have,2);
 assert.equal((await (await ext('get_request_status',{requestId:reqId})).json()).result.status,'applied');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);const cached=await page.evaluate(async()=>{const keys=await caches.keys();const all=[];for(const key of keys)for(const req of await (await caches.open(key)).keys())all.push(new URL(req.url).pathname);return all});assert.ok(cached.includes('/'));assert.ok(cached.every(x=>['/','/manifest.webmanifest','/icon.svg'].includes(x)));await ctx.setOffline(true);await page.reload();await page.locator('#app').getByText('オフラインです。再接続後にログインしてください。',{exact:true}).waitFor();assert.equal(await page.locator('.mobile-list').count(),0);assert.deepEqual(errors,[]);
 await ctx.close();console.log('Browser E2E passed: mobile review, cost, persistence, offline edit, Undo, conflict resolution, diagnostics, passkeys and external approval');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));sqlite.close()}
