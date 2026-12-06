
const yen=n=>n==null?'未確認':Number(n).toLocaleString('ja-JP')+'円';
function navigation(){
 const primary=[['list','一覧'],['timeline','時期'],['goals','目的'],['alerts','お知らせ']];
 const rest=[...(state.budgetEnabled?[['cost','費用']]:[]),['export','出力・連携'],...(!readonly?[['settings','設定']]:[])];
 const link=([k,l])=>btn(l,'tab',ui.tab===k?'active':'','data-tab="'+k+'"');
 return '<div class="nav-primary">'+primary.map(link).join('')+btn('その他','nav-more',ui.more||rest.some(([k])=>k===ui.tab)?'active':'','aria-expanded="'+!!ui.more+'"')+'</div><div class="nav-secondary '+(ui.more?'open':'')+'">'+rest.map(link).join('')+'</div>'
}
function costSettings(){
 return '<section class="panel"><h3>費用管理（任意）</h3><p class="smallnote">物品の想定単価・今後の不足分の予算を管理します。必要数・所持数の判定には影響しません。</p><div class="flex">'+btn(state.budgetEnabled?'費用表示をOFF':'費用表示をON','cost-toggle','soft')+(state.budgetEnabled?btn('全体予算を設定','cost-budget','soft'):'')+'</div></section>'
}
function priceField(i){
 return '<label class="field">想定単価（円）<input id="detail-price" type="number" min="0" max="1000000000" step="1" inputmode="numeric" value="'+esc(i.unitPrice??'')+'" '+(readonly?'disabled':'')+' placeholder="未確認"></label>'
}
function renderCosts(){
 const groups=state.groups||[],g=groups.find(g=>g.id===ui.costView),f=costForecast(state,g?goalStatus(state,g.id).planIds:null),by=new Map();
 const key=x=>ui.costView==='category'?(x.category||'未分類'):(x.buy||'時期未設定');
 for(const x of f.rows){let k=key(x),v=by.get(k)||{total:0,unknown:0};if(x.amount===null)v.unknown++;else v.total+=x.amount;by.set(k,v)}
 return '<section class="panel"><h2>購入費用の見込み</h2><p class="smallnote">現在庫と今後の必要数から算出。再利用品は最大必要数、消耗品は必要数を累積し、購入時期順に不足を配分。過去の使用時期は除外します。実際の支出ではありません。</p><div class="cost-total">'+yen(f.total)+'</div><p>金額未確認 '+f.unknown+'計画（合計に含まない）</p>'+(state.budget!=null?'<p>全体予算 '+yen(state.budget)+(ui.costView==='all'&&f.total!==null?' ・ 既知額との差 '+yen(state.budget-f.total):'')+'</p>':'')+(!readonly?btn('全体予算を設定','cost-budget','soft')+btn('単価をまとめて設定','cost-prices','soft')+btn('購入実績','op-purchases','soft'):'')+'</section><section class="panel"><h3>集計単位</h3><div class="flex">'+[['all','購入時期別'],['category','カテゴリー別'],...groups.map(g=>[g.id,g.name])].map(([v,l])=>btn(l,'cost-view',ui.costView===v?'primary':'soft','data-view="'+esc(v)+'"')).join('')+'</div>'+[...by].map(([k,v])=>'<div class="cost-line"><strong>'+esc(k)+'</strong><span>'+yen(v.total)+(v.unknown?' ＋未確認 '+v.unknown+'件':'')+'</span></div>').join('')+'</section><section class="panel"><h3>不足分の内訳</h3>'+f.rows.map(x=>'<div class="cost-line"><div><strong>'+esc(x.name)+'</strong><p class="smallnote">'+esc(x.buy||'時期未設定')+' ・ '+esc(x.quantity??'数量未確認')+' × '+yen(x.unitPrice)+'</p></div><span>'+yen(x.amount)+'</span>'+(!readonly?btn('詳細','detail','soft','data-id="'+esc(x.planId)+'"'):'')+'</div>').join('')+(!f.rows.length?'<p>見込み不足はありません。</p>':'')+'</section>'
}
function costAction(a,b){
 if(a==='nav-more'){ui.more=!ui.more;render();return}
 if(a==='cost-view'){ui.costView=b.dataset.view;render();return}
 if(readonly)return;
 if(a==='mobile-review')return showDialog('連続確認・登録',quickPanel(filtered())+btn('一括登録','bulk','soft'));
 if(a==='cost-toggle'){state.budgetEnabled=!state.budgetEnabled;update();return}
 if(a==='cost-budget')return showDialog('全体予算','<label class="field">予算（円・空欄は未設定）<input id="cost-budget-value" type="number" min="0" max="1000000000" step="1" value="'+esc(state.budget??'')+'"></label>',btn('保存','cost-budget-save','primary'));
 if(a==='cost-budget-save'){let v=$('#cost-budget-value').value;if(v!==''&&money(Number(v))===null)return toast('0〜10億円の整数を入力してください');state.budget=v===''?null:Number(v);update();closeDialog();return}
 if(a==='cost-prices')return showDialog('想定単価をまとめて設定','<p class="smallnote">空欄は未確認です。</p>'+state.items.map(i=>'<label class="field">'+esc(i.category+' / '+i.name)+'<input data-price-item="'+esc(i.id)+'" type="number" min="0" max="1000000000" step="1" inputmode="numeric" value="'+esc(i.unitPrice??'')+'"></label>').join(''),btn('保存','cost-prices-save','primary'));
 if(a==='cost-prices-save'){const values=[...dialog.querySelectorAll('[data-price-item]')].map(x=>[x.dataset.priceItem,x.value]);if(values.some(([,v])=>v!==''&&money(Number(v))===null))return toast('単価を確認してください');const m=new Map(values);for(const i of state.items)if(m.has(i.id))i.unitPrice=m.get(i.id)===''?null:Number(m.get(i.id));update();closeDialog();return}
}
