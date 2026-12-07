function bridgePanel(keys,requests){
 const status={pending:'承認待ち',applied:'反映済み',rejected:'却下済み',expired:'期限切れ'};
 const label=x=>x===null?'未確認':String(x);
 const cards=requests.requests.map(r=>'<div class="panel"><strong>'+esc(r.name)+'</strong><p class="smallnote">'+esc(r.category)+' / 使用：'+esc(r.period)+'<br>'+esc(status[r.status]||r.status)+' ・ 版 '+esc(r.revision)+'</p><p>所持数：'+esc(label(r.before))+' → <strong>'+esc(label(r.value))+'</strong></p>'+(r.status==='pending'?'<p class="smallnote">同じ物品IDの他の時期の計画にも所持数が共有されます。</p>'+btn('確認して反映','cf-bridge-approve','primary','data-request="'+esc(r.requestId)+'"')+btn('却下','cf-bridge-reject','danger','data-request="'+esc(r.requestId)+'"'):'')+'</div>').join('');
 const tokens=keys.tokens.map(t=>'<div class="panel"><strong>'+esc(t.label)+'</strong><p class="smallnote">期限：'+esc(new Date(t.expiresAt).toLocaleDateString('ja-JP'))+'</p>'+btn('失効','cf-bridge-revoke','danger','data-token="'+esc(t.id)+'"')+'</div>').join('');
 showDialog('外部連携・変更依頼','<p class="smallnote">現在の台帳専用。外部キーでは検索と変更案の提出だけが可能です。管理者が承認するまで在庫は変わりません。</p><h3>変更依頼（最新100件）</h3>'+ (cards||'<p>依頼はありません。</p>')+'<h3>外部連携キー</h3>'+ (tokens||'<p>有効キーはありません。</p>')+'<label class="field">キー名<input id="bridge-label" value="App Bridge"></label>',btn('キー発行','cf-bridge-issue','primary')+btn('更新','cf-bridge','soft'))
}
