(function(scope){
  'use strict';
  // Same owner endpoint and device-bound lease as the 同仁大廳 deputy-review page.
  const OWNER='https://script.google.com/macros/s/AKfycbxVAnQy9VnKF03CwZlwCENHs-GVAwpS4yGXjhFIn-t0jAon5nKcp-pRVFBZjUBogdW6/exec';
  const deviceKey='north12b_private_dashboard_device_id',sessionKey='north12b_password_session_v1',logoutKey='north12b_portal_logout_event_v1';
  const $=id=>document.getElementById(id);
  const logoutEpoch=()=>{try{return JSON.parse(localStorage.getItem(logoutKey)||'null')?.id||'';}catch{return '';}};
  let client,feedback,expiry,warning,valid=()=>false,currentEnd=0;
  function clear(message='請先在營運中心完成指定密碼登入。'){
    valid=()=>false;currentEnd=0;clearTimeout(expiry);clearTimeout(warning);client?.suspend();client=null;
    feedback?.destroy();feedback=null;
    $('renewalFeedback').hidden=true;$('entryStatus').textContent=message;$('signin').hidden=false;
  }
  function verified(value,day){
    const known=new Map(scope.ReadonlyDashboardCore.STORES.map(s=>[s.id,s.short]));
    if(value?.schema!=='renewal-feedback/v1'||value.day!==day||
      typeof value.supervisor!=='boolean'||!Array.isArray(value.stores)||!value.stores.length||
      !Array.isArray(value.batches)||typeof value.store!=='string'||typeof value.home!=='string')return false;
    const permitted=new Set(value.stores.map(s=>s.code));
    if(permitted.size!==value.stores.length||value.stores.some(s=>known.get(s.code)!==s.name)||
      value.store&&!permitted.has(value.store)||!value.supervisor&&
      (permitted.size!==1||value.home!==value.store||!permitted.has(value.home)))return false;
    const keys=new Set();
    return value.batches.every(b=>{
      if(typeof b.date!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(b.date)||b.date.slice(0,7)!==day.slice(0,7)||
         !permitted.has(b.store)||value.store&&b.store!==value.store||!Number.isSafeInteger(b.version)||b.version<1||
         !Array.isArray(b.rows)||b.rows.length>120||keys.has(b.date+'|'+b.store))return false;
      keys.add(b.date+'|'+b.store);
      return b.rows.every(row=>row&&['plan','reason','note'].every(k=>typeof row[k]==='string'));
    });
  }
  function showDeadline(extended){
    const remaining=currentEnd-Date.now();
    const when=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(currentEnd);
    $('entryStatus').textContent=(extended?'回填免重複登入至 ':'目前業務登入至 ')+when+
      (remaining<=15*60*1000?'；即將到期，請先儲存或匯出草稿。':extended?'；僅限未締結回填，其他系統登入期限不變。':'；到期前請儲存或匯出草稿。');
    clearTimeout(expiry);clearTimeout(warning);
    if(remaining>15*60*1000)warning=setTimeout(()=>showDeadline(extended),remaining-15*60*1000);
    expiry=setTimeout(()=>clear('回填登入已到期，請回營運中心登入。'),Math.max(0,remaining));
  }
  function start(){
    if(feedback)return;
    clear('正在核對登入…');
    try{
      if(scope.PortalLogout?.isLocked())throw Error('AUTH');
      const device=localStorage.getItem(deviceKey);let saved=sessionStorage.getItem(sessionKey);
      if(!device||!saved)throw Error('AUTH');
      client=scope.createDashboardBClient(OWNER,{storage:sessionStorage,logoutEpoch,feedbackView:true});
      const lease=client.restore(device);if(!lease)throw Error('AUTH');
      const binding=client;currentEnd=lease.expiresAt;
      let extended=JSON.parse(saved).feedbackExpiresAt===currentEnd;
      const current=()=>client===binding&&Date.now()<currentEnd&&
        !scope.PortalLogout?.isLocked()&&device===localStorage.getItem(deviceKey)&&saved===sessionStorage.getItem(sessionKey);
      valid=current;
      feedback=scope.North12RenewalFeedback.mount({valid:current,requireVerifiedScope:true,change:()=>{},
        send:async(mode,data)=>{
          if(!current())throw Error('B_AUTH_DENIED');
          const finish=mode==='save'?scope.PortalLogout?.beginWrite():null;
          try{
            const response=await binding.renewalFeedback(mode,data);
            if(!current()||!verified(response,data.day))throw Error('B_AUTH_DENIED');
            if(response.feedbackExpiresAt!==undefined){
              currentEnd=binding.acceptFeedbackLease(response);saved=sessionStorage.getItem(sessionKey);
              extended=true;
            }else if(extended)throw Error('B_AUTH_DENIED');
            showDeadline(extended);
            return response;
          }finally{finish?.();}
        }});
      if(!feedback)throw Error('AUTH');
      $('entryStatus').textContent='已恢復登入；雲端將核對可回填的門市。';
      $('signin').textContent='重新登入';
      $('signin').hidden=false;
      showDeadline(extended);
      void $('feedbackLoad').onclick();
    }catch{clear();}
  }
  for(const type of ['portal-before-logout','portal-logout'])scope.addEventListener(type,()=>clear('已登出，畫面已清除。'));
  scope.addEventListener('portal-login-changed',()=>{clear();start();});
  scope.addEventListener('storage',e=>{if(e.key===logoutKey||e.key===deviceKey||e.key===sessionKey||e.key===null)clear();});
  scope.addEventListener('beforeunload',e=>{if(valid()&&feedback?.hasDraft()){e.preventDefault();e.returnValue='';}});
  scope.addEventListener('pagehide',()=>clear());
  scope.addEventListener('pageshow',e=>{if(e.persisted)start();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&feedback&&!valid())clear('業務登入已變更，請重新登入。');});
  start();
})(window);
