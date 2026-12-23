(function(){
  'use strict';
  const C=window.North12OfficerCore,T=window.North12Trends,R=window.North12TrendReport,V=window.North12TrendView;
  const $=id=>document.getElementById(id), esc=C.safe, offline=$('report-snapshot'), legacy=$('officer-data');
  const battleRegion=new URLSearchParams(window.location.search).get('view')==='kpi-b'?'北一二B':null;
  function labelBattleReport(){
    document.querySelector('header small').textContent='北一二B ／ KPI 戰情';
    $('overviewTitle').textContent='北一二B與門市總覽';
    document.title='北一二B｜KPI 戰情・締結率';
  }
  if(battleRegion){
    labelBattleReport();
    $('status').textContent='請選取本機 AQ／RT 原報，查看北一二B與各店表現。';
    $('export').textContent='匯出所選範圍 HTML';
    $('clear').textContent='清除本機資料';
  }
  const importSession = battleRegion && !offline ? window.North12OfficerSession?.open() : null;
  const initialStatus = $('status').textContent;
  const localReport = importSession ? import('./battle-local-reports.mjs?v=20261129-local-reports')
    .then(({openLocalReport,verifiedBattleProof})=>openLocalReport('conversion',()=>verifiedBattleProof('panel-conversion')))
    .catch(()=>null) : null;
  let history=new Map(),sessionBatch='',model=null,scope=T.ALL,generation=0,packet=null,compact=false;
  let options={ch:'rt',base:'office',kind:'actual',period:'mom',heatMetric:'rate',tierSource:'store',threshold:30};
  let selectedTrendStores=null;
  let trendMonth=T.first(T.taipeiDay()),feedback=null;
  function trendData(m){
    const region=battleRegion||m.comparisons[0].region||(C.REGIONS.includes(m.scope)?m.scope:'北一二B');
    return R.actualTrend(history,trendMonth,m.end,region,m.comparisons[0].region?[m.scope]:null);
  }
  function drawPlans(){
    if(!model)return;
    $('plansBody').innerHTML=V.plans(model,feedback?.rows(model)??null);
    feedback?.report(model,history);
  }
  const option=(v,label=v)=>'<option value="'+esc(v)+'">'+esc(label)+'</option>';
  const parts=()=>[...history.values()].filter(p=>p.region!==T.OFFICE&&(!battleRegion||p.region===battleRegion));
  function populate(){
    const active=parts(),latest=active.map(p=>p.cutoff).sort().at(-1);
    const months=T.unique(active.map(p=>p.period_start)).sort().reverse();
    $('month').innerHTML=months.map(m=>option(m,m.slice(0,7))).join('');
    $('month').value=T.first(latest);
    const trendMonths=T.unique([T.first(T.taipeiDay()),...months]).sort().reverse();
    $('trendMonth').innerHTML=trendMonths.map(m=>option(m,m.slice(0,7))).join('')+option('all','全部');
    if(!trendMonths.includes(trendMonth)&&trendMonth!=='all')trendMonth=trendMonths[0];
    $('trendMonth').value=trendMonth;
    changeMonth();
  }
  function changeMonth(){
    const m=$('month').value,inputs=parts().filter(p=>p.period_start===m),end=inputs.map(p=>p.cutoff).sort().at(-1);
    $('end').min=m;$('end').max=end;$('end').value=end;
    $('region').innerHTML=battleRegion?option(battleRegion):option(T.ALL)+C.REGIONS.map(r=>option(r)).join('');
    $('region').disabled=!!battleRegion;
    populateStores();refresh();
  }
  function populateStores(){
    const region=$('region').value,stores=parts().filter(p=>p.period_start===$('month').value&&(region===T.ALL||region===p.region)).flatMap(p=>p.stores);
    $('store').innerHTML=option('all','全部門市')+stores.map(s=>option(s.id,s.region+'／'+s.short)).join('');
  }
  function refresh(){
    if(packet){model=packet.models.find(m=>m.scope===scope)||packet.models[0];}
    else{
      scope=$('store').value==='all'?$('region').value:$('store').value;
      model=R.build(history,$('end').value,scope,$('monthMode').value==='whole');
      $('monthMode').options[1].disabled=!model.full;
      if(!model.full)$('monthMode').value='same';
    }
    draw();
  }
  function draw(){
    if(!model)return;
    $('view').hidden=false;
    const m=model;
    document.querySelectorAll('[data-channel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.channel===options.ch)));
    $('channel').value=options.ch;
    $('trendMonth').disabled=!!packet;
    $('base').options[0].textContent=m.office?m.office.name+'（處級）':'處級基準未提供';
    const [overview,summary]=V.summary(m,options.ch,options.base);$('overview').innerHTML=overview;$('summary').innerHTML=summary;
    const trendModel=packet?m:{...m,actualTrend:trendData(m)};
    const [legend,chart]=V.trend(trendModel,options);$('legend').innerHTML=legend;$('chart').innerHTML=chart;
    drawStoreTrend(trendModel);
    $('comparison').innerHTML=V.comparison(m,options);$('tierBody').innerHTML=V.tier(m,options);
    $('advice').innerHTML=V.advice(m,options);drawPlans();
    $('plans').querySelector('h2').textContent=['twm','tst'].includes(options.ch)?'未締結專案 TOP 5 與門市轉推建議（RT 合併來源）':'未締結專案 TOP 5 與門市轉推建議';
    const ledger=m.sources.map(s=>[s.region,s.name,s.start+' ～ '+s.end,s.stores.length+' 店・'+s.grain,s.hash]);
    $('sourceBody').innerHTML=V.table(['區域','來源檔名','有效期間','涵蓋','SHA-256'],ledger)+
      V.p((m.provenance||[]).join(' ／ '))+V.p('有效批次 '+sessionBatch+'。期間比較使用 '+m.historicalSources.join('、')+'。')+
      m.sources.map(s=>V.p(s.region+' ｜ '+s.stores.join('、')+' ｜ '+['tiers','observation','plans'].map((key,i)=>['店級 Tier','區級 Tier','原方案'][i]+' '+(s.coverage[key]?'已載入':s.issues?.[key]||'未提供')).join(' ／ '))).join('')+
      V.p(m.office?'處級涵蓋 '+m.office.name+'，共 '+m.office.stores+' 店，'+m.office.regions.join('、')+'。來源 '+m.office.source+'，截至 '+m.office.cutoff+'。':'處級基準未提供。'+T.unique(m.sources.map(s=>s.officeIssue).filter(Boolean)).join('、'))+
      V.p('北一二部已提供 '+m.available.join('、')+'。店數依來源名冊，未列報且無歷史名冊的門市無法辨識。');
    if($('export'))$('export').disabled=false;
    if(!document.body.classList.contains('import-error'))$('status').textContent=(packet||legacy?'離線快照　':'有效批次　')+sessionBatch+' ｜ '+m.sources.map(s=>s.name).filter((v,i,a)=>a.indexOf(v)===i).join('、')+' ｜ 統計截至 '+m.end+
      (!m.whole&&m.sources.some(s=>s.longerPriorMonth&&s.end===m.end)?' ｜ 原報提供上月整月合計，可切換「整月 MoM」查看。':'');
  }
  function drawStoreTrend(m){
    const stores=m.actualTrend?.stores||[];
    const choices=$('storeTrendChoice');choices.replaceChildren();
    const ids=stores.map(s=>s.id);
    if(!selectedTrendStores)selectedTrendStores=new Set(ids);
    if(ids.length){
      const all=document.createElement('button');all.type='button';all.textContent='顯示全部';all.onclick=()=>{selectedTrendStores=new Set(ids);drawStoreTrend(m);};choices.append(all);
      for(const store of stores){const label=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=selectedTrendStores.has(store.id);box.onchange=()=>{if(box.checked)selectedTrendStores.add(store.id);else selectedTrendStores.delete(store.id);$('storeTrend').innerHTML=V.storeTrend(m,options,selectedTrendStores);};label.append(box,document.createTextNode(store.label));choices.append(label);}
    }
    $('storeTrend').innerHTML=V.storeTrend(m,options,selectedTrendStores);
  }
  function changeChannel(value){
    options.ch=value;
    options.tierSource=value==='twm'?'TWM':value==='tst'?'TST':'store';
    $('tierSource').value=options.tierSource;draw();
  }
  document.querySelectorAll('[data-channel]').forEach(b=>b.onclick=()=>changeChannel(b.dataset.channel));
  const controls={channel:'ch',base:'base',metric:'kind',period:'period',heatMetric:'heatMetric',threshold:'threshold',tierSource:'tierSource'};
  for(const [id,key] of Object.entries(controls))$(id).onchange=()=>{
    const val=$(id).value;
    if(id==='threshold'&&(!Number.isSafeInteger(+val)||+val<1||+val>100000)){$(id).value=options.threshold;return;}
    if(id==='channel'){changeChannel(val);return;}
    options[key]=id==='threshold'?+val:val;draw();
  };
  $('trendMonth').onchange=()=>{trendMonth=$('trendMonth').value;draw();};
  $('month').onchange=changeMonth;
  $('region').onchange=()=>{
    if(packet){scope=$('region').value;configureOfflineStores();refresh();return;}
    selectedTrendStores=null;populateStores();refresh();
  };
  $('store').onchange=()=>{selectedTrendStores=null;if(packet)scope=$('store').value==='all'?$('region').value:$('store').value;refresh();};
  $('monthMode').onchange=refresh;
  $('end').onchange=()=>{
    if(!$('end').value||!$('end').validity.valid){$('end').value=model.end;return;}refresh();
  };
  function configureOfflineStores(){
    const parent=$('region').value;
    const stores=packet.models.filter(m=>m.comparisons[0].region&&(parent===T.ALL||m.comparisons[0].region===parent));
    const hasRegion=packet.models.some(m=>m.scope===parent);
    $('store').innerHTML=(hasRegion?option('all','全部門市'):'')+stores.map(m=>option(m.scope,m.comparisons[0].region+'／'+m.label)).join('');
    $('store').value=stores.some(m=>m.scope===scope)?scope:hasRegion?'all':stores[0]?.scope||'';
  }
  function loadPacket(value){
    if(value.schema!=='north12-trend-snapshot/v1'||!value.models?.length)throw Error('離線版本格式不符');
    if(value.entry==='kpi-b')labelBattleReport();
    packet=value;scope=packet.models[0].scope;model=packet.models[0];options={...options,...packet.options};sessionBatch=packet.batch;
    $('month').innerHTML=option(model.month,model.month.slice(0,7));$('month').disabled=true;
    trendMonth=value.trendMonth||model.month;
    $('trendMonth').innerHTML=option(trendMonth,trendMonth==='all'?'全部':trendMonth.slice(0,7));
    $('trendMonth').disabled=true;
    $('end').value=model.end;$('end').disabled=true;
    $('monthMode').value=model.whole?'whole':'same';$('monthMode').disabled=true;
    const regions=T.unique(packet.models.map(m=>m.comparisons[0].region||m.scope));
    $('region').innerHTML=regions.map(value=>option(value)).join('');
    $('region').value=model.comparisons[0].region||model.scope;
    $('region').disabled=regions.length===1;
    configureOfflineStores();
    $('store').disabled=$('store').options.length===1;
    $('source').open=!!packet.sourceOpen;
    for(const [id,key] of Object.entries(controls))$(id).value=options[key];draw();
  }
  async function parseFile(file){
    if(!/\.xls[xm]$/i.test(file.name)||!file.size||file.size>40*1024*1024)throw Error('需為 40 MB 以內的 XLSX／XLSM');
    const bytes=await file.arrayBuffer(),hash=await crypto.subtle.digest('SHA-256',bytes);
    const sha256=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
    const wanted=new Set(['部區月累計','AQ締結率','RT每日','RT締結率','樞紐',...window.ReadonlyRenewalDetail.SHEETS]);
    const names=XLSX.read(bytes,{type:'array',bookSheets:true}).SheetNames.filter(s=>wanted.has(s.normalize('NFKC').replace(/[\s\u200B-\u200D\u2060]+/g,'')));
    const w=XLSX.read(bytes,{type:'array',bookVBA:false,sheets:names});
    const data=C.parseWorkbook(w,XLSX,{sha256,source_name:file.name,source_bytes:file.size});
    if(!data.monthlyTotals)try{data.office=window.North12OfficeSource.read(w,XLSX,data);}catch(e){data.officeIssue=e.message;}
    return data;
  }
  const isCurrent = token => token === generation && (!importSession || importSession.valid());
  async function prepareImport(earlier, loaded) {
    const next=T.apply(earlier,loaded);
    const ids=T.unique([...next.values()].map(p=>p.period_start+'|'+p.region+'|'+Object.values(p.tierSnapshots||{}).map(s=>s.sha256).sort().join(','))).sort().join('\n');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ids));
    const batch=Array.from(new Uint8Array(digest).slice(0,6),v=>v.toString(16).padStart(2,'0')).join('');
    return {batch,history:[...next]};
  }
  function showImport(value) {
    history=new Map(value.history);sessionBatch=value.batch;
    document.body.classList.remove('import-error');populate();
  }
  function resetImport(status) {
    history=new Map();sessionBatch='';model=null;$('view').hidden=true;$('export').disabled=true;
    for(const id of ['overview','summary','sourceBody','chart','storeTrend','storeTrendChoice','comparison','tierBody','plansBody','advice','legend','region','store','month'])$(id).replaceChildren();
    document.body.classList.remove('import-error');$('status').textContent=status;
  }
  async function restoreImport() {
    const token = ++generation;
    $('files').disabled = true;
    resetImport('正在還原本機締結率資料…');
    try {
      const report = await localReport;
      if (!isCurrent(token)) return;
      $('retentionNote').textContent=report
        ? '已核對資料保留在此瀏覽器。同一帳號重新登入 KPI 戰情後，可直接查看上次匯入。'
        : '目前的登入可跨頁讀回。若要跨次登入保留，請重新登入後匯入原報。';
      const stored = await report?.read().catch(()=>({unreadable:true}));
      const previous = !stored?.value && !stored?.cleared ? await importSession.read() : null;
      if (!isCurrent(token)) return;
      const saved = stored?.value || previous;
      if (saved && /^[a-f\d]{12}$/.test(saved.batch) && new Map(saved.history).size) {
        showImport(saved);
      } else if (stored?.unreadable) {
        $('status').textContent='上次的本機締結率資料無法讀取，請重新選取原報。';
      } else {
        $('status').textContent=report ? '此瀏覽器尚無這個帳號的締結率報表。'+initialStatus : initialStatus;
      }
    } catch {
      if (isCurrent(token)) resetImport('無法還原本機締結率資料，請重新選取原報。');
    } finally {
      if (token === generation) $('files').disabled = false;
    }
  }
  if($('files'))$('files').onchange=async event=>{
    const files=Array.from(event.target.files);event.target.value='';if(!files.length)return;
    const token=++generation,loaded=[];let filename='';
    $('status').textContent='正在本機核對 '+files.length+' 份原報…';
    try{
      for(const file of files){filename=file.name;loaded.push(await parseFile(file));if(!isCurrent(token))return;}
      if(battleRegion&&!loaded.some(d=>d.stores.some(s=>s.region===battleRegion)))throw Error('選取的來源缺少北一二B門市');
      const report = await localReport;
      if(!isCurrent(token))return;
      let saved, retained=true;
      $('files').disabled = true;
      try {
        if (report) {
          const result = await report.update(({value,cleared})=>prepareImport(value || cleared ? new Map(value?.history) : history,loaded),()=>isCurrent(token));
          if (!result) return;
          ({value:saved,retained}=result);
        } else {
          saved=await prepareImport(history,loaded);
          if (importSession && isCurrent(token)) {
            try { await importSession.save(new Map(saved.history),saved.batch,()=>isCurrent(token)); }
            catch { retained=false; }
          }
        }
      } finally {
        if (token === generation) $('files').disabled = false;
      }
      if(!isCurrent(token))return;
      showImport(saved);
      if (!retained) $('status').textContent += ' ｜ 瀏覽器無法保留本次匯入，離頁前可先匯出 HTML。';
    }catch(error){
      if(!isCurrent(token))return;document.body.classList.add('import-error');
      $('status').textContent=filename+' 匯入失敗：'+error.message+'。'+(model?'沿用批次 '+sessionBatch+'，目前檢視截至 '+model.end:'目前尚無有效資料。');
    }
  };
  if($('clear'))$('clear').onclick=async()=>{
    const token = ++generation;
    resetImport('本機締結率資料已清除。');
    $('files').disabled = true;
    try {
      const report = await localReport;
      if (isCurrent(token)) await Promise.all([report?.clear(),importSession?.clear()]);
    } catch {
      if (isCurrent(token)) $('status').textContent='已清除畫面，但無法清除瀏覽器內的資料。';
    } finally {
      if (token === generation) $('files').disabled = false;
    }
  };
  if($('export'))$('export').onclick=()=>{
    if(!model||!isCurrent(generation))return;
    try{
      const models=[model,...model.comparisons.filter(r=>r.id!==model.scope&&r.summary.stores).map(r=>R.build(history,model.end,r.id,model.whole))];
      const value={schema:'north12-trend-snapshot/v1',entry:battleRegion?'kpi-b':'department',batch:sessionBatch,models:models.map(m=>({...m,actualTrend:trendData(m)})),options,trendMonth,sourceOpen:$('source').open};
      window.OfflineHtml.download(C.snapshotHtml(value,window.North12OfficerExportAssets),(battleRegion?'KPI戰情_':'北一二部_')+model.label+'_'+model.end+'.html');
    }catch(e){$('status').textContent='匯出失敗：'+e.message;}
  };
  if(offline)loadPacket(JSON.parse(offline.textContent));
  if(legacy){const d=C.validate(JSON.parse(legacy.textContent));history=T.apply(new Map(),[d]);sessionBatch=d.sha256.slice(0,12);populate();}
  if (importSession) {
    feedback=window.North12RenewalFeedback?.mount({
      send:(...args)=>window.parent.DashboardB.renewalFeedback(...args),
      valid:()=>importSession.valid(),change:drawPlans,
    });
    window.addEventListener('pagehide', event => {
      generation++;
      if (event.persisted) resetImport(initialStatus);
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) void restoreImport();
    });
    void restoreImport();
  }
  if(window.parent!==window && (location.hash==='#summary'||battleRegion)){
    compact=!battleRegion;document.body.classList.add('embedded');document.body.classList.toggle('compact',compact);
    window.North12ReportDisplay=expanded=>{compact=!expanded;document.body.classList.toggle('compact',compact);};
    new ResizeObserver(()=>{window.frameElement?.setAttribute('height',String(document.querySelector('main').offsetHeight+10));}).observe(document.querySelector('main'));
  }
})();
