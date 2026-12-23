(function(scope){
  'use strict';
  // Same owner endpoint and device-bound lease as the 同仁大廳 deputy-review page.
  const OWNER='https://script.google.com/macros/s/AKfycbxVAnQy9VnKF03CwZlwCENHs-GVAwpS4yGXjhFIn-t0jAon5nKcp-pRVFBZjUBogdW6/exec';
  const deviceKey='north12b_private_dashboard_device_id',sessionKey='north12b_password_session_v1',logoutKey='north12b_portal_logout_event_v1';
  const $=id=>document.getElementById(id);
  const logoutEpoch=()=>{try{return JSON.parse(localStorage.getItem(logoutKey)||'null')?.id||'';}catch{return '';}};
  let client,feedback,expiry,valid=()=>false;
  function clear(message='請先在營運中心完成指定密碼登入。'){
    valid=()=>false;clearTimeout(expiry);client?.suspend();client=null;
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
  function start(){
    if(feedback)return;
    clear('正在核對登入…');
    try{
      if(scope.PortalLogout?.isLocked())throw Error('AUTH');
      const device=localStorage.getItem(deviceKey),saved=sessionStorage.getItem(sessionKey);
      if(!device||!saved)throw Error('AUTH');
      client=scope.createDashboardBClient(OWNER,{storage:sessionStorage,logoutEpoch});
      const lease=client.restore(device);if(!lease)throw Error('AUTH');
      const binding=client;
      const current=()=>client===binding&&Date.now()<lease.expiresAt&&
        !scope.PortalLogout?.isLocked()&&device===localStorage.getItem(deviceKey)&&saved===sessionStorage.getItem(sessionKey);
      valid=current;
      feedback=scope.North12RenewalFeedback.mount({valid:current,requireVerifiedScope:true,change:()=>{},
        send:async(mode,data)=>{
          if(!current())throw Error('B_AUTH_DENIED');
          const finish=mode==='save'?scope.PortalLogout?.beginWrite():null;
          try{
            const response=await binding.renewalFeedback(mode,data);
            if(!current()||!verified(response,data.day))throw Error('B_AUTH_DENIED');
            return response;
          }finally{finish?.();}
        }});
      if(!feedback)throw Error('AUTH');
      $('entryStatus').textContent='已恢復登入；雲端將核對可回填的門市。';
      $('signin').textContent='重新登入';
      $('signin').hidden=false;
      expiry=setTimeout(()=>clear('業務登入已到期，請回營運中心登入。'),Math.max(0,lease.expiresAt-Date.now()));
      void $('feedbackLoad').onclick();
    }catch{clear();}
  }
  for(const type of ['portal-before-logout','portal-logout'])scope.addEventListener(type,()=>clear('已登出，畫面已清除。'));
  scope.addEventListener('portal-login-changed',()=>{clear();start();});
  scope.addEventListener('storage',e=>{if(e.key===logoutKey||e.key===deviceKey||e.key===sessionKey||e.key===null)clear();});
  scope.addEventListener('pagehide',()=>clear());
  scope.addEventListener('pageshow',e=>{if(e.persisted)start();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&feedback&&!valid())clear('業務登入已變更，請重新登入。');});
  start();
})(window);
