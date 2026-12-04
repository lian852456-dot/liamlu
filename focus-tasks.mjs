import {downloadReadonly,section,table} from './store-readonly-export.mjs?v=20261130-report-export';
import {parseFocus,tasks,additionalTasks,families,standing} from './focus-tasks-core.mjs?v=20261204-focus-details';
import {openLocalReport,readPreviousFocusReport,verifiedBattleProof} from './battle-local-reports.mjs?v=20261129-local-reports';
const $ = id=>document.getElementById(id);
const bands=['落後','全部','優異'];
const shopHeaders=['門市',...tasks,additionalTasks.eero.label,additionalTasks.gta6.label];
const cacheKey='north12b.focus-tasks.v1';
const getProof=()=>verifiedBattleProof('panel-focus-tasks');
const proof=getProof();
const localReport=openLocalReport('focus-tasks',getProof);
const initialStatus=$('status').textContent;
let report,sourceName,revision=0;
const isCurrent=version=>!!proof && version===revision && getProof()?.token===proof.token;
const pct=v=>v==null?'—':(100*v).toLocaleString('zh-TW',{maximumFractionDigits:1})+'%';
function el(tag,value,cls) {
  const n=document.createElement(tag);
  if(value!=null)n.textContent=value;
  if(cls)n.className=cls;
  return n;
}
function row(parent,values,tag='td') {
  const tr=parent.insertRow();
  for(const value of values) {
    const cell=el(tag);
    if(value instanceof Node) cell.append(value); else cell.textContent=value;
    tr.append(cell);
  }
  return tr;
}
function badge(text,cls) { return el('span',text,cls); }
function eeroStatus(unmet,isArea) {
  const label = isArea ? unmet+' 店未動店' : unmet?'未動店':'已動店';
  return badge(label,unmet?'bad':'good');
}
function progress(s,i) {
  if(i===4) return s===report.area ? badge(s.x500Missing+' 店未達動店目標',s.x500Missing?'bad':'good') :
    badge(s.x500Met?'達動店目標':'未達動店目標',s.x500Met?'good':'bad');
  const v=s.rates[i];
  if(v==null)return badge(s.targets[i]==null?'無門市目標':'無進度率','neutral');
  return badge((v>=1?'達進度 ':'落後 ')+pct(v),v>=1?'good':'bad');
}
function numbers(s,i){return s.actual[i]+'／'+(s.targets[i]??'—');}
function filteredPeople(all,band) {
  return all.filter(p=>band==='全部'||standing(p.idle)===band)
    .sort((a,b)=>(band==='落後'?b.idle-a.idle:a.idle-b.idle)||a.code.localeCompare(b.code)||a.name.localeCompare(b.name,'zh-Hant'));
}
function additionalPersonKeys() {
  return Object.keys(report.people[0]?.additional??{});
}
function personHeaders() {
  return ['門市','同仁','表現','已動項目','iPhone 合計','i18',...tasks.slice(1),
    ...additionalPersonKeys().map(key=>additionalTasks[key].label+' 上線數')];
}
function renderPeople() {
  const band=bands[+$('band').value], code=$('store').value;
  $('band').setAttribute('aria-valuetext',band);
  const all=report.people.filter(p=>!code || p.code===code);
  const selected=filteredPeople(all,band);
  $('personCount').textContent=band+' · 顯示 '+selected.length+'／'+all.length+' 位';
  $('exportReadonly').textContent='一鍵匯出唯讀版（'+(report.stores.find(s=>s.code===code)?.name || '全區')+'）';
  $('people').replaceChildren();
  for(const p of selected) {
    const shop=report.stores.find(s=>s.code===p.code);
    row($('people'),personCells(p,shop));
  }
  if(!selected.length){
    const cell=row($('people'),[all.length?'此門市沒有符合條件的同仁。':'個人表未列此門市同仁。']).cells[0];
    cell.colSpan=personHeaders().length;cell.className='empty';
  }
}
function personCells(p,shop) {
  const grade=standing(p.idle);
  return [shop.name,p.name,badge(grade,grade==='優異'?'good':grade==='落後'?'bad':'middle'),(5-p.idle)+'／5',p.iphone,
    ...p.actual.map(n=>badge(n,n?'good':'bad')),...additionalPersonKeys().map(key=>p.additional?.[key]??'—')];
}
function renderInventory() {
  $('inventory').replaceChildren();
  for(const s of report.stores) {
    const [stock,sales,rate]=s.inventory[$('family').value];
    row($('inventory'),[s.name,stock,sales,pct(rate)]);
  }
}
function progressCell(value,status) {
  const block=el('div',value),hint=el('small');
  hint.append(status);block.append(hint);
  return block;
}
function eeroNumbers([actual,target]) {
  return actual+'／'+(target??'—');
}
function gta6Breakdown(values) {
  const breakdown=el('div',null,'gta6-breakdown');
  for(const [i,field] of additionalTasks.gta6.fields.slice(0,-1).entries()) {
    breakdown.append(el('small',field+' '+values[i]));
  }
  return breakdown;
}
function gta6StoreCell(values,showBreakdown) {
  const count=values[3]+'／—';
  const status=badge('無門市目標','neutral');
  const breakdown=gta6Breakdown(values);
  if(showBreakdown){
    const cell=progressCell(count,status);
    cell.append(breakdown);
    return cell;
  }
  const cell=el('div',count);
  const detail=el('details',null,'gta6-detail');
  const summary=el('summary');
  summary.setAttribute('aria-label','GTA6 明細，無門市目標');
  summary.append(status,el('span','明細','gta6-detail-label'));
  detail.append(summary,breakdown);
  cell.append(detail);
  return cell;
}
function shopCells(s,showGta6Breakdown=false) {
  const {eero,gta6}=s.additional??{};
  const eeroCell=eero?progressCell(eeroNumbers(eero),eeroStatus(eero[2],false)):'—';
  const gta6Cell=gta6?gta6StoreCell(gta6,showGta6Breakdown):'—';
  return [s.name,...tasks.map((_,i)=>progressCell(numbers(s,i),progress(s,i))),eeroCell,gta6Cell];
}
function taskCard(label,value,hint) {
  const card=el('div',null,'metric');
  card.append(el('small',label),el('strong',value));
  if(hint)card.append(hint);
  return card;
}
function taskCards(current) {
  const cards=tasks.map((task,i)=>taskCard(task,numbers(current,i),progress(current,i)));
  const {eero,gta6}=current.additional??{};
  if(eero)cards.push(taskCard(additionalTasks.eero.label,eeroNumbers(eero),eeroStatus(eero[2],current===report.area)));
  if(gta6)cards.push(taskCard('GTA6 合計',gta6[3],gta6Breakdown(gta6)));
  return cards;
}
function display(r) {
  report=r;
  $('period').textContent='北一二B ｜ '+r.dates.join(' ～ ')+' ｜ 九店・'+r.people.length+' 位同仁';
  $('metrics').replaceChildren(...taskCards(r.area));$('shops').replaceChildren();
  $('shopDataNotice').hidden=Boolean(r.area.additional);
  $('personHead').replaceChildren();
  row($('personHead'),personHeaders(),'th');
  const previous=$('store').value;
  $('store').replaceChildren(new Option('北一二B 全區',''));
  for(const s of r.stores) {
    $('store').add(new Option(s.name,s.code));
    const storeRow=row($('shops'),shopCells(s));
    storeRow.setAttribute('role','row');
    for(const [i,cell] of [...storeRow.cells].entries()){
      cell.setAttribute('role','cell');
      cell.dataset.label=shopHeaders[i];
    }
  }
  if(r.stores.some(s=>s.code===previous))$('store').value=previous;
  const missing=r.stores.filter(s=>!r.people.some(p=>p.code===s.code)).map(s=>s.name);
  const total=r.people.reduce((a,p)=>a+p.iphone,0);
  $('coverage').textContent=(missing.length?'個人表未列 '+missing.join('、')+'，無法判定該店同仁表現。 ':'')+
    'iPhone 門市表合計 '+r.area.actual[0]+' 台，個人表合計 '+total+' 台。';
  renderPeople();renderInventory();$('report').hidden=false;$('exportReadonly').hidden=false;
}
const storeHeading=row($('shopHead'),shopHeaders,'th');
storeHeading.setAttribute('role','row');
for(const cell of storeHeading.cells){
  cell.setAttribute('role','columnheader');
  cell.scope='col';
}
for(const [key,label] of Object.entries(families))$('family').add(new Option(label,key));
$('band').oninput=renderPeople;$('store').onchange=renderPeople;$('family').onchange=renderInventory;

$('exportReadonly').onclick=()=>{
  if(!report || !isCurrent(revision)){
    $('status').textContent='請重新登入 KPI 戰情後匯出。';return;
  }
  const code=$('store').value;
  const stores=report.stores.filter(s=>!code || s.code===code);
  const scope=code?stores[0].name:'全區';
  const lead=el('div',null,'metrics');
  lead.append(...taskCards(code?stores[0]:report.area));
  const shops=section(code?'門市進度':'九店進度',false,'store-progress');
  const overview=table(shopHeaders);
  for(const s of stores)row(overview.body,shopCells(s,true));
  shops.append(el('p','進度欄顯示實績／目標，缺值以「—」標示。'),overview.wrapper);

  const staff=section('同仁表現',false,'staff');
  const band=bands[+$('band').value];
  const peopleInScope=report.people.filter(p=>!code||p.code===code);
  const selectedCount=filteredPeople(peopleInScope,band).length;
  staff.append(el('p','表現篩選為「'+band+'」，共 '+selectedCount+'／'+peopleInScope.length+
    ' 位。完成 3～5 項為優異，2 項為一般，0～1 項為落後。'));
  for(const s of stores){
    const all=peopleInScope.filter(p=>p.code===s.code);
    const people=filteredPeople(all,band);
    const group=section(s.name+' · '+people.length+'／'+all.length+' 位',true);
    group.open=!!code||band!=='全部'&&people.length>0;
    const grid=table(personHeaders().slice(1));
    for(const p of people)row(grid.body,personCells(p,s).slice(1));
    group.append(people.length?grid.wrapper:el('p',all.length?'此門市沒有符合條件的同仁。':'個人表未列此門市同仁。'));
    staff.append(group);
  }
  if(!code)staff.append(el('p',$('coverage').textContent));

  const inventory=section('機型庫存與銷量',false,'inventory');
  for(const [key,label] of Object.entries(families)){
    const group=section(label,true), grid=table(['門市','庫存','銷量','去化率']);
    for(const s of stores){
      const [stock,sales,rate]=s.inventory[key];
      row(grid.body,[s.name,stock,sales,pct(rate)]);
    }
    group.append(grid.wrapper);inventory.append(group);
  }
  downloadReadonly({
    title:'重點任務進度',scope,period:report.dates.join(' ～ '),cutoff:report.dates[1],
    metadata:[['來源',sourceName||'本機重點機型報表'],['同仁篩選',band]],lead,sections:[shops,staff,inventory]
  });
};

function showReport(value, message) {
  sourceName=value.name;
  display(value.report);
  $('clearLocal').hidden=false;
  $('status').textContent=message+' ｜ '+(value.name?value.name+' ｜ ':'')+'統計截至 '+value.report.dates[1]+'。';
}
function resetReport(message) {
  report=null;sourceName=null;
  $('period').textContent='北一二B';$('status').textContent=message;
  $('report').hidden=true;$('exportReadonly').hidden=true;$('clearLocal').hidden=true;
  for(const id of ['metrics','shops','personHead','people','inventory','store','coverage','personCount'])$(id).replaceChildren();
}
async function restoreReport() {
  const version=++revision;
  $('file').disabled=true;
  resetReport('正在讀回上次匯入的重點任務報表…');
  try {
    const saved=await localReport?.read().catch(()=>({unreadable:true}));
    if(!isCurrent(version))return;
    const previous=saved?.cleared?null:readPreviousFocusReport(proof);
    if(saved?.value?.report)showReport(saved.value,'已讀回上次匯入');
    else if(previous)showReport({report:previous},'已讀回此登入的報表');
    else if(saved?.unreadable){
      $('clearLocal').hidden=false;
      $('status').textContent='上次的本機重點任務報表無法讀取，請重新選取原報。';
    } else $('status').textContent=localReport?'此瀏覽器尚無這個帳號的重點任務報表。'+initialStatus:initialStatus;
  }catch{
    if(isCurrent(version))resetReport('無法讀回本機重點任務報表，請重新選取原報。');
  }finally{
    if(isCurrent(version))$('file').disabled=false;
  }
}
function boot(){
  if(!proof){$('importBox').hidden=true;$('status').textContent='請從 KPI 戰情登入後開啟重點任務進度。';return;}
  $('clearLocal').onclick=async()=>{
    const version=++revision;
    $('file').disabled=true;
    try {
      await localReport?.clear();
      if(!isCurrent(version))return;
      sessionStorage.removeItem(cacheKey);
      resetReport('本機重點任務報表已清除。');
    }catch{
      if(isCurrent(version))$('status').textContent='無法清除本機重點任務報表，請再試一次。';
    }finally{
      if(isCurrent(version))$('file').disabled=false;
    }
  };
  $('file').onchange=async()=>{
    const file=$('file').files[0];
    if(!file)return;
    const version=++revision;
    $('status').textContent='正在核對九店與個人明細…';
    try {
      const bytes=await file.arrayBuffer();
      if(!isCurrent(version))return;
      const next={name:file.name,report:parseFocus(window.XLSX.read(bytes,{type:'array'}),window.XLSX)};
      const replace=({value,cleared})=>{
        const cutoff=value?.report.dates[1]||(cleared?null:report?.dates[1]);
        if(cutoff && next.report.dates[1]<cutoff)throw Error('所選報表早於目前資料');
        return next;
      };
      $('file').disabled=true;
      if(localReport){
        const result=await localReport.update(replace,()=>isCurrent(version));
        if(!result || !isCurrent(version))return;
        showReport(result.value,result.retained?'已更新本機報表':'本次已讀取，瀏覽器無法保留本次匯入');
      }else{
        replace({});
        let retained=true;
        try { sessionStorage.setItem(cacheKey,JSON.stringify({token:proof.token,report:next.report})); }
        catch { retained=false; }
        showReport(next,retained?'可在本次登入查看。若要跨次登入保留，請重新登入後匯入':'本次已讀取，瀏覽器無法保留本次匯入');
      }
    }catch(e){if(isCurrent(version))$('status').textContent='未更新：'+e.message;}
    finally{if(isCurrent(version)){$('file').value='';$('file').disabled=false;}}
  };
  window.addEventListener('pagehide',event=>{
    revision++;
    if(event.persisted)resetReport(initialStatus);
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)void restoreReport();});
  void restoreReport();
}
boot();
