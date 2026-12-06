// Native daily operations, shared ledger UI. No external dependencies.
let reviewQueue=null,goalEditId='',movementItem='',alertMode='';
const movementLabels={purchase:'購入',use:'使用',discard:'廃棄',adjust:'調整',inventory:'棚卸し',gift:'譲渡・受取'};
const alertLabels={use:'使用時期到達',overdue:'購入予定超過',due:'購入予定期',unknown:'数量要確認'};
function resetOperations(){reviewQueue=null;goalEditId='';movementItem='';alertMode=''}
function quickPanel(list){
 const n=new Set(list.map(r=>r.i.id)).size;
 return '<section class="panel"><h3>まとめて確認</h3><p class="smallnote">絞り込み中の '+n+' 物品・'+list.length+' 計画を順番に確認できます。</p><div class="flex">'+btn('所持数を連続確認','op-review-start','primary','data-field="have"')+btn('必要数を連続確認','op-review-start','soft','data-field="need"')+btn('購入・使用時期を確認','op-review-start','soft','data-field="period"')+'</div></section>'
}
function reviewStart(field){
 const list=filtered(),ids=[],seen=new Set();for(const r of list){if(field==='have'&&seen.has(r.i.id))continue;seen.add(r.i.id);ids.push(r.p.id)}
 if(!ids.length)return toast('対象の計画がありません');
 reviewQueue={field,ids,index:0,saved:0,skipped:0};return reviewPage()
}
function reviewPage(){
 const q=reviewQueue;if(!q)return;
 if(q.index>=q.ids.length)return showDialog('連続確認が完了しました','<div class="panel"><p>確認・保存：'+q.saved+'件</p><p>スキップ：'+q.skipped+'件</p><p class="smallnote">変更は端末に随時保存し、画面を閉じた後に共有保存します。画面上部の保存状態を確認してください。</p></div>',btn('一覧へ戻る','close','primary'));
 let r=getRow(q.ids[q.index]);if(!r){q.index++;q.skipped++;return reviewPage()}
 let body='<p class="smallnote">'+(q.index+1)+' / '+q.ids.length+' 件 ・ '+esc(r.i.category)+'</p><progress class="op-progress" value="'+(q.index+1)+'" max="'+q.ids.length+'"></progress><h2>'+esc(r.i.name)+'</h2><p>'+esc(r.i.memo||'')+'</p>';
 if(q.field==='period')body+='<label class="field">購入時期<select id="op-review-buy">'+opts(state.periods,r.p.buy)+'</select></label><label class="field">使用時期<select id="op-review-use">'+opts(state.periods,r.p.use)+'</select></label><p class="smallnote">必要数：'+esc(r.p.need??'未確認')+' / 所持数：'+esc(r.i.have??'未確認')+'</p>';
 else body+='<p class="smallnote">'+(q.field==='have'?'必要数：'+esc(r.p.need??'未確認'):'所持数：'+esc(r.i.have??'未確認'))+'</p><label class="field">'+LABEL[q.field]+'<div class="op-move-row">'+btn('−','op-review-minus','soft')+'<input id="op-review-value" class="op-qty" type="number" inputmode="numeric" min="0" step="1" value="'+esc(value(r,q.field)??'')+'">'+btn('＋','op-review-plus','soft')+'</div></label>'+btn('未確認にする','op-review-unknown','soft')+'<p class="smallnote">'+esc(note(r,q.field))+'</p>';
 return showDialog('連続確認',body,btn('保存して次へ','op-review-save','primary')+btn('スキップ','op-review-skip','soft'))
}
function renderGoals(){
 const groups=state.groups||[];
 return '<section class="panel"><h2>目的別の準備状況</h2><p class="smallnote">計画を複数の目的に関連付けられます。依存する目的の計画も含め、重複は1件として集計します。</p>'+(!readonly?btn('＋ 目的を追加','op-goal-new','primary'):'')+'</section>'+(!groups.length?'<div class="panel"><p>目的グループがありません。入院準備、授乳、外出などの目的を登録してください。</p></div>':groups.map(g=>{const x=goalStatus(state,g.id),complete=x.total>0&&x.done===x.total;return '<article class="panel op-goal"><h3>'+esc(g.name)+'</h3><p class="smallnote">'+esc(g.note)+'</p><strong>'+x.done+' / '+x.total+' 計画充足 '+(complete?'・準備完了':x.total?'':'・対象なし')+'</strong><progress class="op-progress" value="'+x.done+'" max="'+Math.max(x.total,1)+'"></progress><p>不足 '+x.short+'件 ・ 要確認 '+x.unknown+'件</p><p class="smallnote">依存：'+esc(g.requires.map(id=>groups.find(z=>z.id===id)?.name).filter(Boolean).join('、')||'なし')+'</p><div class="flex">'+btn('対象の計画','op-goal-view','soft','data-goal="'+esc(g.id)+'"')+(!readonly?btn('編集','op-goal-edit','soft','data-goal="'+esc(g.id)+'"')+btn('削除','op-goal-delete','danger','data-goal="'+esc(g.id)+'"'):'')+'</div></article>'}).join(''))
}
function goalDialog(id){
 goalEditId=id||uid();let g=(state.groups||[]).find(x=>x.id===id)||{name:'',planIds:[],requires:[],note:''};
 const sorted=rows().slice().sort((a,b)=>a.i.category.localeCompare(b.i.category,'ja')||a.i.name.localeCompare(b.i.name,'ja'));
 const checks=sorted.map(r=>'<label><input type="checkbox" data-op-plan="'+esc(r.p.id)+'" '+(g.planIds.includes(r.p.id)?'checked':'')+'><span>'+esc(r.i.category+' / '+r.i.name)+(r.p.use?'（'+esc(r.p.use)+'）':'')+'</span></label>').join('');
 const requires=(state.groups||[]).filter(x=>x.id!==goalEditId).map(x=>'<label><input type="checkbox" data-op-requires="'+esc(x.id)+'" '+(g.requires.includes(x.id)?'checked':'')+'>'+esc(x.name)+'</label>').join('');
 showDialog(id?'目的を編集':'目的を追加','<label class="field">目的名<input id="op-goal-name" maxlength="100" value="'+esc(g.name)+'" placeholder="例：入院準備"></label><label class="field">補足<textarea id="op-goal-note" maxlength="500">'+esc(g.note)+'</textarea></label><h3>必要な計画</h3><div class="flex">'+btn('全選択','op-goal-all','soft')+btn('解除','op-goal-none','soft')+'</div><div class="op-checks">'+(checks||'計画がありません')+'</div><h3>先に準備する目的</h3><p class="smallnote">選択した目的の計画も準備状況に含めます。</p><div class="op-checks">'+(requires||'他の目的がありません')+'</div>',btn('保存','op-goal-save','primary'))
}
function renderAlerts(){
 let list=state.archived?[]:reminders(state);
 return '<section class="panel"><h2>準備のお知らせ</h2><p class="smallnote">'+(state.archived?'保管中の台帳は通知対象外です。':'現在の時期・数量から算出したアプリ内のお知らせです。端末へのプッシュ通知はありません。')+'</p><div class="op-filter">'+[['','すべて'],...Object.entries(alertLabels)].map(([k,l])=>btn(l+' '+list.filter(x=>!k||x.level===k).length,'op-alert-filter',alertMode===k?'active':'soft','data-level="'+k+'"')).join('')+'</div></section>'+((list=list.filter(x=>!alertMode||x.level===alertMode)).length?list.map(x=>'<article class="panel op-alert"><strong>'+esc(x.name)+'</strong><p>'+esc(alertLabels[x.level])+' ・ '+(x.delta===null?'数量未確認':'不足 '+x.delta)+'</p><p class="smallnote">購入：'+esc(x.buy||'未設定')+' / 使用：'+esc(x.use||'未設定')+'</p>'+btn('計画を確認','detail','soft','data-id="'+esc(x.planId)+'"')+'</article>').join(''):'<div class="panel">該当するお知らせはありません。</div>')
}
function operationsPanel(){
 if(readonly)return '';
 return '<section class="panel"><h3>台帳管理</h3><p class="smallnote">コピーは別台帳として作成します。テンプレートでは所持数と現在時期・基準日を初期化し、必要数・計画・目的は引き継ぎます。保管中でもデータは削除されません。</p><div class="flex">'+btn('複製・テンプレート','op-copy','soft')+btn(state.archived?'保管を解除':'台帳を保管','op-archive','soft')+btn('数量変更履歴','op-history','soft')+btn('日次バックアップ','op-backups','soft')+btn('消耗品の在庫予測','op-forecast','soft')+'</div></section>'
}
function movementDialog(id){
 const i=state.items.find(x=>x.id===id);if(!i)return;movementItem=id;
 showDialog(i.name+' の数量変更','<p>現在の所持数：<strong>'+esc(i.have??'未確認')+'</strong></p><label class="field">理由<select id="op-reason">'+Object.entries(movementLabels).map(([k,l])=>opt(k,l,'purchase')).join('')+'</select></label><label class="field">変更方法<select id="op-method">'+opt('add','増やす',i.have===null?'set':'add')+opt('sub','減らす','')+opt('set','実数を入力',i.have===null?'set':'add')+'</select></label><label class="field">数量<input id="op-amount" type="number" min="0" step="1" inputmode="numeric" placeholder="例：10"></label><label class="field">今回の購入金額（円・任意）<input id="op-purchase-amount" type="number" min="0" max="1000000000" step="1" inputmode="numeric" placeholder="購入した合計金額"><small>理由が購入・数量増加の場合のみ記録します。</small></label><label class="field">補足（任意）<textarea id="op-movement-note" maxlength="500" placeholder="購入先など"></textarea></label><p class="smallnote">未確認の所持数は実数を入力してください。空欄で実数を登録すると未確認になります。</p>',btn('記録して保存','op-movement-save','primary'))
}
function showMovementHistory(x,item,offset){
 const html=x.movements.map(m=>{let d=m.beforeQty===null||m.afterQty===null?'':m.afterQty-m.beforeQty;return '<div class="panel"><div class="op-move-row"><strong>'+esc(m.name)+'</strong><span>'+esc(movementLabels[m.reason]||'調整')+(m.reason==='purchase'?' / '+yen(m.amount):'')+'</span></div><p>'+esc(m.beforeQty??'未確認')+' → <strong>'+esc(m.afterQty??'未確認')+'</strong> '+(d===''?'':'（'+(d>0?'+':'')+d+'）')+'</p><p class="smallnote">'+esc(new Date(m.createdAt).toLocaleString('ja-JP'))+' ・ '+esc(m.actor||'移行前・不明')+'<br>'+esc(m.note)+'</p></div>'}).join('');
 const attr='data-item="'+esc(item)+'" data-offset="';
 showDialog('数量変更履歴','<p class="smallnote">新版への更新以降の共有保存済み変更です。同じ保存内の操作は最初と最後の数量で集計されます。</p>'+(html||'<p>履歴がありません。</p>'),(offset?btn('前の100件','op-history','soft',attr+Math.max(0,offset-100)+'"'):'')+(x.nextOffset!==null?btn('次の100件','op-history','soft',attr+x.nextOffset+'"'):''))
}
function showBackups(x){
 showDialog('日次バックアップ','<p>日本時間 毎日03:00に保存、直近30日分を保持します。日付ごとの最初の保存版です。</p><p class="smallnote">保存先：D1内'+(x.externalConfigured?' ＋ R2（設定済み）':'（独立した外部保存先は未設定）')+'。JSONを端末などに保存することもできます。</p>'+x.backups.map(b=>'<div class="panel"><strong>'+esc(b.day)+'</strong><p class="smallnote">版 '+b.revision+' ・ '+esc(new Date(b.createdAt).toLocaleString('ja-JP'))+'</p><div class="flex">'+btn('JSON保存','op-backup-download','soft','data-day="'+esc(b.day)+'"')+btn('この日に復元','op-backup-restore','danger','data-day="'+esc(b.day)+'"')+'</div></div>').join('')+(!x.backups.length?'<p>まだバックアップがありません。</p>':''),cf.isAdmin()?btn('本日分を保存','op-backup-now','primary'):'')
}
function operationUI(a,b){
 if(a==='op-alert-filter'){alertMode=b.dataset.level||'';render();return}
 if(a==='op-goal-view'){
  let g=(state.groups||[]).find(x=>x.id===b.dataset.goal);if(!g)return;let ids=new Set(goalStatus(state,g.id).planIds);
  return showDialog(g.name+' の計画',rows().filter(r=>ids.has(r.p.id)).map(r=>'<div class="panel"><strong>'+esc(r.i.name)+'</strong><p>'+esc(result(r).q)+' / '+esc(r.p.use||'時期未設定')+'</p>'+btn('詳細','detail','soft','data-id="'+esc(r.p.id)+'"')+'</div>').join('')||'対象なし')
 }
 if(readonly)return;
 if(['op-history','op-backups','op-backup-now','op-backup-download','op-backup-restore','op-copy-save','op-forecast','op-purchases'].includes(a))return cf.operation(a,b);
 if(a==='op-review-start')return reviewStart(b.dataset.field);
 if(a.startsWith('op-review-')&&reviewQueue){let q=reviewQueue,r=getRow(q.ids[q.index]),v=$('#op-review-value');
  if(a==='op-review-minus'||a==='op-review-plus'){if(v)v.value=Math.max(0,Number(v.value||0)+(a==='op-review-plus'?1:-1));return}
  if(a==='op-review-unknown'){if(v)v.value='';return}
  if(a==='op-review-skip'){q.index++;q.skipped++;return reviewPage()}
  if(a==='op-review-save'&&r){
   if(q.field==='period'){let buy=$('#op-review-buy').value,use=$('#op-review-use').value;if(state.plans.some(p=>p.id!==r.p.id&&p.itemId===r.i.id&&p.buy===buy&&p.use===use))return toast('同じ購入・使用時期の計画があります');setField(r,'buy',buy);setField(r,'use',use)}
   else{if(!validateVal(q.field,v.value))return;if(q.field==='have'&&qty(v.value)!==r.i.have)r.i.movement={id:uid(),reason:'inventory',note:'連続確認'};setField(r,q.field,v.value);let target=q.field==='have'?r.i:r.p;if(target.notes?.[q.field]?.includes('仮値')&&!target.notes[q.field].includes('手動更新済み'))target.notes[q.field]+='（数量を手動更新済み）'}
   q.saved++;q.index++;update();return reviewPage()
  }
 }
 if(a==='op-goal-new'||a==='op-goal-edit')return goalDialog(a==='op-goal-edit'?b.dataset.goal:null);
 if(a==='op-goal-all'||a==='op-goal-none'){for(const x of dialog.querySelectorAll('input[data-op-plan]'))x.checked=a==='op-goal-all';return}
 if(a==='op-goal-save'){let name=$('#op-goal-name').value.trim();if(!name)return toast('目的名を入力してください');let g={id:goalEditId,name,note:$('#op-goal-note').value,planIds:Array.from(dialog.querySelectorAll('input[data-op-plan]:checked')).map(x=>x.dataset.opPlan),requires:Array.from(dialog.querySelectorAll('input[data-op-requires]:checked')).map(x=>x.dataset.opRequires)};let groups=[...(state.groups||[]).filter(x=>x.id!==g.id),g];try{state.groups=normalizeGroups({...state,groups},state.plans)}catch(e){return toast(e.message)}update();closeDialog();return}
 if(a==='op-goal-delete'){if(!confirm('目的グループを削除しますか？ 物品・計画は残ります。'))return;state.groups=(state.groups||[]).filter(x=>x.id!==b.dataset.goal);update();return}
 if(a==='op-movement'){if(cf.isBusy()||cf.isDirty())return toast('共有保存が完了してから数量変更を記録してください');return movementDialog(b.dataset.item)}
 if(a==='op-movement-save'){
  let i=state.items.find(x=>x.id===movementItem),method=$('#op-method').value,raw=$('#op-amount').value,reason=$('#op-reason').value;
  if(!i||!validNumber(raw)||!MOVEMENT_REASONS.includes(reason)||!['add','sub','set'].includes(method))return toast('数量を確認してください');
  if(method!=='set'&&(raw===''||i.have===null))return toast('所持数が不明の場合は実数を入力してください');
  let n=method==='set'?qty(raw):i.have+(method==='add'?1:-1)*Number(raw);if(n!==null&&(!Number.isSafeInteger(n)||n<0))return toast('所持数が0未満または範囲外になります');
  if(n===i.have)return toast('数量に変更がありません');
  let amount=$('#op-purchase-amount').value;if(amount!==''&&(reason!=='purchase'||i.have===null||n===null||n<=i.have||money(Number(amount))===null))return toast('購入金額は購入による所持数増加時のみ入力できます');i.movement={id:uid(),reason,note:$('#op-movement-note').value.slice(0,500),...(amount!==''?{amount:Number(amount)}:{})};i.have=n;if(i.notes?.have?.includes('仮値')&&!i.notes.have.includes('手動更新済み'))i.notes.have+='（数量を手動更新済み）';update();closeDialog();toast('数量変更を共有保存します');cf.dispatch('cf-save');return
 }
 if(a==='op-copy')return showDialog('台帳を複製','<label class="field">新しい台帳名<input id="op-copy-title" maxlength="100" value="'+esc(state.title+' コピー')+'"></label><label class="rowselect"><input id="op-copy-template" type="checkbox">テンプレートとして作成（所持数・基準日を初期化）</label><p class="smallnote">元の台帳や数量履歴は変更しません。</p>',btn('作成','op-copy-save','primary'));
 if(a==='op-archive'){if(!confirm(state.archived?'この台帳を通常利用に戻しますか？':'この台帳を保管しますか？ お知らせの対象外になります。'))return;state.archived=!state.archived;update();toast('台帳の状態を保存します')}
}

function showForecast(x){showDialog('消耗品の在庫予測','<p class="smallnote">直近30日間の使用履歴から推定します。7日以上の観測期間と3件以上の使用記録が必要です。記録されていない消費は推定できません。</p>'+x.forecast.map(r=>'<div class="panel"><strong>'+esc(r.name)+'</strong><p>現在庫 '+esc(r.have??'未確認')+' / '+(r.daily===null?'予測に必要な記録が不足':r.daily.toFixed(1)+'個/日 ・ 残り約'+r.remainingDays+'日')+'</p><p class="smallnote">観測 '+r.observedDays+'日・使用 '+r.events+'件'+(r.stockoutDate?' / 在庫切れ目安 '+esc(r.stockoutDate):'')+'</p></div>').join('')+(x.forecast.length?'':'<p>消耗品が登録されていません。</p>'))}
function showPurchases(x){showDialog('購入実績','<div class="panel"><h3>記録済み購入金額</h3><div class="cost-total">'+yen(x.total)+'</div><p>購入履歴 '+x.events+'件 / 金額未記録 '+x.unknown+'件</p><p class="smallnote">この台帳の数量増加に対して記録した実際の購入金額です。未記録分は含まれません。</p></div>',btn('数量変更履歴','op-history','soft'))}
