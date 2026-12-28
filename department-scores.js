(function () {
  'use strict';
  const V=window.DepartmentScoreVersion, C=window.DepartmentScoresCore, $=id=>document.getElementById(id);
  if (!$('scoreFile')) return;
  const URL='https://script.google.com/macros/s/AKfycbxqBtW2yQw_u4qqJ9Knz6CK34hAiunaa6lIQu4pMa8Ff2voJZCWKEh8MXTJ6qAoGTax/exec';
  const KEY='bei12b_patrol_session_token_v2';
  const ACCESS_DENIAL_CODES=new Set([
    'AUTH_TOKEN_MISSING','AUTH_TOKEN_INVALID','AUTH_SESSION_NOT_FOUND','AUTH_SESSION_EXPIRED',
    'AUTH_SESSION_REVOKED','AUTH_DEPLOYMENT_MISMATCH','AUTH_CREDENTIAL_INVALID',
    'SCORES_OWNER_DOMAIN_UNVERIFIED','SCORES_PROTECTED_FOLDER','SCORES_FOLDER_NOT_PRIVATE','SCORES_REVISION_OUTSIDE_PRIVATE_DOMAIN'
  ]);
  let snapshot=null,pending=null,restore=null,busy=false,verifiedToken='',loaded=false,locked=false,readFlight=null,readEpoch=0,readGeneration=0,needsValidation=false;
  const reads=window.SessionReadManager.create({namespace:'department-scores',
    getSession:()=>({identity:sessionStorage.getItem(KEY),expiresAt:window.DepartmentReadDeadline?.()||window.SessionReadManager.tokenDeadline(sessionStorage.getItem(KEY))}),
    isAuthorized:()=>!locked&&!$('workspace').hidden&&!window.PortalLogout?.isLocked(),onExpired:()=>lock(),
    onMetric:detail=>window.dispatchEvent(new CustomEvent('department-read-metric',{detail}))});
  window.DepartmentScoresWorkState=()=>({busy,unsaved:Boolean(pending||restore||$('scoreFile').files?.length)});
  const escape=v=>String(v==null?'':v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const number=(v,places=2)=>v==null?'缺資料':Number(v).toLocaleString('zh-TW',{maximumFractionDigits:places});
  const msg=(v,error=false)=>{for(const id of ['scoreMessage','scoreUpdateMessage']){const e=$(id);if(e){e.textContent=v;e.className='message'+(error?' error':'');}}};
  const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
  const monthHash=m=>digest(new TextEncoder().encode(C.canonical(m)));
  function presentationAuthorized(){
    if(!(loaded&&snapshot&&!readFlight&&!busy&&!needsValidation&&!locked&&!$('workspace').hidden&&verifiedToken&&sessionStorage.getItem(KEY)===verifiedToken&&!window.PortalLogout?.isLocked()))return false;
    // Only the server-verified loaded session is eligible; decode its expiry at every boundary.
    try{const part=verifiedToken.split('.')[0].replace(/-/g,'+').replace(/_/g,'/'),claims=JSON.parse(atob(part));return Number.isFinite(claims.exp)&&Date.now()<claims.exp*1000;}catch{return false;}
  }
  const presentationExporter=window.DepartmentStorePresentationBrowser?.createExporter({
    getBrief:()=>C.brief(selectedMonths(),filters()),
    isAuthorized:presentationAuthorized,
    onStatus:v=>msg(v)
  });
  function clearPrivateData() {
    readEpoch+=1;readGeneration++;reads.clear();needsValidation=false;readFlight=null;
    presentationExporter?.invalidate();
    snapshot=null;pending=null;restore=null;loaded=false;
    setBusy(false);
    $('scoreDashboard').hidden=true;$('scorePreview').hidden=true;$('scoreRestorePreview').hidden=true;
    for(const id of ['scorePerfectBody','scoreSummary','scoreRegions','scoreTrend','scoreTrendScope','scoreRegionRanking','scoreBody','scoreDetail','scoreHistory','scoreDiff','scoreRestoreDiff','scoreRestoreMeta','scorePreviewMeta','scoreMonthChoices','scoreErrors','scoreSourceMeta','scorePeriodStatus','scoreHead','scoreWarnings','scoreUpdateMessage','scoreUploadVersions'])$(id).replaceChildren();$('scoreFile').value='';$('scorePassword').value='';
  }
  function lock(message) {
    clearPrivateData();verifiedToken='';locked=true;
    sessionStorage.removeItem(KEY);
    $('workspace').hidden=true;$('authPanel').hidden=false;$('securityBadge').textContent='請重新驗證';$('authMessage').textContent=message||'督導驗證已到期，請重新登入。';
    msg('請重新驗證督導權限。',true);
  }
  function accessDenied(result) {
    if(!result||typeof result!=='object')return false;
    // Use explicit server denial fields; ordinary transport and diagnostic errors retain the session.
    if(['unauthorized','forbidden','denied'].includes(String(result.status||'').trim().toLowerCase()))return true;
    return [result.code,result.reason,result.authReason,result.auth?.reason,result.message].some(value=>typeof value==='string'&&(ACCESS_DENIAL_CODES.has(value.trim().toUpperCase())||value.trim().toLowerCase()==='unauthorized'));
  }
  async function request(action,body,signal) {
    const token=sessionStorage.getItem(KEY);
    if(!token||$('workspace').hidden)throw new Error('請先完成督導驗證');
    const authOnly=action==='ptauth';
    const readonly=authOnly||['department_scores_read','department_scores_history_read'].includes(action);
    // Give the first six-month read time to finish, while bounding all retries together.
    const count=readonly?3:1,deadline=Date.now()+(readonly?75000:25000);let failure;
    for(let attempt=0;attempt<count;attempt++){
      if(signal?.aborted)throw new DOMException('驗證已取消','AbortError');
      const remaining=deadline-Date.now();if(remaining<=0)break;
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.min(authOnly?20000:readonly?45000:25000,remaining));
      const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});
      try{
        if(action==='department_scores_read')msg(`正在讀取已保存成績…${attempt?'服務暫時無回應，正在重試（'+(attempt+1)+'/3）。':'首次讀取包含歷史月份，請稍候。'}`);
        const requestURL=new window.URL(URL);requestURL.searchParams.set('_request',crypto.randomUUID());
        const response=await fetch(requestURL.href,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,token,...body}),cache:'no-store',credentials:'omit',redirect:'follow',signal:controller.signal});
        const result=await (response.ok?response.json():response.json().catch(()=>null));
        if(signal?.aborted)throw new DOMException('驗證已取消','AbortError');
        if(sessionStorage.getItem(KEY)!==token||$('workspace').hidden)throw new Error('驗證已變更，請重新載入成績');
        if(result?.status!=='ok'&&accessDenied(result))lock();
        if(!response.ok){const e=new Error(`成績服務 HTTP ${response.status}`);e.httpStatus=response.status;throw e;}
        if(result.status!=='ok'){
          if(readonly&&result.message==='unknown patrol action'){const e=new Error('成績服務回應未對應此次讀取');e.routeResponseMismatch=true;throw e;}
          throw new Error(result.message||result.code||'成績服務回傳失敗');
        }
        if(authOnly?result.token!==token:result.contract!==C.CONTRACT)throw new Error(authOnly?'登入狀態已變更，請重新登入。':'成績服務尚未部署此版本，請保留原檔');
        if(sessionStorage.getItem(KEY)!==token||$('workspace').hidden)throw new Error('驗證已變更，請重新載入成績');
        return result;
      }catch(e){failure=e;if(signal?.aborted||!readonly||!([404,429,500,502,503,504].includes(e.httpStatus)||e.routeResponseMismatch||['AbortError','TypeError'].includes(e.name))||attempt===count-1||deadline-Date.now()<=800*(attempt+1)||sessionStorage.getItem(KEY)!==token||$('workspace').hidden)break;await new Promise(resolve=>setTimeout(resolve,800*(attempt+1)));}
      finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
    }
    if(signal?.aborted)throw new DOMException('驗證已取消','AbortError');
    if(readonly&&failure?.name==='AbortError')throw new Error(authOnly?'督導驗證逾時，請重新登入。':'保存成績讀取逾時，已停止等待。請按「重新讀取保存版本」重試，無需重新選檔。');
    throw failure;
  }
  function setBusy(value,resume=true){busy=value;for(const id of ['scoreImport','scorePublish','scoreRefresh','scoreRestore','scoreHistoryPreview'])$(id).disabled=value;updatePublish();if(resume&&!value&&needsValidation&&!readFlight&&!document.hidden&&!$('storePanel').hidden&&!$('workspace').hidden)queueMicrotask(()=>load({refresh:true,verify:true}));}
  function selectedKeys(){return Array.from(document.querySelectorAll('[data-score-month]:checked')).map(e=>e.value);}
  function updatePublish(){ $('scorePublish').disabled=busy||!pending||!loaded||!selectedKeys().length||!$('scoreConfirm').checked; $('scoreRestore').disabled=busy||!restore||!$('scoreRestoreConfirm').checked; }
  async function read({refresh=false,full=false,verifiedReturn=false}={}) {
    presentationExporter?.invalidate();
    if(!loaded)$('scoreDashboard').hidden=true;
    const result=await reads.read('scores',{refresh,full,
      fetch:({knownVersion,signal})=>request('department_scores_read',{knownVersion},signal),
      version:r=>r.readVersion??r.generation,
      validate:r=>{if(!Array.isArray(r.months)||!Number.isInteger(r.generation))throw new Error('持久成績資料格式不完整');return {...r,months:r.months.map(slot=>({...slot,month:C.validateMonth(slot.month)}))};}});
    const unchanged=snapshot===result;snapshot=result;loaded=true;if(verifiedReturn)needsValidation=false;
    if(!unchanged){initializeFilters();render();}else{$('scoreDashboard').hidden=!snapshot.available;if(pending)$('scorePreview').hidden=false;if(restore)$('scoreRestorePreview').hidden=false;}
    if(needsValidation)$('scoreDashboard').hidden=true;return result;
  }
  function suspend(cancel=false){needsValidation=true;if(cancel&&readFlight){readGeneration++;reads.cancel('scores');setBusy(false);readFlight=null;}presentationExporter?.invalidate();$('scoreDashboard').hidden=true;$('scorePreview').hidden=true;$('scoreRestorePreview').hidden=true;}
  function load({refresh=false,verify=false}={}){
    if(readFlight)return readFlight.promise;if(busy)return Promise.resolve();
    const epoch=readEpoch,generation=readGeneration,flight={};readFlight=flight;setBusy(true);msg(verify?'正在核對權限與成績版本…':'正在讀取已保存成績…');
    flight.promise=(async()=>{try{const beforeVersion=snapshot?.readVersion??snapshot?.generation;await read({refresh,verifiedReturn:true});if(epoch!==readEpoch||generation!==readGeneration)return;if(!verify||beforeVersion!==(snapshot.readVersion??snapshot.generation)){pending=null;restore=null;$('scorePreview').hidden=true;$('scoreRestorePreview').hidden=true;}msg(snapshot.available?'已讀取私有保存版本；更新資料時才需要選檔。':'尚未初始化成績。請選原檔、預覽並確認保存。');return snapshot;}catch(e){if(epoch!==readEpoch||generation!==readGeneration||e.code==='SESSION_READ_CANCELLED')return;reads.invalidate('scores');if(snapshot&&verifiedToken===sessionStorage.getItem(KEY)&&!locked&&!$('workspace').hidden){loaded=true;needsValidation=false;msg('本次更新失敗，仍顯示上次載入資料。'+e.message+'；需要更新時請手動重新讀取。',true);}else{loaded=false;suspend();msg(e.message+'；請重新讀取以核對權限與版本。',true);}}finally{if(readFlight===flight){readFlight=null;setBusy(false,false);}}})();return flight.promise;
  }
  window.DepartmentScoresReadSession={suspend,revalidate:()=>{observeAuth();if(busy&&!readFlight){const epoch=readEpoch;return request('ptauth').catch(e=>{if(epoch===readEpoch){suspend();msg(e.message+'；請重新核對權限。',true);}});}return load({refresh:true,verify:true});},activate:()=>{observeAuth();return needsValidation?load({refresh:true,verify:true}):Promise.resolve();},clear:clearPrivateData};
  window.DepartmentScoresReadonlySource=function(loadMissing=false){
    if(loadMissing){observeAuth();return (!loaded&&!busy?load():Promise.resolve()).then(()=>window.DepartmentScoresReadonlySource(false));}
    if(!presentationAuthorized()||busy||readFlight||!snapshot?.available)throw new Error('店務保存版本尚未核對，請先讀取店務成績。');
    return snapshot;
  };
  function selectedMonths(){return snapshot?C.periodMonths(snapshot.months.map(s=>s.month),$('scorePeriod').value):[];}
  function initializeFilters(){
    const months=snapshot.months.map(s=>s.month),old=$('scorePeriod').value,oldRegion=$('scoreRegion').value;
    $('scorePeriod').innerHTML='<option value="half">近半年（以最新資料月為止）</option>'+C.quarterInfo(months).reverse().map(q=>`<option value="quarter:${q.key}">${escape(q.key)}（${q.complete?'完整':'不完整 '+q.present.length+'/3月'}）</option>`).join('')+months.slice().reverse().map(m=>`<option value="${m.monthKey}">${m.monthKey}｜${escape(V.sourceVersionLabel(snapshot.months.find(s=>s.month.monthKey===m.monthKey)?.active?.sourceName))}</option>`).join('');
    if(Array.from($('scorePeriod').options).some(o=>o.value===old))$('scorePeriod').value=old;
    $('scoreRegion').innerHTML='<option value="">A–D 全部</option>'+C.REGIONS.map(r=>`<option value="${r}">${r}</option>`).join('');if(C.REGIONS.includes(oldRegion))$('scoreRegion').value=oldRegion;updateStores();
    $('scoreHistory').innerHTML='<option value="">選擇月份歷史版本</option>'+snapshot.months.flatMap(s=>s.history.slice().reverse().map(v=>`<option value="${escape(s.month.monthKey+'|'+v.revision)}">${escape(s.month.monthKey+'｜'+v.publishedAt+'｜'+v.sourceName)}</option>`)).join('');
  }
  function updateStores(){const previous=$('scoreStore').value,region=$('scoreRegion').value;const stores=[...new Set(selectedMonths().flatMap(m=>m.records.filter(r=>!region||r.region===region).map(r=>r.store)))].sort();$('scoreStore').innerHTML='<option value="">全部店點</option>'+stores.map(s=>`<option value="${escape(s)}">${escape(s)}</option>`).join('');if(stores.includes(previous))$('scoreStore').value=previous;}
  const filters=()=>({region:$('scoreRegion').value,store:$('scoreStore').value});
  const filtered=m=>m.records.filter(r=>(!filters().region||r.region===filters().region)&&(!filters().store||r.store===filters().store));
  function trend(months){
    const points=months.map(m=>({key:m.monthKey,value:C.summarize(filtered(m)).mean}));if(!points.length)return '';
    const low=Math.min(95,...points.filter(p=>p.value!=null).map(p=>Math.floor(p.value)-1)),high=100;
    const x=i=>110+(i*Math.max(1,600/Math.max(1,points.length-1))),y=v=>35+(high-v)*155/(high-low);
    const valid=points.map((p,i)=>p.value==null?null:{...p,x:x(i),y:y(p.value)});
    const lines=valid.slice(1).map((p,i)=>p&&valid[i]?`<line x1="${valid[i].x}" y1="${valid[i].y}" x2="${p.x}" y2="${p.y}" stroke="#ed6600" stroke-width="4"/>`:'').join('');
    return `<svg viewBox="0 0 800 255" role="img" aria-label="各月份門市平均成績，縱軸 ${low} 到100分"><line x1="70" y1="190" x2="755" y2="190" stroke="#c9c2b9"/><text x="12" y="40">100分</text><text x="12" y="190">${low}分</text>${lines}${points.map((p,i)=>`<text x="${x(i)}" y="238" text-anchor="middle">${p.key.slice(5)}月</text>${p.value==null?'':`<circle cx="${x(i)}" cy="${y(p.value)}" r="6" fill="#ed6600"/><text x="${x(i)}" y="${y(p.value)-15}" text-anchor="middle">${number(p.value)}</text>`}`).join('')}</svg>`;
  }
  function renderRegionRanking(){
    // Ranking uses the latest six calendar months of stored history, independently of the period selector.
    const half=C.periodMonths(snapshot.months.map(s=>s.month),'half');
    const keys=half.map(m=>m.monthKey);
    const groups=C.REGIONS.map(region=>{
      const rows=half.flatMap(m=>m.available===false?[]:m.records.filter(r=>r.region===region&&Number.isFinite(r.score)));
      const s=C.summarize(rows);
      return {region,mean:s.mean,count:rows.length,monthly:half.map(m=>m.available===false?null:C.summarize(m.records.filter(r=>r.region===region&&Number.isFinite(r.score))).mean)};
    });
    const ranks=values=>values.map(value=>value==null?null:1+values.filter(other=>other!=null&&other>value+1e-9).length);
    const overall=ranks(groups.map(g=>g.mean));
    const monthly=keys.map((_,i)=>ranks(groups.map(g=>g.monthly[i])));
    const sorted=groups.map((g,i)=>({...g,rank:overall[i],monthRanks:monthly.map(r=>r[i])})).sort((a,b)=>(a.rank??99)-(b.rank??99)||a.region.localeCompare(b.region));
    $('scoreRegionRanking').innerHTML='<table class="score-rank-table"><thead><tr><th>近半年排名</th><th>督導區</th><th>平均 G 成績</th><th>有效店月</th>'+keys.map(k=>'<th>'+escape(k.slice(5))+'月</th>').join('')+'</tr></thead><tbody>'+sorted.map(g=>'<tr><td><strong>'+(g.rank==null?'—':'第 '+g.rank+' 名')+'</strong></td><td>'+escape(g.region)+'</td><td class="number">'+number(g.mean)+'</td><td>'+g.count+'</td>'+g.monthRanks.map((r,i)=>'<td>'+(r==null?'—':'第'+r+'名')+'<small>'+number(g.monthly[i])+'分</small></td>').join('')+'</tr>').join('')+'</tbody></table>';
    const complete=keys.length===6&&half.every(m=>m.available!==false)&&keys.every((k,i)=>i===0||((new Date(k+'-01T00:00:00Z').getUTCFullYear()-new Date(keys[i-1]+'-01T00:00:00Z').getUTCFullYear())*12+new Date(k+'-01T00:00:00Z').getUTCMonth()-new Date(keys[i-1]+'-01T00:00:00Z').getUTCMonth()===1));
    $('scoreRegionRanking').setAttribute('data-complete',String(complete));
  }
  function issueClass(value,kind='defect'){
    if(value==null)return 'score-missing';
    const n=Number(value);if(!Number.isFinite(n))return 'score-missing';
    return (kind==='checkScore'?n<100:n>0)?'score-issue':'';
  }
  function metricTone(v){
    if(v.kind==='rank'||v.kind==='verification')return '';
    if(v.value==null)return 'score-missing';
    if(v.kind==='warning')return Number(v.value)>0?'score-warning':'';
    if(v.kind==='storeCount'&&!/缺失/.test(v.label))return '';
    return issueClass(v.value,v.kind);
  }
  function recordTone(r){return r.defects>0||r.deduction>0||r.metrics.some(v=>metricTone(v)==='score-issue')?'score-has-issue':'';}
  function render(){
    const months=selectedMonths(),rows=months.flatMap(filtered),summary=C.summarize(rows);$('scoreDashboard').hidden=!snapshot.available;
    const through=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit'}).format(new Date());
    $('scoreUploadVersions').textContent='最近月份保存狀態：'+V.recentSourceVersions(snapshot.months,through).map(v=>v.monthKey+' '+v.label+(v.sourceName?'（'+v.sourceName+'）':'')).join(' ｜ ')+'。未上傳不計0分。';
    if(!snapshot.available)return;
    const keys=months.map(m=>m.monthKey);let complete=keys.length===6&&months.every(m=>m.available!==false);
    for(let i=1;i<keys.length;i++){const a=new Date(keys[i-1]+'-01T00:00:00Z'),b=new Date(keys[i]+'-01T00:00:00Z');if((b.getUTCFullYear()-a.getUTCFullYear())*12+b.getUTCMonth()-a.getUTCMonth()!==1)complete=false;}
    const scope=$('scorePeriod').value==='half'?`近半年資料${complete?'完整':'不完整'}（${months.filter(m=>m.available!==false).length}/6月）`:$('scorePeriod').value.startsWith('quarter:')?C.quarterInfo(months).map(q=>`${q.key} ${q.complete?'完整':'不完整 '+q.present.length+'/3月'}`).join('、'):'單月明細';
    $('scorePeriodStatus').textContent=`${keys[0]||'—'}${keys.length>1?' ～ '+keys[keys.length-1]:''}｜${scope}`;
    $('scoreSourceMeta').textContent=`${keys.join('、')}｜${scope}｜保存版本 ${snapshot.generation}｜門市原檔 G 成績，E 缺失與 F 扣分分開`;
    const cards=[['門市平均分',number(summary.mean),`${summary.storeMonths} 店月等權平均`,issueClass(summary.mean,'checkScore')],['原總缺失 E',number(summary.defects),'依原表統計口徑，未含回收',issueClass(summary.defects)],['原扣分 F',number(summary.deduction),'直接讀取原值',issueClass(summary.deduction)],['有扣分店月',number(summary.deductedStores,0),summary.missingDeduction?`${summary.missingDeduction} 店月扣分缺資料`:'依 F > 0 判定',issueClass(summary.deductedStores)]];
    $('scoreSummary').innerHTML=cards.map(([label,value,note,tone])=>`<article class="summary-card ${tone||''}"><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`).join('');
    $('scorePerfectBody').innerHTML=window.DepartmentScoresPerfect.render(snapshot.months.map(s=>s.month),filters());
    const regionRows=months.flatMap(m=>m.records);
    $('scoreRegions').innerHTML=C.REGIONS.map(region=>{const s=C.summarize(regionRows.filter(r=>r.region===region));const active=$('scoreRegion').value===region;return `<button type="button" class="score-region-choice ${active?'is-active':''}" data-score-region="${escape(region)}" aria-pressed="${active}"><span class="score-region-name">${escape(region)}</span><strong class="${issueClass(s.mean,'checkScore')}">${number(s.mean)}</strong><span>門市平均分</span><small class="${issueClass(s.deduction)}">${s.storeMonths} 店月｜原扣分 ${number(s.deduction)}</small></button>`;}).join('');
    $('scoreTrendScope').textContent=($('scoreRegion').value||'A–D 全部')+'｜'+($('scoreStore').value||'全部店點')+'｜'+(keys[0]||'—')+' ～ '+(keys.at(-1)||'—');
    renderRegionRanking();
    $('scoreTrend').innerHTML=trend(months)+'<div class="score-trend-labels">'+months.map(m=>`<div><span>${m.monthKey}</span><strong>${number(C.summarize(filtered(m)).mean)}</strong></div>`).join('')+'</div>';
    const allStores=[...new Set(rows.map(r=>r.store))];
    $('scoreHead').innerHTML=`<tr><th>店點／部區</th>${months.map(m=>`<th>${m.monthKey}</th>`).join('')}<th>門市平均分</th><th>原總缺失 E</th><th>原扣分 F</th><th>部內／全國名次<br>（单月）</th><th>缺失明細</th></tr>`;
    const ranked=months.length===1?C.rank(months[0].records):[];
    $('scoreBody').innerHTML=allStores.map(store=>{const sr=rows.filter(r=>r.store===store),s=C.summarize(sr),latest=sr[sr.length-1],rank=ranked.find(r=>r.store===store);return `<tr class="${sr.some(r=>recordTone(r))?'score-has-issue':''}"><td><strong>${escape(store)}</strong><small>${escape(latest.region)}</small></td>${months.map(m=>{const r=m.records.find(v=>v.store===store);return `<td class="number ${issueClass(r?.score,'checkScore')}">${number(r?.score)}</td>`;}).join('')}<td class="number ${issueClass(s.mean,'checkScore')}">${number(s.mean)}</td><td data-score-field="defects" class="number ${issueClass(s.defects)}">${number(s.defects)}</td><td data-score-field="deduction" class="number ${issueClass(s.deduction)}">${number(s.deduction)}</td><td>${rank?number(rank.departmentRank,0)+'／'+number(rank.nationalRank,0):'—'}</td><td><button class="secondary-button" data-score-detail="${escape(store)}">查看</button></td></tr>`;}).join('');
    $('scoreDetail').replaceChildren();$('scoreDetail').hidden=true;
    const warnings=months.filter(m=>m.available!==false).flatMap(m=>m.warnings),missing=months.filter(m=>m.available===false).map(m=>m.monthKey);$('scoreWarnings').textContent=(missing.length?'未提供月份 '+missing.join('、')+'；缺資料不補零。':'')+(warnings.length?`來源與分項提示 ${warnings.length} 項。點進門市可核對原值；原成績仍保留。`:'原成績均有快取值。沒有改善紀錄，不推定已改善。');
  }
  function detail(store){
    const records=selectedMonths().flatMap(m=>m.records.filter(r=>r.store===store).map(r=>({m,r})));
    $('scoreDetail').hidden=false;
    $('scoreDetail').innerHTML=`<h3>${escape(store)}｜缺失項目與來源</h3><details class="score-item-notes"><summary>項目說明與來源核對</summary><p>下列為原檔項目，沒有個案事件或改善紀錄；頁次、店數與各原表單位分開呈現。</p></details><p class="score-legend"><span class="score-issue">紅色：有缺失／扣分</span><span class="score-warning">橘色：預警不扣分</span><span class="score-missing">橘色框：缺資料</span>　0 代表無缺失；分類不顯示排名。</p>`+records.map(({m,r})=>`<details ${records.length===1?'open':''}><summary>${m.monthKey}｜原成績 ${number(r.score)}｜<span class="${issueClass(r.defects)}">E ${number(r.defects)}</span>｜<span class="${issueClass(r.deduction)}">F ${number(r.deduction)}</span>｜${escape(m.sheetName)}!${r.source.score.cell}</summary><p>來源店名：${escape(r.sourceStore)}。<span class="${issueClass(r.recycleDefects)}">舊機回收缺失：${m.layout==='warning-no-recycle'?'此月未提供（缺資料）':number(r.recycleDefects)}</span>。</p><div class="table-scroll"><table><thead><tr><th>分類</th><th>原項目</th><th>原值／狀態</th><th>單位</th><th>来源儲存格</th></tr></thead><tbody>${r.metrics.filter(v=>!['verification','rank'].includes(v.kind)&&!/排名|名次/.test(v.label)).map(v=>`<tr class="${metricTone(v)}" data-metric-kind="${escape(v.kind)}"><td>${escape(v.group)}</td><td class="score-long">${escape(v.label)}${v.kind==='warning'?'（預警不扣分）':v.kind==='total'?'（原合計）':''}</td><td>${v.value==null?escape(v.status==='blank'?'空白／缺資料':String(v.raw)+'／缺資料'):number(v.value)}</td><td>${escape(v.unit)}</td><td>${escape(m.sheetName+'!'+v.cell)}</td></tr>`).join('')}</tbody></table></div></details>`).join('');
    $('scoreDetail').scrollIntoView({behavior:'auto',block:'start'});
  }
  async function preview(){
    if(busy)return;
    if(!loaded)return msg('請先成功讀取保存版本，才能比較更新。',true);
    const file=$('scoreFile').files?.[0];if(!file)return msg('請先選擇固定格式的店務 XLSX。',true);
    const epoch=readEpoch,token=verifiedToken,password=$('scorePassword').value;$('scorePassword').value='';
    pending=null;restore=null;$('scorePreview').hidden=true;$('scoreRestorePreview').hidden=true;setBusy(true);msg('正在本機讀取快取值與比較差異…');
    try{
      if(!/\.xlsx$/i.test(file.name)||file.size>10*1024*1024)throw new Error('請選擇10 MB以內的原格式 XLSX');
      const original=await file.arrayBuffer(),sourceHash=await digest(original);
      let bytes=original;
      // Encrypted Office files use the OLE container, decrypt locally only.
      const magic=new Uint8Array(original,0,Math.min(original.byteLength,8));
      if(magic.length===8&&[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((v,i)=>magic[i]===v)){
        if(!password)throw new Error('此 Excel 可能有開啟密碼，請輸入密碼後重新預覽。');
        const office=await window.loadWorkbookCrypto();
        if(!office.isEncrypted(original))throw new Error('請使用正式 XLSX 原檔，不支援此舊版 Excel 格式。');
        try{bytes=await office.decrypt(original,{password});}catch{throw new Error('Excel 開啟密碼不正確，請重新輸入或使用未加密副本。');}
      }
      const workbook=XLSX.read(bytes,{type:'array',cellFormula:true});
      if(epoch!==readEpoch||sessionStorage.getItem(KEY)!==token||$('workspace').hidden)return;
      const parsed=V.parseUpload(C,workbook,{year:$('scoreYear').value.trim(),sourceName:file.name});
      pending={...parsed,sourceHash,sourceName:file.name,expectedGeneration:snapshot.generation,requestId:crypto.randomUUID()};
      const items=await Promise.all(parsed.months.map(async m=>{const before=snapshot.months.find(s=>s.month.monthKey===m.monthKey);return {month:m,before,changed:!before||before.active.contentHash!==await monthHash(m),diff:C.diff(before?.month,m)};}));
      if(epoch!==readEpoch||sessionStorage.getItem(KEY)!==token||$('workspace').hidden)return;
      pending.items=items;
      $('scoreConfirm').checked=false;
      $('scorePreviewMeta').textContent=`${file.name}｜可更新 ${items.length} 月｜停止 ${parsed.errors.length} 月｜${parsed.referenceNote||'以月份頁籤為準'}。未選月份及未上傳舊月份均保留。`;
      $('scoreMonthChoices').innerHTML=items.map(i=>`<label><input type="checkbox" data-score-month value="${i.month.monthKey}" ${i.changed?'checked':''}>${i.month.monthKey}｜${escape(V.sourceVersionLabel(file.name))}｜${i.before?(i.changed?'更正版本':'相同資料，略過'):'新增月份'}｜${i.month.records.length}店｜${i.diff.length}欄差異</label>`).join('');
      $('scoreErrors').textContent=parsed.errors.map(e=>e.monthKey+'：'+e.message).concat(parsed.months.flatMap(m=>m.warnings)).join('\n');
      $('scoreDiff').innerHTML=items.map(i=>`<details><summary>${i.month.monthKey}｜平均分 ${number(C.summarize(i.before?.month.records||[]).mean)} → ${number(C.summarize(i.month.records).mean)}｜原缺失 ${number(C.summarize(i.before?.month.records||[]).defects)} → ${number(C.summarize(i.month.records).defects)}｜原扣分 ${number(C.summarize(i.before?.month.records||[]).deduction)} → ${number(C.summarize(i.month.records).deduction)}</summary><div class="table-scroll"><table><thead><tr><th>店點</th><th>變更欄位</th><th>目前</th><th>新版</th></tr></thead><tbody>${i.diff.map(d=>`<tr><td>${escape(d.store)}</td><td class="score-long">${escape(({score:'原成績 G',defects:'原缺失 E',deduction:'原扣分 F',nationalRank:'全國排名 H',region:'部區',sourceStore:'來源店名'}[d.field])||d.field)}</td><td>${escape(d.before??'缺資料')}</td><td>${escape(d.after??'缺資料')}</td></tr>`).join('')}</tbody></table></div></details>`).join('');
      $('scorePreview').hidden=needsValidation;msg(!items.length?'沒有可更新月份：'+parsed.errors.map(e=>e.monthKey+' '+e.message).join('；'):items.some(i=>i.changed)?'預覽完成。核對差異並勾選確認後，才會持久保存。':'檔案內容與已保存月份相同，無需重複保存。',!items.length);
    }catch(e){if(epoch===readEpoch){pending=null;msg(e.message,true);}}finally{if(epoch===readEpoch)setBusy(false);}
  }
  async function publish(){
    if(busy||!pending||!$('scoreConfirm').checked||!selectedKeys().length)return;
    const epoch=readEpoch,keys=selectedKeys(),intended=pending.months.filter(m=>keys.includes(m.monthKey));setBusy(true);msg('正在保存勾選月份並讀回對帳…');
    reads.invalidate('scores');
    try{
      const receipt=await request('department_scores_publish',{contract:C.CONTRACT,confirm:true,requestId:pending.requestId,expectedGeneration:pending.expectedGeneration,selectedMonthKeys:keys,months:intended,sourceName:pending.sourceName,sourceHash:pending.sourceHash});
      await read({refresh:true,full:true});
      if(epoch!==readEpoch)return;
      if(snapshot.generation!==receipt.generation||intended.some(m=>C.canonical(snapshot.months.find(s=>s.month.monthKey===m.monthKey)?.month)!==C.canonical(m)))throw new Error('持久讀回與預覽不一致，請先重新讀取保存版本');
      pending=null;$('scorePreview').hidden=true;$('scoreFile').value='';msg(receipt.deduplicated?'相同資料已去重，保存版本未增加。':'保存及逐項讀回對帳完成；重新登入即可查看。');
    }catch(e){if(epoch===readEpoch){pending=null;$('scorePublish').disabled=true;msg(e.message+'。若回應逾時，請先按「重新讀取保存版本」確認結果，再做新版預覽。',true);}}finally{if(epoch===readEpoch)setBusy(false);}
  }
  async function previewHistory(){
    const value=$('scoreHistory').value;if(!value||busy)return;const epoch=readEpoch;setBusy(true);restore=null;$('scoreRestorePreview').hidden=true;
    try{const [monthKey,revision]=value.split('|'),result=await request('department_scores_history_read',{monthKey,revision});if(epoch!==readEpoch)return;const month=C.validateMonth(result.month),active=snapshot.months.find(s=>s.month.monthKey===monthKey);const changes=C.diff(active.month,month);$('scoreRestoreDiff').innerHTML='<div class="table-scroll"><table><thead><tr><th>店點</th><th>變更欄位</th><th>目前</th><th>歷史版本</th></tr></thead><tbody>'+changes.map(d=>`<tr><td>${escape(d.store)}</td><td class="score-long">${escape(d.field)}</td><td>${escape(d.before??'缺資料')}</td><td>${escape(d.after??'缺資料')}</td></tr>`).join('')+'</tbody></table></div>';restore={month,monthKey,revision,expectedGeneration:result.generation,requestId:crypto.randomUUID()};$('scoreRestoreConfirm').checked=false;$('scoreRestoreMeta').textContent=`${monthKey}｜回復到 ${result.active.publishedAt} ${result.active.sourceName}｜${C.diff(active.month,month).length}欄差異；目前版本保留在歷史。`;$('scoreRestorePreview').hidden=false;msg('已讀取歷史版本，請核對後確認回復。');}catch(e){if(epoch===readEpoch)msg(e.message,true);}finally{if(epoch===readEpoch)setBusy(false);}
  }
  async function restoreHistory(){
    if(!restore||busy||!$('scoreRestoreConfirm').checked)return;const epoch=readEpoch,intended=restore.month;setBusy(true);msg('正在回復並讀回對帳…');
    reads.invalidate('scores');
    try{const receipt=await request('department_scores_restore',{confirm:true,requestId:restore.requestId,expectedGeneration:restore.expectedGeneration,monthKey:restore.monthKey,revision:restore.revision});if(epoch!==readEpoch)return;await read({refresh:true,full:true});if(epoch!==readEpoch)return;if(snapshot.generation!==receipt.generation||C.canonical(snapshot.months.find(s=>s.month.monthKey===intended.monthKey)?.month)!==C.canonical(intended))throw new Error('回復讀回不一致');restore=null;$('scoreRestorePreview').hidden=true;msg('歷史回復與讀回對帳完成。');}catch(e){if(epoch===readEpoch){restore=null;msg(e.message+'；請先重新讀取保存版本。',true);}}finally{if(epoch===readEpoch)setBusy(false);}
  }
  function exportData(json){if(!presentationAuthorized())return msg('請先完成權限與資料版本核對。',true);const months=selectedMonths(),data=C.brief(months,filters());if(json){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=window.URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='北一二部_店務簡報資料.json';a.click();setTimeout(()=>window.URL.revokeObjectURL(url),1000);return;}
    const workbook=XLSX.utils.book_new(),sheet=[['月份','部區','店點','原成績G','原缺失E','原扣分F','全國排名H','原回收缺失','來源工作表','成績儲存格'],...data.records.map(r=>[r.monthKey,r.region,r.store,r.score,r.defects,r.deduction,r.nationalRank,r.recycleDefects,months.find(m=>m.monthKey===r.monthKey).sheetName,r.source.score.cell])];
    XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet(sheet),'門市月成績');XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([['月份','部區','店點','分類','原項目','原值','原值狀態','單位','來源儲存格'],...data.records.flatMap(r=>r.metrics.map(m=>[r.monthKey,r.region,r.store,m.group,m.label,m.value,m.status,m.unit,months.find(v=>v.monthKey===r.monthKey).sheetName+'!'+m.cell]))]),'原缺失項目');XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([['限制'],...data.limitations.map(v=>[v])]),'說明');XLSX.writeFile(workbook,'北一二部_店務成績.xlsx');}
  $('scoreImport').addEventListener('click',preview);$('scorePublish').addEventListener('click',publish);$('scoreRefresh').addEventListener('click',()=>load({refresh:true}));$('scoreConfirm').addEventListener('change',updatePublish);$('scoreMonthChoices').addEventListener('change',updatePublish);
  $('scoreFile').addEventListener('change',()=>{pending=null;$('scorePreview').hidden=true;updatePublish();});$('scoreYear').addEventListener('input',()=>{pending=null;$('scorePreview').hidden=true;updatePublish();});
  $('scorePeriod').addEventListener('change',()=>{presentationExporter?.invalidate();updateStores();render();});$('scoreRegion').addEventListener('change',()=>{presentationExporter?.invalidate();updateStores();render();});$('scoreStore').addEventListener('change',()=>{presentationExporter?.invalidate();render();});
  $('scoreRegions').addEventListener('click',e=>{const target=e.target.closest('[data-score-region]');if(!target)return;const region=target.dataset.scoreRegion;$('scoreRegion').value=$('scoreRegion').value===region?'':region;presentationExporter?.invalidate();updateStores();render();});
  $('scoreBody').addEventListener('click',e=>{const b=e.target.closest('[data-score-detail]');if(b)detail(b.dataset.scoreDetail);});
  $('scoreHistoryPreview').addEventListener('click',previewHistory);$('scoreRestore').addEventListener('click',restoreHistory);$('scoreRestoreConfirm').addEventListener('change',updatePublish);$('scoreHistory').addEventListener('change',()=>{restore=null;$('scoreRestorePreview').hidden=true;updatePublish();});
  $('scoreExport').addEventListener('click',()=>exportData(false));$('scoreBrief').addEventListener('click',()=>exportData(true));
  $('scorePptx')?.addEventListener('click',async()=>{try{if(!presentationExporter)throw new Error('簡報模組未載入');await presentationExporter.downloadPptx();}catch(e){msg(e.message,true);}});
  $('scorePrintPdf')?.addEventListener('click',()=>{try{if(!presentationExporter)throw new Error('簡報模組未載入');presentationExporter.printPdf();}catch(e){msg(e.message,true);}});
  function observeAuth(){
    if(window.PortalLogout?.isLocked()||!$('workspace'))return;
    const token=sessionStorage.getItem(KEY);
    if($('workspace').hidden){
      if(verifiedToken&&!locked){clearPrivateData();verifiedToken='';}
      return;
    }
    if(verifiedToken&&!token){lock();return;}
    if(token&&token!==verifiedToken){clearPrivateData();verifiedToken=token;locked=false;}
    // Gold is the initial tab. Read scores only when the user opens the store panel.
    if(token&&!loaded&&!busy&&!needsValidation&&!$('storePanel').hidden&&!document.hidden)load();
  }
  const authObserver=new MutationObserver(observeAuth);authObserver.observe($('workspace'),{attributes:true,attributeFilter:['hidden']});authObserver.observe($('storePanel'),{attributes:true,attributeFilter:['hidden']});
  // The shared page controller coalesces return events and selects the visible domain.
  window.addEventListener('portal-before-logout',()=>{clearPrivateData();verifiedToken='';locked=true;});
  window.addEventListener('department-session-cleared',()=>lock('驗證已結束，請重新登入。'));
  setInterval(()=>{if(!verifiedToken)return;if(sessionStorage.getItem(KEY)!==verifiedToken)return lock('督導驗證已變更，請重新登入。');try{const part=verifiedToken.split('.')[0].replace(/-/g,'+').replace(/_/g,'/'),claims=JSON.parse(atob(part));if(Number.isFinite(claims.exp)&&claims.exp*1000<=Date.now())lock();}catch{}},10000);
  observeAuth();updatePublish();
})();
