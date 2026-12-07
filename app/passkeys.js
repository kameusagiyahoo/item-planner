// WebAuthn browser bridge. Cryptographic verification is performed by SimpleWebAuthn on the server.
function passkeySupported(){return globalThis.isSecureContext===true&&typeof globalThis.PublicKeyCredential==='function'&&!!globalThis.navigator?.credentials}
function passkeyEncode(buffer){return btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function passkeyDecode(value){return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
async function passkeyCeremony(options,registration){
 if(!passkeySupported())throw Error('このブラウザーはパスキーに対応していません。Safariなどを利用してください');
 let publicKey={...options,challenge:passkeyDecode(options.challenge)};
 for(const key of ['excludeCredentials','allowCredentials'])if(options[key])publicKey[key]=options[key].map(c=>({...c,id:passkeyDecode(c.id)}));
 if(registration)publicKey.user={...options.user,id:passkeyDecode(options.user.id)};
 let credential;
 try{credential=registration?await navigator.credentials.create({publicKey}):await navigator.credentials.get({publicKey})}catch(e){throw Error(e?.name==='NotAllowedError'?'認証がキャンセルされたか、利用できるパスキーがありません。パスワードでもログインできます。':'パスキー認証を開始できませんでした。ブラウザーや端末の設定を確認してください')}
 if(!credential)throw Error('パスキーを取得できませんでした');
 const r=credential.response,response={clientDataJSON:passkeyEncode(r.clientDataJSON)};
 if(registration){response.attestationObject=passkeyEncode(r.attestationObject);response.transports=r.getTransports?.()||[]}
 else{response.authenticatorData=passkeyEncode(r.authenticatorData);response.signature=passkeyEncode(r.signature);response.userHandle=r.userHandle?passkeyEncode(r.userHandle):null}
 return {id:credential.id,rawId:passkeyEncode(credential.rawId),type:credential.type,response,clientExtensionResults:credential.getClientExtensionResults(),authenticatorAttachment:credential.authenticatorAttachment||undefined}
}
function passkeyManagement(x){
 const stamp=v=>v?new Date(v).toLocaleString('ja-JP'):'未使用';
 showDialog('パスキー管理','<p class="smallnote">パスキーは端末やパスワード管理サービスに保存されます。追加・解除には現在のパスワードが必要です。</p>'+x.passkeys.map(k=>'<div class="panel"><strong>'+esc(k.label)+'</strong><p class="smallnote">登録：'+esc(stamp(k.createdAt))+'<br>最終利用：'+esc(stamp(k.lastUsedAt))+'</p>'+btn('解除','cf-passkey-remove','danger','data-credential="'+esc(k.id)+'"')+'</div>').join('')+(x.passkeys.length?'':'<p>パスキーはまだ登録されていません。</p>'),btn('＋ パスキーを登録','cf-passkey-add','primary',passkeySupported()&&x.passkeys.length<x.max?'':'disabled'))
}
function passkeyAddDialog(){
 showDialog('パスキーを登録','<p>本人確認のため、現在のパスワードを入力してください。その後、Face ID・指紋・端末PINなどで登録します。</p><label class="field">名前（任意）<input id="passkey-label" maxlength="80" placeholder="例：iPhone"></label><label class="field">現在のパスワード<input id="passkey-password" type="password" autocomplete="current-password"></label>',btn('次へ','cf-passkey-register-options','primary'))
}
function passkeyRemoveDialog(id){
 showDialog('パスキーを解除','<p>このパスキーで新たにログインできなくなります。既にログイン中のセッションは維持されます。</p><label class="field">現在のパスワード<input id="passkey-password" type="password" autocomplete="current-password"></label>',btn('解除する','cf-passkey-remove-confirm','danger','data-credential="'+esc(id)+'"'))
}
