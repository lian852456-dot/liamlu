'use strict';
(() => {
  const OWNER='https://script.google.com/macros/s/AKfycbxVAnQy9VnKF03CwZlwCENHs-GVAwpS4yGXjhFIn-t0jAon5nKcp-pRVFBZjUBogdW6/exec';
  const deviceKey='north12b_private_dashboard_device_id',sessionKey='north12b_password_session_v1',logoutKey='north12b_portal_logout_event_v1';
  const get=id=>document.getElementById(id), fmt=new Intl.NumberFormat('zh-TW');
  const scopeRequested=new URLSearchParams(location.search).get('view')==='supervisor';
  const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const today=()=>day()===model?.actionDate;
  const item=(tag,text,klass)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(klass)el.className=klass;return el;};
  const qty=v=>v===null?'待核':fmt.format(v);
  const logoutEpoch=()=>{try{return JSON.parse(localStorage.getItem(logoutKey)||'null')?.id||'';}catch{return '';}};
  let client,model,timeline,selectedWeek,epoch=0,expiry,flight=false;
  if(scopeRequested){get('back').href='home.html#zone-supervisor';get('back').textContent='返回督導專區';}
  function clear(message='請先在營運中心完成指定密碼登入。'){
    epoch++;clearTimeout(expiry);client?.suspend();client=null;model=null;timeline=null;selectedWeek=null;flight=false;
    get('content').hidden=true;get('filters').hidden=true;get('people').replaceChildren();get('totals').replaceChildren();
    get('week-tabs').replaceChildren();get('store').replaceChildren();get('pending').checked=false;get('dates').textContent='';get('scope').textContent='';
    get('empty').hidden=true;get('empty').textContent='';get('refresh').disabled=false;get('status').textContent=message;
  }
  const historical=()=>model?.schema==='north12b-deputy-review-historical/v1';
  const notYet=row=>historical()?row.status==='待檢討':[row.tradeGap,row.accessoryGap,row.filmGap].some(x=>x===null||x>0);
  function render(){
    if(!model)return;
    const selected=model.rows.filter(r=>!get('store').value||r.store===get('store').value);
    const totals=get('totals');totals.replaceChildren();
    const headings=historical()?['門市／同仁','KPI 達成','舊換新','配件／包膜','當週檢討項目','會前狀態']:['門市／同仁','舊換新','配件','包膜','檢討狀態'];
    get('head-row').replaceChildren(...headings.map(x=>item('th',x)));
    get('caption').textContent=historical()?'依當週原始會前名單及門檻；與本週新規則分開。':'配件／包膜目標按結算日進度；舊換新不足 4 台列缺口。';
    if(historical()){
      const pct=v=>v===null?'待核':(v*100).toFixed(2)+'%';
      for(const [label,v] of [['待檢討',selected.filter(notYet).length+' 人'],['已豁免',selected.filter(r=>r.status==='已豁免').length+' 人'],['未列檢討',selected.filter(r=>r.status==='未列檢討').length+' 人']]){
        const box=item('div');box.append(item('span',label),item('strong',v));totals.append(box);
      }
      const shown=selected.filter(r=>!get('pending').checked||notYet(r)),tb=get('people');tb.replaceChildren();
      for(const r of shown){
        const tr=item('tr'),person=item('td');person.append(item('strong',r.name),item('small',r.store));tr.append(person);
        for(const x of [pct(r.kpi),qty(r.trade)+'／'+model.tradeTarget+' 台',pct(r.accessory)+'／'+pct(r.film),r.items.join('、')||'—',r.status])tr.append(item('td',x));
        tb.append(tr);
      }
      get('table-wrap').hidden=!shown.length;get('empty').hidden=!!shown.length;get('empty').textContent='這個篩選條件沒有紀錄。';return;
    }
    const sum=k=>selected.reduce((a,r)=>a+(r[k]??0),0);
    {
      for(const [label,v] of [['待追／待核',selected.filter(notYet).length+'／'+selected.length+' 人'],['舊換新已核缺口',qty(sum('tradeGap'))+' 台'],['配件已核缺口',qty(sum('accessoryGap'))+' 元'],['包膜已核缺口',qty(sum('filmGap'))+' 元']]){
        const box=item('div');box.append(item('span',label),item('strong',v));totals.append(box);
      }
    }
    const tb=get('people');tb.replaceChildren();
    const shown=selected.filter(r=>!get('pending').checked || notYet(r));
    for(const r of shown){
      const row=item('tr'),person=item('td');person.append(item('strong',r.name),item('small',r.store+' · '+r.role));
      row.append(person);
      const columns=[[r.trade,4,r.tradeGap,r.todayTrade,'台'],[r.accessory,r.accessoryTarget,r.accessoryGap,r.todayAccessory,'元'],[r.film,r.filmTarget,r.filmGap,r.todayFilm,'元']];
      for(const [a,g,l,t,u] of columns){
        const td=item('td');td.append(item('strong',qty(a)+'／'+qty(g)+' '+u),item('small',l===null?'缺口待核':l?'還要 '+qty(l)+' '+u:'已達目標',l?'due':l===0?'ok':'muted'));
        if(today())td.append(item('small',t===null?'今日目標待核':'今日應補 '+qty(t)+' '+u));
        row.append(td);
      }
      row.append(item('td',[r.tradeGap,r.accessoryGap,r.filmGap].includes(null)?'資料待核':notYet(r)?'需追蹤':'全部達標'));
      tb.append(row);
    }
    get('table-wrap').hidden=!shown.length;
    get('empty').hidden=!!shown.length;get('empty').textContent=selected.length?'這個篩選條件沒有待追蹤紀錄。':'此門市未提供紀錄。';
  }
  const nonneg=v=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=100000000;
  function valid(m) {
    const date=x=>typeof x==='string' && /^20\d\d-\d\d-\d\d$/.test(x);
    if(m?.schema==='north12b-deputy-review-historical/v1')return ['peer','supervisor'].includes(m.scope)&&(!scopeRequested||m.scope==='supervisor')&&
      [m.dueDate,m.kpiCutoff,m.tradeCutoff].every(date)&&m.tradeTarget===2&&Array.isArray(m.rows)&&m.rows.length<=120&&
      m.rows.every(r=>r&&typeof r.store==='string'&&typeof r.name==='string'&&['待檢討','已豁免','未列檢討'].includes(r.status)&&Array.isArray(r.items)&&r.items.every(x=>typeof x==='string')&&
        [r.kpi,r.accessory,r.film].every(x=>x===null||typeof x==='number'&&Number.isFinite(x)&&x>=0)&&nonneg(r.trade));
    return m?.schema==='north12b-deputy-review/v1' &&['peer','supervisor'].includes(m.scope)&&
      (!scopeRequested||m.scope==='supervisor')&&[m.dueDate,m.actionDate,m.kpiCutoff,m.tradeCutoff].every(date)&&
      m.tradeTarget===4&&Array.isArray(m.rows)&&m.rows.length<=120&&
      m.rows.every(r=>r&&typeof r.store==='string'&&typeof r.name==='string'&&typeof r.role==='string'&&
        ['trade','tradeGap','accessory','accessoryTarget','accessoryGap','film','filmTarget','filmGap','todayTrade','todayAccessory','todayFilm'].every(k=>nonneg(r[k])));
  }
  function validTimeline(t){
    return t?.schema==='north12b-deputy-review-timeline/v2'&&['peer','supervisor'].includes(t.scope)&&
      (!scopeRequested||t.scope==='supervisor')&&/^20\d\d-\d\d$/.test(t.month)&&
      Array.isArray(t.weeks)&&t.weeks.length>=4&&t.weeks.length<=6&&
      t.weeks.every((w,i)=>w.week===i+1&&(w.report===null||valid(w.report)&&w.report.scope===t.scope&&w.report.dueDate.slice(0,7)===t.month))&&
      t.weeks[t.latestWeek-1]?.report;
  }
  function selectWeek(w){
    selectedWeek=w;model=timeline.weeks[w-1]?.report;
    get('week-tabs').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',i+1===w?'true':'false'));
    get('scope').textContent=(timeline.scope==='supervisor'?'督導區｜九店總覽':'同仁交流｜九店總覽')+' · '+timeline.month+' W'+w;
    get('store').replaceChildren();get('pending').checked=false;
    get('people').replaceChildren();get('totals').replaceChildren();
    get('filters').hidden=!model;
    if(!model){
      get('dates').textContent='本週尚未有已核定的檢討名單，不代表全員達標。';
      get('table-wrap').hidden=true;get('empty').hidden=false;get('empty').textContent='尚無本週正式快照。';return;
    }
    get('dates').textContent=(historical()?'歷週會前快照 ':'檢討目標 ')+model.dueDate+' ｜配件、包膜實績至 '+model.kpiCutoff+' ｜舊換新最後已核 '+model.tradeCutoff+
      (historical()?' ｜當週舊換新目標 2 台；與 W4 規則不同':today()?'':' ｜本批行動目標日 '+model.actionDate+'，不作今日指派');
    get('store').append(...['',...[...new Set(model.rows.map(r=>r.store))].sort((a,b)=>a.localeCompare(b,'zh-TW'))].map(s=>{
      const o=item('option',s||'全區九店');o.value=s;return o;
    }));
    render();
  }
  async function load() {
    if(flight||document.hidden)return;
    clear('正在核對登入和報表…');
    if(window.PortalLogout?.isLocked()){clear('請先在營運中心重新完成業務登入。');return;}
    const device=localStorage.getItem(deviceKey),saved=sessionStorage.getItem(sessionKey);
    if(!device||!saved){clear();return;}
    flight=true;get('refresh').disabled=true;const e=epoch;
    try{
      client=createDashboardBClient(OWNER,{storage:sessionStorage,logoutEpoch});
      const lease=client.restore(device);if(!lease)throw Error('AUTH');
      const response=await client.readDeputyReview();
      if(e!==epoch)return;
      if(Date.now()>=lease.expiresAt||document.hidden||window.PortalLogout?.isLocked()||saved!==sessionStorage.getItem(sessionKey)||
          device!==localStorage.getItem(deviceKey)||response.expiresAt!==lease.expiresAt||!validTimeline(response.review))throw Error('AUTH');
      timeline=response.review;expiry=setTimeout(()=>clear('業務登入已到期，請回營運中心登入。'),Math.max(0,lease.expiresAt-Date.now()));
      get('week-tabs').append(...timeline.weeks.map(({week,report})=>{
        const b=item('button','W'+week);b.type='button';b.append(item('small',report?'已更新':'待補'));
        b.onclick=()=>selectWeek(week);return b;
      }));
      get('content').hidden=false;
      get('status').textContent='已核對登入授權。僅提供姓名遮罩的進度供九店互相學習，不會登記扣牌。';
      const now=day(),first=new Date(timeline.month+'-01T00:00:00Z');
      const current=1+Math.floor((Number(now.slice(8,10))-1+(first.getUTCDay()+6)%7)/7);
      selectWeek(now.slice(0,7)===timeline.month?current:timeline.latestWeek);
    }catch{
      if(e===epoch)clear('未取得授權資料。請確認已在同一分頁以指定密碼登入；若仍無法讀取，請通知督導核對來源或正式版本。');
    }finally{if(e===epoch){flight=false;get('refresh').disabled=false;}}
  }
  get('store').onchange=render;get('pending').onchange=render;get('refresh').onclick=load;
  for(const type of ['portal-before-logout','portal-logout'])addEventListener(type,()=>clear('已登出，資料已清除。'));
  addEventListener('portal-login-changed',()=>{clear();load();});
  addEventListener('storage',e=>{if(e.key===logoutKey||e.key===deviceKey||e.key===sessionKey||e.key===null)clear();});
  addEventListener('pagehide',()=>clear());
  addEventListener('pageshow',e=>{if(e.persisted)load();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else load();});
  load();
})();
