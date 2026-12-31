(() => {
'use strict';
const C=window.ProductStockCore,B=window.PhoneStockCore,$=id=>document.getElementById(id);
let versions=[],tab='daily',current=null,tableData={headers:[],rows:[]},counter=0,threshold=5,lowRate=.2,trendMode='sales',busy=false,generation=0;
let daySelection='',dailyReports=[],dailyView='stores';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const num=v=>v===null||v===undefined?'—':new Intl.NumberFormat('zh-TW').format(v);
const percent=v=>v===null||v===undefined?'—':(v*100).toFixed(2)+'%';
const partial=(v,complete)=>v==null?'—':num(v)+(complete?'':'（部分）');
const safe=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const sourceName=name=>String(name||'未命名').split(/[\\/]/).pop().slice(0,180);
const selectedStore=()=>$('store').value?[ $('store').value ]:C.stores;
function status(text,kind=''){$('importStatus').textContent=text;$('importStatus').className='status '+kind;}
function exportStatus(text,kind=''){$('exportStatus').textContent=text;$('exportStatus').className='status '+kind;}
function options(id,values,blank){const el=$(id),prev=el.value;el.replaceChildren(new Option(blank,''));for(const v of values)el.add(new Option(v,v));if(values.includes(prev))el.value=prev;}
function setPeriod(){
  const e=$('endDate').value;if(!e)return;
  const p=$('period').value;
  if(p==='single')$('startDate').value=e;else if(p==='three')$('startDate').value=B.addDays(e,-2);else if(p==='month')$('startDate').value=e.slice(0,7)+'-01';
  $('startDate').disabled=p!=='custom';
}
function active(){return versions.filter(v=>v.active);}
function refreshFilters(resetDate=false){
  const all=C.catalog(active()),family=$('family').value,cap=$('capacity').value;
  options('family',[...new Set(all.map(p=>p.family))],'所有 iPhone');
  options('capacity',[...new Set(all.filter(p=>!family||p.family===family).map(p=>p.capacity))],'全部容量');
  options('color',[...new Set(all.filter(p=>(!family||p.family===family)&&(!cap||p.capacity===cap)).map(p=>p.color))],'全部顏色');
  const dates=C.datesFor(active(),'stock');options('stockDate',[...dates].reverse(),dates.length?'選擇庫存快照':'尚無庫存資料');
  if(!$('stockDate').value&&dates.length)$('stockDate').value=dates.at(-1);
  const sales=C.datesFor(active(),'sales');if(resetDate&&(sales.length||dates.length)){$('endDate').value=sales.at(-1)||dates.at(-1);setPeriod();}
}
function rangeOpts(){return {start:$('startDate').value,end:$('endDate').value,stockDate:$('stockDate').value,basis:$('basis').value,stores:selectedStore(),filter:{family:$('family').value,capacity:$('capacity').value,color:$('color').value}};}
function opts(){const o=rangeOpts();return tab==='daily'&&daySelection?{...o,start:daySelection,end:daySelection}:o;}
function prepareDaily(o,days,resetDate){
  if(tab!=='daily'){dailyReports=[];return;}
  if(resetDate)daySelection='';
  if(!days.includes(daySelection)){
    // Use actual source dates for the initial selection, never treat an absent day as zero.
    const sales=C.datesFor(active(),'sales').filter(d=>days.includes(d));
    const stock=C.datesFor(active(),'stock').filter(d=>days.includes(d));
    daySelection=sales.at(-1)||stock.at(-1)||days.at(-1)||'';
  }
  dailyReports=active().length?[...days].reverse().map(date=>({date,result:C.summarize(active(),{...o,start:date,end:date})})):[];
}
function renderHistory(o,valid=true){
  const visible=tab==='daily';$('dailyHistory').hidden=!visible;$('viewLayout').classList.toggle('has-history',visible);
  if(!visible)return;
  $('historyRange').textContent=valid?o.start+' ～ '+o.end:'請修正區間';
  $('historyCount').textContent=dailyReports.length?dailyReports.length+' 日':'';
  const list=$('historyList'),scroll=list.scrollTop,focused=list.contains(document.activeElement)?document.activeElement?.dataset?.day:null;
  list.replaceChildren();
  if(!dailyReports.length){const msg=document.createElement('p');msg.className='empty';msg.textContent=valid?'尚無採用報表，請先匯入。':'區間無效。';list.append(msg);}
  for(const {date,result:r} of dailyReports){
    const complete=r.rows.filter(row=>row.salesComplete).length,stockComplete=r.rows.filter(row=>row.stockComplete).length;
    const btn=document.createElement('button');btn.type='button';btn.className='history-day';btn.dataset.day=date;
    btn.setAttribute('aria-label',date);
    if(date===daySelection)btn.setAttribute('aria-current','date');
    const day=document.createElement('span');day.className='day-date';day.textContent=date;
    const net=document.createElement('span');net.className='day-sales'+(r.total.salesComplete?'':' day-missing');net.textContent=num(r.total.sales);
    const status=document.createElement('span');status.className='day-meta'+(!r.total.salesComplete||!r.total.stockComplete?' day-missing':'');
    const salesText=r.total.sales===null?'銷售未提供':r.total.salesComplete?'銷售完整':'部分／待覆核';
    status.textContent=salesText+' '+complete+'/'+o.stores.length+' 店｜庫存 '+(r.stockDate?(r.crossDate?'跨日 '+r.stockDate.slice(5):r.stockDate.slice(5)):'未提供')+' · '+stockComplete+'/'+o.stores.length;
    btn.append(day,net,status);
    btn.addEventListener('click',()=>{daySelection=date;renderAll();const sel=list.querySelector('[aria-current=date]');sel?.focus({preventScroll:true});});
    list.append(btn);
  }
  list.scrollTop=scroll;
  if(focused){const el=[...list.querySelectorAll('button')].find(b=>b.dataset.day===focused);el?.focus({preventScroll:true});}
  $('historyCsv').disabled=$('historyExcel').disabled=!dailyReports.length;
}
function channelCells(rows,complete){
  const known=rows.filter(r=>r.sales!==null),unclassified=known.some(r=>r.unclassified);
  if(!known.length)return ['—','—','—','—','—'];
  return ['AQ','RT','POS','待確認NP','未分渠道'].map(k=>{const v=known.reduce((n,r)=>n+r.channels[k],0);return v===0&&unclassified&&k!=='未分渠道'?'—':partial(v,complete);});
}
const coverageText=(r)=>r.salesComplete&&r.stockComplete?'完整':!r.salesComplete&&!r.stockComplete?'銷售／庫存待覆核':!r.salesComplete?'銷售待覆核／缺報':'庫存待覆核／缺報';
function renderVersions(){
  $('versionCount').textContent=versions.length?versions.filter(v=>v.active).length+' 個採用版本／共 '+versions.length+' 個':'尚無資料';
  $('saveSnapshot').disabled=!versions.length;
  const body=$('versionRows');body.replaceChildren();
  if(!versions.length){body.innerHTML='<tr><td colspan="5" class="empty">尚未匯入正式資料。</td></tr>';return;}
  for(const v of [...versions].reverse()){
    const tr=document.createElement('tr'),dates=[...new Set(v.rows.map(r=>r.date))].sort(),stores=new Set(v.rows.map(r=>r.store)).size,hasApple=v.rows.some(r=>r.product);
    tr.innerHTML='<td><input type="checkbox" aria-label="採用 '+safe(v.fileName)+'" '+(v.active?'checked':'')+' data-action="active"></td><td><strong>'+safe(v.type==='sales'?'銷售':'庫存')+'｜'+safe(v.fileName)+'</strong><br>'+safe(v.sheetName)+'<br><small>版本 '+safe(v.id)+' · '+safe(v.importedAt)+'</small></td><td>'+safe(dates[0])+' ～ '+safe(dates.at(-1))+'<br>'+v.rows.length+' 列／'+stores+' 店<br>'+(hasApple?'含 Apple iPhone':'未找到 iPhone')+'</td><td><label><input type="checkbox" data-action="complete" '+(v.complete?'checked':'')+(v.invalid?' disabled':'')+'> 已核對所列店日及全部 iPhone 規格完整</label></td><td>'+safe(v.warnings.join('；')||'待督導覆核')+'</td>';
    tr.dataset.id=v.id;body.append(tr);
  }
}
$('versionRows').addEventListener('change',e=>{const id=e.target.closest('tr')?.dataset.id,v=versions.find(v=>v.id===id);if(!v)return;if(e.target.dataset.action==='active')v.active=e.target.checked;else if(e.target.dataset.action==='complete')v.complete=e.target.checked&&!v.invalid;renderAll();});
const csvScore=s=>(s.match(/店點|門市|品名|庫存|銷貨|日期|數量|區域|營業點/g)||[]).length*10-(s.match(/�/g)||[]).length*50;
async function read(file){
  if(file.size>20*1024*1024||!file.size)throw Error('檔案為空或超過 20 MB。');
  const ext=file.name.split('.').at(-1).toLowerCase();if(!['xlsx','xls','csv','tsv'].includes(ext))throw Error('只支援 XLSX、XLS、CSV、TSV。');
  const buf=await file.arrayBuffer(),reader=await window.loadWorkbookReader();let wb;
  if(ext==='csv'||ext==='tsv'){let s=new TextDecoder('utf-8').decode(buf);try{const big5=new TextDecoder('big5').decode(buf);if(csvScore(big5)>csvScore(s))s=big5;}catch{}wb=reader.read(s,{type:'string',cellDates:true,FS:ext==='tsv'?'\t':','});}
  else wb=reader.read(buf,{type:'array',cellDates:true});
  return wb.SheetNames.map(name=>({name,rows:reader.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:'',blankrows:false})}));
}
async function importFiles(files,type){
  if(busy)return;busy=true;const run=generation;$('salesFile').disabled=$('stockFile').disabled=true;
  const messages=[];let added=0;
  for(const file of files){
    if(run!==generation)break;
    status('本機解析：'+sourceName(file.name));
    try{
      const sheets=await read(file);if(run!==generation)break;
      const result=C.chooseSheet(sheets,type,$('manualStockDate').value);
      if(!result)throw Error('找不到有效表頭或北一二B資料。請核對正式報表欄位。');
      const p=result.parsed;
      versions.push({id:'V'+String(++counter).padStart(3,'0'),type,fileName:sourceName(file.name),sheetName:sourceName(result.name),importedAt:new Date().toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}),rows:p.rows,complete:false,active:true,invalid:p.invalid||0,warnings:p.warnings||[]});
      messages.push(sourceName(file.name)+'：'+p.rows.length+' 列已匯入，請覆核完整性。');added++;
    }catch(e){messages.push(sourceName(file.name)+'：失敗，'+e.message);}
  }
  busy=false;$('salesFile').disabled=$('stockFile').disabled=false;
  if(run===generation){status(messages.join('\n'),added?'success':'error');renderAll(true);}
}
function headersFor(t){
  return {
    overview:['門市','銷售淨數','帳面庫存','去化率','銷售覆蓋','庫存狀態','排名'],
    sku:['機型','容量','顏色',...selectedStore().map(s=>s.replace(/^台北/,'')),'庫存加總'],
    daily:dailyView==='sku'?['機型','容量','顏色','銷售淨數','帳面庫存','去化率','AQ','RT','POS','待確認 NP','未分渠道','完整性']:['門市','銷售淨數','帳面庫存','去化率','AQ','RT','POS','待確認 NP','未分渠道','完整性'],
    trend:['門市',...current.days.map(d=>d.slice(5)),...weekGroups(current.days).map(w=>w.name),'區間銷量','目前庫存','去化率'],
    sales:['門市','機型','容量','顏色','AQ','RT','POS','待確認 NP','未分渠道','銷售淨數','現貨','在途','保留','帳面庫存','去化率'],
    alerts:['門市','機型','容量','顏色','狀態','銷售淨數','庫存','去化率','調貨建議（人工確認）']
  }[t];
}
const weekGroups=days=>{const m=new Map();for(const d of days){const w='W'+Math.ceil(Number(d.slice(-2))/7),name=(days[0]?.slice(0,7)===days.at(-1)?.slice(0,7)?'':d.slice(0,7)+' ')+w;if(!m.has(name))m.set(name,[]);m.get(name).push(d);}return [...m].map(([name,ds])=>({name,days:ds}));};
function filteredCatalog(o){return C.catalog(active()).filter(p=>(!o.filter.family||p.family===o.filter.family)&&(!o.filter.capacity||p.capacity===o.filter.capacity)&&(!o.filter.color||p.color===o.filter.color));}
function formatRow(r){return [r.store,partial(r.sales,r.salesComplete),partial(r.stock,r.stockComplete),percent(r.rate),r.coveredDays+'/'+r.days+' 日',r.stockComplete?'已覆核':'缺報／未覆核'];}
function buildTable(o){
  const r=current,hs=headersFor(tab),rows=[];
  if(!active().length)return {headers:hs,rows:[],note:'尚無採用的正式資料，請先匯入。'};
  if(tab==='overview'){
    const rank=r.rows.filter(x=>x.rate!==null).sort((a,b)=>b.rate-a.rate);const ranked=[...r.rows].sort((a,b)=>(b.rate??-1)-(a.rate??-1));
    for(const row of ranked)rows.push({values:[...formatRow(row),row.rate===null?'—':rank.findIndex(x=>x.store===row.store)+1]});
    rows.push({total:true,values:[o.stores.length===9?'全區合計':'所選門市合計',partial(r.total.sales,r.total.salesComplete),partial(r.total.stock,r.total.stockComplete),percent(r.total.rate),r.total.salesComplete?'完整':'部分／缺報',r.total.stockComplete?'完整':'部分／缺報','—']});
  }else if(tab==='sku'){
    for(const p of filteredCatalog(o)){
      const v=C.summarize(active(),{...o,filter:{key:p.key}});
      if(v.rows.every(x=>x.stock===null))continue;
      rows.push({values:[p.family,p.capacity,p.color,...v.rows.map(x=>partial(x.stock,x.stockComplete)),partial(v.total.stock,v.total.stockComplete)]});
    }
  }else if(tab==='daily'){
    if(dailyView==='sku'){
      for(const p of filteredCatalog(o)){
        const v=C.summarize(active(),{...o,filter:{key:p.key}}),t=v.total;
        if((t.sales===null&&t.stock===null)||(t.sales===0&&t.stock===0&&t.salesComplete&&t.stockComplete))continue;
        rows.push({values:[p.family,p.capacity,p.color,partial(t.sales,t.salesComplete),partial(t.stock,t.stockComplete),percent(t.rate),...channelCells(v.rows,t.salesComplete),coverageText(t)]});
      }
      const t=r.total;
      rows.push({total:true,values:['合計','—','—',partial(t.sales,t.salesComplete),partial(t.stock,t.stockComplete),percent(t.rate),...channelCells(r.rows,t.salesComplete),coverageText(t)]});
    }else{
      for(const x of r.rows)rows.push({values:[x.store,partial(x.sales,x.salesComplete),partial(x.stock,x.stockComplete),percent(x.rate),...channelCells([x],x.salesComplete),coverageText(x)]});
      const t=r.total;
      rows.push({total:true,values:[o.stores.length===9?'全區合計':'所選門市合計',partial(t.sales,t.salesComplete),partial(t.stock,t.stockComplete),percent(t.rate),...channelCells(r.rows,t.salesComplete),coverageText(t)]});
    }
  }else if(tab==='trend'){
    const dayReports=r.days.map(d=>C.summarize(active(),{...o,start:d,end:d}));const weeks=weekGroups(r.days).map(w=>C.summarize(active(),{...o,start:w.days[0],end:w.days.at(-1)}));
    for(const x of r.rows)rows.push({values:[x.store,...dayReports.map(v=>{const y=v.rows.find(a=>a.store===x.store);return trendMode==='rate'?percent(y.rate):partial(y.sales,y.salesComplete);}),...weeks.map(v=>percent(v.rows.find(a=>a.store===x.store).rate)),partial(x.sales,x.salesComplete),partial(x.stock,x.stockComplete),percent(x.rate)]});
  }else if(tab==='sales'){
    for(const p of filteredCatalog(o)){
      const v=C.summarize(active(),{...o,filter:{key:p.key}});
      for(const x of v.rows){if(x.sales===null&&x.stock===null)continue;
        const ch=x.sales===null?['—','—','—','—','—']:['AQ','RT','POS','待確認NP','未分渠道'].map(k=>x.channels[k]===0&&x.unclassified&&k!=='未分渠道'?'—':partial(x.channels[k],x.salesComplete));
        rows.push({values:[x.store,p.family,p.capacity,p.color,...ch,partial(x.sales,x.salesComplete),partial(x.onHand,x.stockComplete),partial(x.transit,x.stockComplete),partial(x.reserved,x.stockComplete),partial(x.stock,x.stockComplete),percent(x.rate)]});
      }
    }
  }else if(tab==='alerts'){
    for(const a of C.alerts(active(),o,threshold,lowRate)){
      let suggestion='優先檢查商品展示與推薦紀錄';
      if(a.kind==='售出後無庫存'){const all=C.summarize(active(),{...o,stores:C.stores,filter:{key:a.product.key}});const candidate=all.rows.filter(x=>x.store!==a.store&&x.stockComplete&&x.salesComplete&&x.stock>=threshold&&x.sales===0).sort((a,b)=>b.stock-a.stock)[0];suggestion=candidate?'查核 '+candidate.store+' 有 '+candidate.stock+' 台未售；確認實際可售現貨後再評估調貨':'確認在途／補貨需求';}
      rows.push({values:[a.store,a.product.family,a.product.capacity,a.product.color,a.kind,num(a.sales),num(a.stock),percent(a.rate),suggestion]});
    }
  }
  return {headers:hs,rows,note:rows.length?'':'無符合條件的已提供資料（或尚未完成覆核）。'};
}
const titles={overview:'九店銷售與去化總覽',sku:'九店規格庫存',daily:'每日單日報表',trend:'日銷量／日去化・W1～W5・區間累計',sales:'單店／規格銷售明細',alerts:'庫存異常與調貨建議'};
function renderTable(){
  const o=opts();$('reportTitle').textContent=tab==='daily'?(dailyView==='sku'?'當日機型與規格明細':'單日門市明細'):titles[tab];$('reportNote').textContent=(tab==='daily'?o.end:o.start+' ～ '+o.end)+'｜庫存：'+(current.stockDate||'未提供')+(current.crossDate?'（跨日比較）':'')+'｜部分資料不列入正式去化。';
  document.querySelector('.report').dataset.view=tab;
  const sub=$('tabOptions');sub.replaceChildren();sub.hidden=!['daily','trend','alerts'].includes(tab);
  if(tab==='daily'){for(const [value,name] of [['stores','門市總覽'],['sku','機型／規格']]){const b=document.createElement('button');b.type='button';b.textContent=name;b.className=dailyView===value?'primary':'secondary';b.setAttribute('aria-pressed',String(dailyView===value));b.onclick=()=>{dailyView=value;renderTable();};sub.append(b);}}
  if(tab==='trend'){for(const [value,name] of [['sales','每日銷量'],['rate','每日去化率']]){const b=document.createElement('button');b.type='button';b.textContent=name;b.className=trendMode===value?'primary':'secondary';b.addEventListener('click',()=>{trendMode=value;renderTable();});sub.append(b);}}
  if(tab==='alerts'){const label=document.createElement('label');label.textContent='高庫存門檻（台）';const input=document.createElement('input');input.type='number';input.min=1;input.max=999;input.value=threshold;input.addEventListener('change',()=>{threshold=Math.max(1,Math.min(999,Math.round(Number(input.value)||5)));renderTable();});label.append(input);sub.append(label);const label2=document.createElement('label');label2.textContent='低去化門檻（%）';const low=document.createElement('input');low.type='number';low.min=0;low.max=100;low.value=Math.round(lowRate*100);low.addEventListener('change',()=>{lowRate=Math.max(0,Math.min(100,Number(low.value)||0))/100;renderTable();});label2.append(low);sub.append(label2);}
  tableData=buildTable(o);
  const thead=$('reportTable').tHead,tbody=$('reportTable').tBodies[0];thead.replaceChildren();tbody.replaceChildren();
  const hr=thead.insertRow();for(const h of tableData.headers){const th=document.createElement('th');th.scope='col';th.textContent=h;hr.append(th);}
  if(!tableData.rows.length){const td=tbody.insertRow().insertCell();td.colSpan=tableData.headers.length;td.className='empty';td.textContent=tableData.note;}
  for(const item of tableData.rows){const tr=tbody.insertRow();if(item.total)tr.className='row-total';item.values.forEach((v,i)=>{const td=tr.insertCell();td.textContent=v;if(String(v).includes('部分'))td.classList.add('partial');else if(v==='—')td.classList.add('missing');
    if(tab==='daily'&&i===item.values.length-1)td.classList.add('coverage-cell');
    if(tab==='daily'&&(dailyView==='sku'?[3,4,5]:[1,2,3]).includes(i))td.classList.add('numeric-emphasis');});}
  $('csvExport').disabled=$('excelExport').disabled=$('pngExport').disabled=$('briefExport').disabled=$('copySummary').disabled=!tableData.rows.length;
}
function renderAll(resetDate=false){
  renderVersions();refreshFilters(resetDate);setPeriod();const range=rangeOpts(),days=C.dayRange(range.start,range.end);
  $('activeFilters').textContent=[range.filter.capacity,range.filter.color,range.basis==='same'?'僅當日庫存':range.basis==='fixed'?'固定庫存日期':null,range.stockDate?'指定 '+range.stockDate:null].filter(Boolean).join(' · ');
  if(!days.length||days.length>62||days.at(-1)!==range.end){
    daySelection='';dailyReports=[];renderHistory(range,false);
    $('scopeHeading').textContent='請選擇有效日期';$('scopeBadge').hidden=true;
    $('dataStatus').textContent='請設定有效銷售區間（最多 62 日）。';$('reportNote').textContent='區間無效，請更正篩選。';current=C.summarize([],{...range,start:today(),end:today()});tableData={headers:[],rows:[]};for(const id of ['kSales','kStock','kRate','kAlert'])$(id).textContent='—';$('reportTable').tHead.replaceChildren();$('reportTable').tBodies[0].replaceChildren();for(const id of ['csvExport','excelExport','pngExport','briefExport','copySummary'])$(id).disabled=true;return;
  }
  prepareDaily(range,days,resetDate);renderHistory(range);
  const o=opts();
  current=tab==='daily'?dailyReports.find(x=>x.date===daySelection)?.result||C.summarize(active(),o):C.summarize(active(),o);
  $('scopeHeading').textContent=tab==='daily'?(active().length?daySelection+'｜每日報表':'每日報表'):titles[tab];
  const badge=$('scopeBadge');badge.hidden=!active().length;badge.classList.toggle('ok',current.total.salesComplete&&current.total.stockComplete&&!current.crossDate);
  badge.textContent=current.crossDate?'跨日庫存・'+current.stockDate:current.total.salesComplete&&current.total.stockComplete?'資料完整':'缺漏／待覆核';
  const saleComplete=current.rows.filter(x=>x.salesComplete).length,stockComplete=current.rows.filter(x=>x.stockComplete).length;
  $('kSales').textContent=partial(current.total.sales,current.total.salesComplete);$('kStock').textContent=partial(current.total.stock,current.total.stockComplete);$('kRate').textContent=percent(current.total.rate);
  $('kSalesNote').textContent='完整覆核 '+saleComplete+'/'+o.stores.length+' 店';$('kStockNote').textContent=(current.stockDate||'未提供')+(current.crossDate?' · 跨日':'')+'｜完整 '+stockComplete+'/'+o.stores.length+' 店';
  const qualified=current.rows.filter(x=>x.salesComplete&&x.stockComplete);
  $('kAlert').textContent=qualified.length?qualified.filter(x=>x.stock>0&&x.sales===0).length+' / '+qualified.length:'—';
  $('dataStatus').textContent=active().length?'銷售 '+o.start+' ～ '+o.end+'｜實際庫存 '+(current.stockDate||'缺漏')+(current.crossDate?'（跨日）':'')+'｜完整銷售 '+saleComplete+'/'+o.stores.length+' 店、庫存 '+stockComplete+'/'+o.stores.length+' 店。':'尚未匯入正式資料，所有數值顯示未提供。';
  renderTable();
}
function selectTab(name){tab=name;document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));if(current)renderAll();}
document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click',()=>selectTab(b.dataset.tab)));
for(const id of ['period','startDate','endDate','basis','stockDate','family','capacity','color','store'])$(id).addEventListener('change',()=>renderAll());
$('salesFile').addEventListener('change',e=>{const f=Array.from(e.target.files||[]);e.target.value='';if(f.length)importFiles(f,'sales');});
$('stockFile').addEventListener('change',e=>{const f=Array.from(e.target.files||[]);e.target.value='';if(f.length)importFiles(f,'stock');});
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function fileBase(){const name=tab==='daily'?(dailyView==='sku'?'每日單日規格':'每日單日門市'):titles[tab];return '北一二B_Apple_'+name.replace(/[／・（）]/g,'_')+'_'+opts().end;}
function cellText(v){const s=String(v??'');return /^[=+@\-]/.test(s)&&!/^[-]?\d+(?:\.\d+)?%?$/.test(s)?"'"+s:s;}
function historyRowsExport(){
  const o=rangeOpts();
  return [['北一二B Apple 歷日報表清單'],['查閱區間',o.start+' ～ '+o.end,'庫存基準',o.basis],['跨日庫存使用實際快照日期；部分資料不列去化。'],['採用版本',active().map(v=>v.id+' '+v.fileName+'／'+v.sheetName).join('；')],
    ['日期','庫存日期',...o.stores.map(x=>x.replace(/^台北/,'')),'銷售淨數','帳面庫存','區去化率','銷售覆核店數','庫存覆核店數'],
    ...dailyReports.map(({date,result:r})=>[date,r.stockDate||'—',...r.rows.map(x=>partial(x.sales,x.salesComplete)),partial(r.total.sales,r.total.salesComplete),partial(r.total.stock,r.total.stockComplete),percent(r.total.rate),r.rows.filter(x=>x.salesComplete).length+'/'+o.stores.length,r.rows.filter(x=>x.stockComplete).length+'/'+o.stores.length])];
}
function historyName(){return '北一二B_Apple_歷日報表_'+rangeOpts().start+'_'+rangeOpts().end;}
$('historyCsv').onclick=()=>{const csv=historyRowsExport().map(r=>r.map(v=>'"'+cellText(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');download(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}),historyName()+'.csv');};
$('historyExcel').onclick=async()=>{try{const X=await window.loadWorkbookReader(),wb=X.utils.book_new();X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(historyRowsExport().map(r=>r.map(cellText))),'歷日報表');X.writeFile(wb,historyName()+'.xlsx');}catch(e){exportStatus('歷日 Excel 匯出失敗：'+e.message,'error');}};
function rowsExport(){const o=opts();return [['北一二B Apple '+$('reportTitle').textContent],['銷售區間',o.start+' ～ '+o.end,'庫存日期',current.stockDate||'未提供','跨日',current.crossDate?'是':'否'],['部分資料不計去化；分母零或淨售為負顯示 —。'],['採用版本',active().map(v=>v.id+' '+v.fileName+'／'+v.sheetName).join('；')],tableData.headers,...tableData.rows.map(r=>r.values)];}
$('csvExport').onclick=()=>{const csv=rowsExport().map(r=>r.map(v=>'"'+cellText(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');download(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}),fileBase()+'.csv');};
$('excelExport').onclick=async()=>{try{const X=await window.loadWorkbookReader(),wb=X.utils.book_new();X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(rowsExport().map(r=>r.map(cellText))),'去化報表');const meta=[['報表類別','版本','檔名','工作表','匯入時間','採用','完整覆核','警告'],...versions.map(v=>[v.type,v.id,v.fileName,v.sheetName,v.importedAt,v.active?'是':'否',v.complete?'是':'否',v.warnings.join('；')])];X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(meta.map(r=>r.map(cellText))),'來源版本');X.writeFile(wb,fileBase()+'.xlsx');}catch(e){exportStatus('Excel 匯出失敗：'+e.message,'error');}};
$('pngExport').onclick=()=>{try{
  const rows=tableData.rows.map(x=>x.values),headers=tableData.headers,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.font='bold 17px "Microsoft YaHei","Microsoft JhengHei",sans-serif';
  const columnWidths=headers.map((h,i)=>Math.min(440,Math.max(86,Math.ceil(Math.max(ctx.measureText(h).width,...rows.map(r=>ctx.measureText(String(r[i]??'')).width)))+28)));
  canvas.width=Math.max(960,columnWidths.reduce((a,b)=>a+b,0)+40);canvas.height=106+(rows.length+1)*36+40;if(canvas.width>16384||canvas.height>16384||canvas.width*canvas.height>60000000)throw Error('報表過大，請縮小日期或機款範圍後再匯出。');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#dc5c1d';ctx.fillRect(0,0,canvas.width,7);ctx.font='bold 26px "Microsoft YaHei",sans-serif';ctx.fillStyle='#20303a';ctx.fillText('北一二B｜Apple '+titles[tab],20,45);ctx.font='bold 16px "Microsoft YaHei",sans-serif';ctx.fillText($('reportNote').textContent,20,78);
  [headers,...rows].forEach((r,i)=>{const y=96+i*36;let x=20;ctx.fillStyle=i===0?'#edf0f3':i%2?'#fff':'#f7f9fa';ctx.fillRect(x,y,columnWidths.reduce((a,b)=>a+b,0),36);ctx.fillStyle='#20303a';ctx.font='bold 17px "Microsoft YaHei",sans-serif';r.forEach((v,j)=>{ctx.save();ctx.beginPath();ctx.rect(x,y,columnWidths[j],36);ctx.clip();ctx.fillText(String(v??''),x+9,y+24);ctx.restore();x+=columnWidths[j];});});
  ctx.font='bold 14px sans-serif';ctx.fillStyle='#53616b';ctx.fillText('— 未提供／未覆核／分母零；部分資料不列正式去化。',20,canvas.height-12);
  canvas.toBlob(b=>{if(b)download(b,fileBase()+'.png');else exportStatus('無法產生 PNG。','error');},'image/png');
}catch(e){exportStatus('PNG 匯出失敗：'+e.message,'error');}};
$('briefExport').onclick=()=>{
  const c=document.createElement('canvas');c.width=1920;c.height=1080;const x=c.getContext('2d'),r=current,o=opts();
  x.fillStyle='#fff';x.fillRect(0,0,1920,1080);x.fillStyle='#e45c18';x.fillRect(0,0,1920,12);
  const draw=(t,a,b,size=24,color='#23343e')=>{x.font='bold '+size+'px "Microsoft YaHei","Microsoft JhengHei",sans-serif';x.fillStyle=color;x.fillText(t,a,b);};
  draw('北一二B｜Apple 九店庫存與去化',76,82,46);draw(o.start+' ～ '+o.end+' ｜ 庫存 '+(r.stockDate||'未提供')+(r.crossDate?'（跨日）':''),76,135,26,'#5d6873');
  const stats=[['銷售淨數',partial(r.total.sales,r.total.salesComplete)+' 台'],['帳面庫存',partial(r.total.stock,r.total.stockComplete)+' 台'],['整體去化率',percent(r.total.rate)]];
  stats.forEach(([title,value],i)=>{const left=76+i*603;x.fillStyle=i===2?'#fff0e3':'#f5f7f8';x.fillRect(left,166,560,118);draw(title,left+22,203,24);draw(value,left+22,260,40,i===2?'#ad4914':'#23343e');});
  const columns=[76,520,900,1270,1620];x.fillStyle='#263541';x.fillRect(76,312,1768,54);['門市','銷售淨數','帳面庫存','去化率','完整性'].forEach((t,i)=>draw(t,columns[i]+18,347,23,'#fff'));
  r.rows.forEach((row,i)=>{const y=366+i*65;x.fillStyle=i%2?'#f5f7f8':'#fff';x.fillRect(76,y,1768,65);[row.store,partial(row.sales,row.salesComplete),partial(row.stock,row.stockComplete),percent(row.rate),row.salesComplete&&row.stockComplete?'已覆核':'缺漏／待覆核'].forEach((t,j)=>draw(t,columns[j]+18,y+43,26,j===4&&(!row.salesComplete||!row.stockComplete)?'#925414':'#23343e'));});
  draw('—：未提供、未覆核或分母為零。部分實績不作正式去化；未確認 NP 不認列。',76,1007,22,'#5d6873');
  draw('來源版本：'+active().map(v=>v.id).join('、')+' ｜ 本機報表',76,1045,20,'#5d6873');
  c.toBlob(b=>{if(b)download(b,'北一二B_Apple_九店去化戰報_'+o.end+'_16x9.png');else exportStatus('無法產生 16:9 戰報。','error');},'image/png');
};
$('copySummary').onclick=async()=>{const r=current,o=opts();const s=['【北一二B Apple 庫存與去化】',o.start+' ～ '+o.end+'｜庫存 '+(r.stockDate||'未提供')+(r.crossDate?'（跨日）':''),'銷售 '+partial(r.total.sales,r.total.salesComplete)+' 台｜庫存 '+partial(r.total.stock,r.total.stockComplete)+' 台｜去化 '+percent(r.total.rate),...r.rows.map(x=>x.store+'：售 '+partial(x.sales,x.salesComplete)+'／庫存 '+partial(x.stock,x.stockComplete)+'／去化 '+percent(x.rate)),'—／部分：缺報或尚未覆核，不視為零。'].join('\n');try{await navigator.clipboard.writeText(s);exportStatus('已複製群組摘要。','success');}catch{download(new Blob([s],{type:'text/plain;charset=utf-8'}),fileBase()+'_摘要.txt');exportStatus('無法直接複製，已下載摘要文字檔。');}};
$('saveSnapshot').onclick=()=>download(new Blob([JSON.stringify({schema:'north12b-product-stock-v1',versions})],{type:'application/json'}),'北一二B_Apple_本機版本備份_'+today()+'.json');
function verifyBackup(data){
  if(data?.schema!=='north12b-product-stock-v1'||!Array.isArray(data.versions)||data.versions.length>500)throw Error('備份格式不符。');
  const allowedCh=['AQ','RT','POS','待確認NP','未分渠道'];
  return data.versions.map(v=>{
    if(!['sales','stock'].includes(v.type)||!Array.isArray(v.rows)||v.rows.length>150000)throw Error('備份版本資料不符。');
    const rows=v.rows.map(r=>{if(!C.stores.includes(r.store)||B.normalizeDate(r.date)!==r.date||C.qty(r.quantity)===null||(v.type==='stock'&&r.quantity<0))throw Error('備份含無效店日或數量。');
      const product=r.product==null?null:C.sku(r.product.raw,r.product.capacity==='未提供'?'':r.product.capacity,r.product.color==='未提供'?'':r.product.color,'Apple');
      if(r.product&&!product)throw Error('備份內商品規格不符。');
      const out={store:r.store,date:r.date,quantity:Number(r.quantity),product,key:C.keyFor(product)};
      if(v.type==='sales'){if(!allowedCh.includes(r.channel))throw Error('銷售渠道不符。');out.channel=r.channel;}
      else{for(const k of ['onHand','transit','reserved']){out[k]=r[k]===null?null:C.qty(r[k]);if(out[k]!==null&&out[k]<0)throw Error('庫存欄位不符。');}const p=[out.onHand,out.transit,out.reserved];if(p.every(x=>x!==null)&&p.reduce((a,b)=>a+b,0)!==out.quantity)throw Error('庫存加總不一致。');}
      return out;});
    return {id:'V'+String(++counter).padStart(3,'0'),type:v.type,fileName:sourceName(v.fileName),sheetName:sourceName(v.sheetName),importedAt:String(v.importedAt??'').slice(0,100),rows,active:v.active===true,complete:false,invalid:Number(v.invalid)||0,warnings:['從本機版本備份還原，須重新覆核完整性。',...(Array.isArray(v.warnings)?v.warnings.map(s=>String(s).slice(0,250)):[])]};
  });
}
$('restoreSnapshot').onchange=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;const run=generation;try{if(file.size>50*1024*1024)throw Error('備份檔超過 50 MB。');const data=verifyBackup(JSON.parse(await file.text()));if(run!==generation)return;versions.push(...data);status('已還原 '+data.length+' 個版本，請重新覆核完整性。','success');renderAll(true);}catch(err){status('備份還原失敗：'+err.message,'error');}};
function clear(){generation++;versions=[];counter=0;current=null;daySelection='';dailyReports=[];$('salesFile').value=$('stockFile').value=$('restoreSnapshot').value='';status('本次畫面資料已清除。');renderAll();}
$('clearData').onclick=()=>{if(versions.length&&!confirm('將清除本次記憶體內的報表版本。若需要留存，請先下載備份；是否繼續？'))return;clear();};
window.addEventListener('portal-before-logout',clear);
window.PortalLogout?.registerMemoryRevoker(()=>{clear();return Promise.resolve(true);});
for(const s of C.stores)$('store').add(new Option(s,s));$('manualStockDate').value=today();$('endDate').value=today();setPeriod();renderAll();
})();
