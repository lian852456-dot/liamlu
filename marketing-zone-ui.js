(function(root){
'use strict';
const P=root.MarketingPublic,L=root.MarketingLocalStore,M=root.MarketingMatrix,C=root.MarketingCloudStore,$=id=>document.getElementById(id),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const preview=!!$('testDate'),today=()=>preview?$('testDate').value:P.today();
const CATEGORIES={myvideo:['MyVideo TV','官方產品、銷售重點及全頻道 DM'],mobile:['門號','門號優惠與資費方案'],media:['影音','影音多與影音方案'],broadband:['好速','寬頻、加掛與家電優惠'],insurance:['新復原者','適用機款與申辦回饋'],tradein:['舊換新','適用機款與加碼折抵']};
let cloudRecord=null,pending=null,section=/^#(?:myvideo-tv-202701|mv-)/.test(root.location.hash)?'myvideo':'',name='',catalog=null,shown=[],selected=new Set(),draft=null,saving=false,chosenMonth='',monthExplicit=false;
const monthOf=d=>d.slice(0,7);
function nextMonth(d){const [y,m]=monthOf(d).split('-').map(Number);return m===12?(y+1)+'-01':y+'-'+String(m+1).padStart(2,'0');}
function pretty(m){return m.replace('-','年')+'月';}
function category(k,items){return items[0].section==='mobile'?(/影音/.test(k)?'media':'mobile'):items[0].section;}
function dateFor(c,d){return d<c.start?c.start:d>c.end?c.end:d;}
function dateStatus(c,d){return d<c.start?'尚未生效':d>c.end?'已到期':'有效期間內';}
function localCatalog(){
 if(draft)return draft;
 const local=L.readAll(),rows=[...new Map([...local,...(C?.readAll()||[])].map(c=>[c.month,c])).values()],now=today(),months=[...new Set([monthOf(now),nextMonth(now),...rows.map(c=>c.month)])].sort().reverse();
 if(!monthExplicit){const active=rows.find(c=>P.active(c,now));const upcoming=rows.filter(c=>c.start>now).sort((a,b)=>a.start.localeCompare(b.start))[0];chosenMonth=(active||upcoming)?.month||monthOf(now);}
 if($('catalogMonth')){$('catalogMonth').innerHTML=months.map(m=>'<option value="'+E(m)+'">'+E(pretty(m))+'</option>').join('');$('catalogMonth').value=chosenMonth;}
 if(C?.status(chosenMonth)==='idle')C.refresh(chosenMonth);
 cloudRecord=C?.get(chosenMonth)?.record||null;
 return cloudRecord?.catalog||local.find(c=>c.month===chosenMonth)||null;
}
function isPreview(){return preview||!!catalog&&!P.active(catalog,today())||!!draft;}
function categoryCards(groups){
 return Object.entries(CATEGORIES).map(([key,[label,description]])=>{
 const n=[...groups].filter(([k,v])=>category(k,v)===key).reduce((s,[k,v])=>s+v.length,0);
 const status=key==='myvideo'?'官方公開資訊｜可查閱及下載':catalog?(n? n+' 項資料・'+dateStatus(catalog,today()):'所選版本未列此分類'):L.state()==='loading'?'讀取中…':L.state()==='error'?'讀取失敗':'本機尚未載入此月份';
 return '<button class="hub-tile" type="button" data-key="'+E(key)+'" aria-pressed="'+(section===key)+'"><span class="tile-title">'+E(label)+'</span><span class="tile-desc">'+E(description)+'</span><span class="tile-status">'+E(status)+'</span><span class="tile-open">查看內容 <span aria-hidden="true">›</span></span></button>';
 }).join('');
}
function button(k,v,active){return '<button data-key="'+E(k)+'" aria-pressed="'+(active===k)+'">'+E(v)+'</button>';}
function choose(c,label){return '<label><input type="checkbox" data-id="'+E(c.id)+'" '+(selected.has(c.id)?'checked':'')+'>'+E(label)+'</label>';}
function update(){
 $('count').textContent=shown.length?'共 '+shown.length+' 項　'+(selected.size?'已選 '+selected.size+' 項':'勾選要比較的項目，或直接匯出整表')+'　｜　— 表示資料未列':'';
 $('selectedDm').disabled=!shown.length;$('selectedDm').textContent=(selected.size?'匯出所選':'匯出整表')+(isPreview()?'預覽 DM':'客戶 DM');
 $('resetPick').hidden=!selected.size;
}
function render(){
 catalog=localCatalog();
 $('monthTitle').textContent=catalog?pretty(catalog.month)+'行銷優惠｜'+dateStatus(catalog,today()):pretty(chosenMonth||monthOf(today()))+'行銷優惠';
 $('period').textContent=catalog?(draft?'待核對草稿｜':cloudRecord?'共用正式版 V'+cloudRecord.sourceVersion+'｜來源 '+cloudRecord.sourceDate+'｜':'本機核對版（非共用版本）｜')+catalog.start+' ～ '+catalog.end:L.state()==='error'?'本機資料庫無法讀取。請保留交流檔後重試。':L.state()==='loading'?'正在讀取本機核對資料…':'尚未載入此月份的核對資料，目前其他裝置不會自動同步。';
 if(C){
 const state=C.status(chosenMonth);
 if(state==='login')$('period').textContent+='｜請先登入同仁大廳以讀取共用版。';
 if(state==='loading')$('period').textContent+='｜共用版讀取中…';
 if(state==='error')$('period').textContent+='｜共用版無法讀取，請勿將本機版視為最新。';
 if(state==='ready'&&!cloudRecord)$('period').textContent+='｜此月份尚無正式共用版。';
 updateCloudPublish();
 }
 const groups=catalog?M.groups(catalog,dateFor(catalog,today())):new Map();
 $('tabs').innerHTML=categoryCards(groups);
 const active=!!section;
 $('detailHeader').hidden=!active;
 $('detailTitle').textContent=active?CATEGORIES[section][0]:'';
 $('myvideo-tv-202701').hidden=section!=='myvideo';
 $('catalog').hidden=!active||section==='myvideo';
 if(!active||section==='myvideo'){shown=[];update();return;}
 const bundles=[
  ['全光速','全光速成雙','全光速加掛'],
  ['影音雙享組＋自由選 Mac','加掛影音雙享組','加掛自由選・Mac','Mac 選購價'],
  ['自由選・高速＋家電','加掛自由選・高速','高速家電選購價'],
  ['自由選・300M＋家電','加掛自由選・300M','300M 家電選購價']
 ];
 const menus=new Map();
 for(const [k,list] of groups){
  if(category(k,list)!==section)continue;
  const bundle=bundles.find(b=>b.slice(1).includes(k));
  const keys=bundle?bundle.slice(1).filter(v=>groups.has(v)):[k];
  menus.set(keys[0],{label:keys.length>1?bundle[0]:keys[0],keys});
 }
 if(!menus.has(name))name=menus.keys().next().value||'';
 $('projects').innerHTML=menus.size>1?[...menus].map(([n,b])=>button(n,b.label,name)).join(''):'';
 const menu=menus.get(name);
 $('projectName').textContent=menu?.label||CATEGORIES[section][0];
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
 if(!parts.length){const note=!catalog?'此裝置尚無所選月份的核對資料。請等待正式共用版本，或匯入督導核對後的交流檔。':!menu?'所選核對版本未列此分類，請向督導確認。':'目前沒有符合搜尋條件的資料。';$('cards').innerHTML='<div class="empty" role="status">'+E(note)+'</div>';return;}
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
$('tabs').onclick=e=>{const k=e.target.closest('button[data-key]')?.dataset.key;if(k&&CATEGORIES[k]){section=k;if(root.location.hash)root.history.replaceState(null,'',root.location.pathname+root.location.search);name=k==='media'?'影音多':k==='mobile'?'mo幣多':k==='broadband'?'一般好速成雙':'';fresh();$('detailTitle').focus({preventScroll:true});$('detailHeader').scrollIntoView({block:'start'});}};
$('backHub').onclick=()=>{const key=section;section='';name='';if(root.location.hash)root.history.replaceState(null,'',root.location.pathname+root.location.search);fresh();$('tabs').querySelector('[data-key="'+key+'"]')?.focus();$('tabs').scrollIntoView({block:'start'});};
$('catalogMonth').onchange=e=>{chosenMonth=e.target.value;monthExplicit=true;fresh();};
if(C){$('refreshCloud').onclick=async()=>{await C.refresh(chosenMonth,true);fresh();};root.addEventListener('marketing:cloud-updated',fresh);}
$('projects').onclick=e=>{if(e.target.dataset.key){name=e.target.dataset.key;fresh();}};
$('search').oninput=()=>{selected.clear();render();};
$('cards').onchange=e=>{const id=e.target.dataset.id;if(id){if(e.target.checked)selected.add(id);else selected.delete(id);update();}};
$('resetPick').onclick=()=>{selected.clear();render();};
$('selectedDm').onclick=async()=>{try{
 if(!catalog)throw Error('優惠尚未載入，請重新查詢。');
 const list=shown.filter(x=>!selected.size||selected.has(x.id));
 if(!list.length)return;
 if(list.some(c=>/KPI|專案屬性|拉選|內部|機密|請通路|待核對|待確認|漲價|業績|獎金/i.test([c.title,c.headline,...c.lines].join(' '))))throw Error('選取內容含內部或待核對文字，請先修正。');
 await root.MarketingTableDM(name,list,catalog.start+' ～ '+catalog.end,isPreview());
 }catch(e){alert(e.message);}};
$('import').onchange=async()=>{pending=null;$('pending').hidden=true;$('confirm').checked=false;updateCloudPublish();$('accept').disabled=true;const f=$('import').files[0];if(!f)return;try{if(f.size>2*1024*1024)throw Error('交流檔過大');pending=P.validate(JSON.parse(await f.text()));if(C){await C.refresh(pending.month,true);updateCloudPublish();}$('pendingText').textContent=pending.month+'｜'+pending.offers.length+'筆手機優惠／'+pending.cards.length+'筆對客專案｜'+pending.start+'～'+pending.end;$('pending').hidden=false;}catch(e){$('importResult').textContent='未載入：'+e.message;}finally{$('import').value='';}};
$('confirm').onchange=()=>{$('accept').disabled=saving||!pending||!$('confirm').checked;updateCloudPublish();};
$('accept').onclick=async()=>{if(saving||!pending||!$('confirm').checked)return;const next=pending;saving=true;$('accept').disabled=true;$('import').disabled=true;$('confirm').disabled=true;try{$('importResult').textContent='正在匯入本機資料庫…';const existing=await L.refresh();if(!existing)throw Error(L.error()||'本機核對資料讀取失敗');if(existing.some(x=>x.month===next.month)&&!confirm('是否取代本機同月份資料？')){$('importResult').textContent='已取消，本機資料保持不變。';return;}const c=await L.save(next);$('importResult').textContent='已寫入並讀回 '+c.month+' 本機核對資料。';chosenMonth=c.month;monthExplicit=true;pending=null;draft=null;$("pending").hidden=true;fresh();}catch(e){$('importResult').textContent='未完成載入：'+L.message(e)+'。請保留原交流檔。';}finally{saving=false;$('import').disabled=false;$('confirm').disabled=false;$('accept').disabled=!pending||!$('confirm').checked;}};
function updateCloudPublish(){
 if(!C||!$('publishCloudFields'))return;
 const v=pending&&C.get(pending.month),allowed=!!v?.canPublish&&C.status(pending.month)==='ready';
 $('publishCloudFields').hidden=!allowed;
 $('cloudPrior').textContent=v?.record?'目前共用版：V'+v.record.sourceVersion+'｜'+v.record.sourceDate:'目前無共用版本';
 $('publishCloud').disabled=!allowed||saving||!$('confirm').checked||!$('sourceDate').value||!Number.isSafeInteger(Number($('sourceVersion').value))||Number($('sourceVersion').value)<1;
}
if(C){
 $('sourceDate').onchange=updateCloudPublish;$('sourceVersion').oninput=updateCloudPublish;
 $('publishCloud').onclick=async()=>{
   if(saving||!pending||!$('confirm').checked)return;
   const pkg=pending,before=C.get(pkg.month),sourceDate=$('sourceDate').value,sourceVersion=Number($('sourceVersion').value);
   if(!before?.canPublish||!sourceDate||!Number.isSafeInteger(sourceVersion)||sourceVersion<1)return;
   if(!confirm('確認發布此月份已核對交流檔至九店共用？原始機密簡報不會上傳。'))return;
   saving=true;updateCloudPublish();$('accept').disabled=true;$('import').disabled=true;$('confirm').disabled=true;
   try{const r=await C.publish(pkg,sourceDate,sourceVersion,before.record?.revision||'');$('importResult').textContent='私有共用版 V'+r.sourceVersion+' 已寫入並獨立讀回。';chosenMonth=pkg.month;monthExplicit=true;pending=null;$('pending').hidden=true;fresh();}
   catch(e){$('importResult').textContent='尚未確認發布成功：'+e.message+'；請重新讀取共用版本後核對，勿重複送出。';}
   finally{saving=false;$('import').disabled=false;$('confirm').disabled=false;$('accept').disabled=!pending||!$('confirm').checked;updateCloudPublish();}
 };
}
root.addEventListener('marketing:updated',()=>{draft=null;fresh();});
if(preview){
 $('testDate').onchange=()=>{draft=null;fresh();};
 root.addEventListener('marketing:preview',e=>{draft=e.detail;if(draft)$('testDate').value=draft.start;fresh();});
}
render();
})(window);

