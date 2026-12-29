(function(root){
'use strict';
const P=root.MarketingPublic,L=root.MarketingLocalStore,M=root.MarketingMatrix,$=id=>document.getElementById(id),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const preview=!!$('testDate'),today=()=>preview?$('testDate').value:P.today();
let pending=null,section='mobile',name='影音多',catalog=null,shown=[],selected=new Set(),draft=null,saving=false;
function button(k,v,active){return '<button data-key="'+E(k)+'" aria-pressed="'+(active===k)+'">'+E(v)+'</button>';}
function choose(c,label){return '<label><input type="checkbox" data-id="'+E(c.id)+'" '+(selected.has(c.id)?'checked':'')+'>'+E(label)+'</label>';}
function update(){
 $('count').textContent=shown.length?'共 '+shown.length+' 項　'+(selected.size?'已選 '+selected.size+' 項':'勾選要比較的項目，或直接匯出整表')+'　｜　— 表示資料未列':'';
 $('selectedDm').disabled=!shown.length;$('selectedDm').textContent=(selected.size?'匯出所選':'匯出整表')+(preview?'預覽 DM':'客戶 DM');
 $('resetPick').hidden=!selected.size;
}
function render(){
 catalog=draft||L.current(today());
 $('monthTitle').textContent=catalog?catalog.month.replace('-','年')+'月行銷優惠':L.state()==='loading'?'正在讀取本機行銷優惠…':'本月尚無核對後優惠';
 $('period').textContent=catalog?(draft?'待核對草稿　':'')+catalog.start+' ～ '+catalog.end:L.state()==='error'?'本機資料庫無法讀取：'+L.error()+'。請保留交流檔後重試。':L.state()==='loading'?'請稍候…':'請載入已核對的交流檔。';
 const groups=catalog?M.groups(catalog,draft?draft.start:today()):new Map();
 $('tabs').innerHTML=Object.entries({mobile:'門號與影音',broadband:'好速',insurance:'新復原者',tradein:'舊換新'}).map(([k,v])=>button(k,v,section)).join('');
 const bundles=[
  ['全光速','全光速成雙','全光速加掛'],
  ['影音雙享組＋自由選 Mac','加掛影音雙享組','加掛自由選・Mac','Mac 選購價'],
  ['自由選・高速＋家電','加掛自由選・高速','高速家電選購價'],
  ['自由選・300M＋家電','加掛自由選・300M','300M 家電選購價']
 ];
 const menus=new Map();
 for(const [k,list] of groups){
  if(list[0].section!==section)continue;
  const bundle=bundles.find(b=>b.slice(1).includes(k));
  const keys=bundle?bundle.slice(1).filter(v=>groups.has(v)):[k];
  menus.set(keys[0],{label:keys.length>1?bundle[0]:keys[0],keys});
 }
 if(!menus.has(name))name=menus.keys().next().value||'';
 $('projects').innerHTML=menus.size>1?[...menus].map(([n,b])=>button(n,b.label,name)).join(''):'';
 const menu=menus.get(name);
 $('projectName').textContent=menu?.label||'';
 $('staffGuide').hidden=name!=='網路守護家';
 const term=$('search').value.trim().toLowerCase();
 const parts=[];
 shown=[];
 for(const key of menu?.keys||[]){
  const all=groups.get(key);
  const match=c=>[key,key==='加掛影音雙享組'?'HBO Max Prime Video':'',c.title,c.headline,...c.lines].join(' ').toLowerCase().includes(term);
  const matches=all.filter(match);
  if(!matches.length)continue;
  const items=term&&!M.matrix(key,all).vertical?all:matches;
  shown.push(...items);
  parts.push({key,items,match});
 }
 update();
 $('cards').classList.toggle('bundle',!!menu&&menu.keys.length>1);
 $('cards').replaceChildren();
 if(!parts.length){$('cards').innerHTML='<div class="empty">目前沒有符合條件的資料。</div>';return;}
 for(const {key,items,match} of parts){
  const pane=document.createElement('section');
  pane.className='groupPanel';
  if(menu.keys.length>1){
   const h=document.createElement('h3');h.textContent=key;pane.append(h);
  }
  if(key==='加掛影音雙享組'){
   pane.innerHTML+='<div class="stream"><img src="'+root.MarketingTableDM.icon+'" alt="">HBO Max ＋ Prime Video</div>';
  }
  const box=document.createElement('div');box.className='compareBox';box.tabIndex=0;
  pane.append(box);$('cards').append(pane);
  table(key,items,box,pane,term,match);
 }
 $('cards').scrollTop=0;$('cards').scrollLeft=0;
}
function table(name,shown,box,pane,term,match){
 const m=M.matrix(name,shown),cols=m.head.length;
 const width=m.vertical?850:145+158*(cols-1);
 box.innerHTML='<table class="'+(m.vertical?'models':'plans')+'" aria-label="'+E(name)+'"><colgroup><col style="width:'+(m.vertical?'29%':'140px')+'">'+(m.vertical?'<col style="width:26%"><col>':'<col span="'+(cols-1)+'">')+'</colgroup><thead><tr>'+m.head.map((v,i)=>'<th scope="col">'+(!m.vertical&&i?choose(shown[i-1],v):E(v))+'</th>').join('')+'</tr></thead><tbody>'+m.rows.map((r,i)=>'<tr class="'+(!m.vertical&&/月租|每月合計/.test(r[0])?'em':'')+'"><th scope="row">'+(m.vertical?choose(shown[i],r[0]):E(r[0]))+'</th>'+r.slice(1).map(t=>'<td>'+E(t)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 box.querySelector('table').style.minWidth=width+'px';
 if(term&&!m.vertical){
  const matches=shown.filter(match),headers=box.querySelectorAll('thead th');
  shown.forEach((c,i)=>{if(match(c))headers[i+1].classList.add('matchPlan');});
  box.scrollLeft=Math.max(0,headers[shown.indexOf(matches[0])+1].offsetLeft-150);
  $('count').textContent='符合 '+matches.length+' 欄，保留全表供比較。'+$('count').textContent;
 }
 if(m.common.length){const shared=document.createElement('div');shared.className='commonNotes';pane.append(shared);shared.innerHTML='<strong>共同優惠與申辦說明</strong>'+m.common.map(s=>'<p>'+E(s)+'</p>').join('');}
}
$('guideFile').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 if(!/^image\/(png|jpeg|webp)$/.test(f.type)||f.size>10000000)return alert('請選擇 10 MB 以內的 JPG、PNG 或 WebP 圖片。');
 const img=$('guideImage');
 if(img.src.startsWith('blob:'))URL.revokeObjectURL(img.src);
 img.src=URL.createObjectURL(f);img.hidden=false;
};
function fresh(){selected.clear();$('search').value='';render();}
$('tabs').onclick=e=>{const k=e.target.dataset.key;if(k){section=k;name=k==='mobile'?'影音多':k==='broadband'?'一般好速成雙':'';fresh();}};
$('projects').onclick=e=>{if(e.target.dataset.key){name=e.target.dataset.key;fresh();}};
$('search').oninput=()=>{selected.clear();render();};
$('cards').onchange=e=>{const id=e.target.dataset.id;if(id){if(e.target.checked)selected.add(id);else selected.delete(id);update();}};
$('resetPick').onclick=()=>{selected.clear();render();};
$('selectedDm').onclick=async()=>{try{
 if(!catalog||!draft&&!P.active(catalog,today()))throw Error('優惠已失效，請重新查詢。');
 const list=shown.filter(x=>!selected.size||selected.has(x.id));
 if(!list.length)return;
 if(list.some(c=>/KPI|專案屬性|拉選|內部|機密|請通路|待核對|待確認|漲價|業績|獎金/i.test([c.title,c.headline,...c.lines].join(' '))))throw Error('選取內容含內部或待核對文字，請先修正。');
 await root.MarketingTableDM(name,list,catalog.start+' ～ '+catalog.end,preview);
 }catch(e){alert(e.message);}};
$('import').onchange=async()=>{pending=null;$('pending').hidden=true;$('confirm').checked=false;$('accept').disabled=true;const f=$('import').files[0];if(!f)return;try{if(f.size>2*1024*1024)throw Error('交流檔過大');pending=P.validate(JSON.parse(await f.text()));$('pendingText').textContent=pending.month+'｜'+pending.offers.length+'筆手機優惠／'+pending.cards.length+'筆對客專案｜'+pending.start+'～'+pending.end;$('pending').hidden=false;}catch(e){$('importResult').textContent='未載入：'+e.message;}finally{$('import').value='';}};
$('confirm').onchange=()=>{$('accept').disabled=saving||!pending||!$('confirm').checked;};
$('accept').onclick=async()=>{if(saving||!pending||!$('confirm').checked)return;const next=pending;saving=true;$('accept').disabled=true;$('import').disabled=true;$('confirm').disabled=true;try{$('importResult').textContent='正在匯入本機資料庫…';const existing=await L.refresh();if(!existing)throw Error(L.error()||'本機核對資料讀取失敗');if(existing.some(x=>x.month===next.month)&&!confirm('是否取代本機同月份資料？')){$('importResult').textContent='已取消，本機資料保持不變。';return;}const c=await L.save(next);$('importResult').textContent='已寫入並讀回 '+c.month+' 本機核對資料。';pending=null;draft=null;$("pending").hidden=true;fresh();}catch(e){$('importResult').textContent='未完成載入：'+L.message(e)+'。請保留原交流檔。';}finally{saving=false;$('import').disabled=false;$('confirm').disabled=false;$('accept').disabled=!pending||!$('confirm').checked;}};
root.addEventListener('marketing:updated',()=>{draft=null;fresh();});
if(preview){
 $('testDate').onchange=()=>{draft=null;fresh();};
 root.addEventListener('marketing:preview',e=>{draft=e.detail;if(draft)$('testDate').value=draft.start;fresh();});
}
render();
})(window);
