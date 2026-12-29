(function(root){
'use strict';
const P=root.MarketingPublic,M=root.MarketingMatrix,$=id=>document.getElementById(id),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const preview=!!$('testDate'),today=()=>preview?$('testDate').value:P.today();
let pending=null,section='mobile',name='影音多',catalog=null,shown=[],selected=new Set(),draft=null;
function button(k,v,active){return '<button data-key="'+E(k)+'" aria-pressed="'+(active===k)+'">'+E(v)+'</button>';}
function choose(c,label){return '<label><input type="checkbox" data-id="'+E(c.id)+'" '+(selected.has(c.id)?'checked':'')+'>'+E(label)+'</label>';}
function update(){
 $('count').textContent=shown.length?'共 '+shown.length+' 項　'+(selected.size?'已選 '+selected.size+' 項':'勾選要比較的項目，或直接匯出整表')+'　｜　— 表示資料未列':'';
 $('selectedDm').disabled=!shown.length;$('selectedDm').textContent=(selected.size?'匯出所選':'匯出整表')+(preview?'預覽 DM':'客戶 DM');
 $('resetPick').hidden=!selected.size;
}
function render(){
 catalog=draft||P.current(localStorage,today());
 $('monthTitle').textContent=catalog?catalog.month.replace('-','年')+'月行銷優惠':'本月尚無核對後優惠';
 $('period').textContent=catalog?(draft?'待核對草稿　':'')+catalog.start+' ～ '+catalog.end:'請載入已核對的交流檔。';
 const groups=catalog?M.groups(catalog,draft?draft.start:today()):new Map();
 $('tabs').innerHTML=Object.entries({mobile:'門號與影音',broadband:'好速',insurance:'新復原者',tradein:'舊換新'}).map(([k,v])=>button(k,v,section)).join('');
 const names=[...groups.keys()].filter(n=>groups.get(n)[0].section===section);
 if(!names.includes(name))name=names[0]||'';
 $('projects').innerHTML=names.length>1?names.map(n=>button(n,n,name)).join(''):'';
 $('projectName').textContent=name||'';
 const term=$('search').value.trim().toLowerCase();
 const all=groups.get(name)||[];
 const match=c=>[c.title,c.headline,...c.lines].join(' ').toLowerCase().includes(term);
 const matches=all.filter(match);
 const keepContext=term&&matches.length&&!M.matrix(name,all).vertical;
 shown=keepContext?all:matches;
 $('shared').hidden=true;$('shared').replaceChildren();update();
 if(!shown.length){$('cards').innerHTML='<div class="empty">目前沒有符合條件的資料。</div>';return;}
 const m=M.matrix(name,shown),cols=m.head.length;
 const width=m.vertical?850:145+158*(cols-1);
 $('cards').innerHTML='<table class="'+(m.vertical?'models':'plans')+'" aria-label="'+E(name)+'"><colgroup><col style="width:'+(m.vertical?'29%':'140px')+'">'+(m.vertical?'<col style="width:26%"><col>':'<col span="'+(cols-1)+'">')+'</colgroup><thead><tr>'+m.head.map((v,i)=>'<th scope="col">'+(!m.vertical&&i?choose(shown[i-1],v):E(v))+'</th>').join('')+'</tr></thead><tbody>'+m.rows.map((r,i)=>'<tr class="'+(!m.vertical&&/月租|每月合計/.test(r[0])?'em':'')+'"><th scope="row">'+(m.vertical?choose(shown[i],r[0]):E(r[0]))+'</th>'+r.slice(1).map(t=>'<td>'+E(t)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 $('cards').querySelector('table').style.minWidth=width+'px';
 $('cards').scrollTop=0;$('cards').scrollLeft=0;
 if(keepContext){
  const box=$('cards'),headers=box.querySelectorAll('thead th');
  shown.forEach((c,i)=>{if(match(c))headers[i+1].classList.add('matchPlan');});
  box.scrollLeft=Math.max(0,headers[shown.indexOf(matches[0])+1].offsetLeft-150);
  $('count').textContent='符合 '+matches.length+' 欄，保留全表供比較。'+$('count').textContent;
 }
 if(m.common.length){$('shared').hidden=false;$('shared').innerHTML='<strong>共同優惠與申辦說明</strong>'+m.common.map(s=>'<p>'+E(s)+'</p>').join('');}
}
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
$('confirm').onchange=()=>{$('accept').disabled=!pending||!$('confirm').checked;};$('accept').onclick=()=>{try{if(!pending||!$('confirm').checked)return;if(P.readAll(localStorage).some(x=>x.month===pending.month)&&!confirm('是否取代本機同月份資料？'))return;const c=P.store(localStorage,pending);$('importResult').textContent='已寫入 '+c.month+' 本機核對資料。';pending=null;draft=null;$("pending").hidden=true;fresh();}catch(e){$('importResult').textContent='未載入：'+e.message;}};
root.addEventListener('storage',e=>{if(e.key===P.KEY)fresh();});
root.addEventListener('marketing:updated',()=>{draft=null;fresh();});
if(preview){
 $('testDate').onchange=()=>{draft=null;fresh();};
 root.addEventListener('marketing:preview',e=>{draft=e.detail;if(draft)$('testDate').value=draft.start;fresh();});
}
render();
})(window);
