import fs from 'node:fs';
import {nativeModule} from './native-client.mjs';
function transform(s,nativeModule){
 function replace(a,b){if(!s.includes(a))throw Error('Missing source marker: '+a.slice(0,100));s=s.replace(a,b)}
 const start=s.indexOf('function cfModule(){'),end=s.indexOf('const cf=cfModule();',start);if(start<0||end<0)throw Error('Missing old module');
 s=s.slice(0,start)+nativeModule.toString()+'\nconst cf=nativeModule();'+s.slice(end+'const cf=cfModule();'.length);
 replace("const KEY='item-planner-v3.1'","const KEY='item-planner-native-v1'");
 replace("state=snap?.state||JSON.parse(localStorage.getItem(KEY))||sample()","state=snap?.state||sample()");
 replace("function persist(){if(readonly)return;state.updated=new Date().toISOString();try{localStorage.setItem(KEY,JSON.stringify(state));storageOK=true}catch(e){storageOK=false;toast('端末に保存できません。JSONを出力してください。')}}","function persist(){if(readonly)return;state.updated=new Date().toISOString();cf.saveDraft()}");
 replace("function render(){const all=rows()","function render(){if(cf.gate())return;const all=rows()");
 replace("if(a.startsWith('cf-'))return cf.dispatch(a);","if(a==='cf-remove')return cf.remove(b.dataset.member);if(a.startsWith('cf-'))return cf.dispatch(a);");
 replace("if(!readonly){try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){storageOK=false}}render();","render();");
 replace("localStorage.getItem(DK)","sessionStorage.getItem(DK)");
 replace("localStorage.setItem(DK,JSON.stringify(cfg))","sessionStorage.setItem(DK,JSON.stringify(cfg))");
 replace("localStorage.setItem(BK,JSON.stringify(state))","sessionStorage.setItem(BK,JSON.stringify(state))");
 replace("localStorage.getItem(BK)","sessionStorage.getItem(BK)");
 replace("ブラウザー内に自動保存します。出力・連携タブでCloudflareを正本に設定し、Google Driveに参照用データを出力できます。","ログイン中の共有台帳はD1へ自動保存します。未同期データはセッション内に保持し、JSON出力でバックアップできます。");
 replace('<div class="panel"><h3>保存・共有</h3>','${cf.panel()}<div class="panel"><h3>保存・共有</h3>');
 return s;
}
const s=transform(fs.readFileSync('index.html','utf8'),nativeModule);
new Function(s.split('<script>')[1].split('</script>')[0]);
fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/index.html',s);console.log('Generated dist/index.html');
