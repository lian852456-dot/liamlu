// Short-lived B sessions; optional primary-owner phone grant. Passwords are never saved.
function createDashboardBClient(ownerExecUrl, options={}) {
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/.test(ownerExecUrl))throw new Error('OWNER_ENDPOINT_REQUIRED');
  const now=typeof options.now==='function'?options.now:()=>Date.now(),cityNow=typeof options.cityNow==='function'?options.cityNow:now;
  const storage=options.storage,storageKey='north12b_password_session_v1';
  const phoneStorage=options.phoneStorage,phoneKey='north12b_owner_phone_v1',phoneTtl=90*24*60*60*1000;
  let session=null,generation=0,expiresAt=0,lastDeviceId='',lastPhoneToken='';
  function removeSaved(){
    try {
      storage?.removeItem(storageKey);
      storage?.removeItem('north12b.conversion-report.v1');
      storage?.removeItem('north12b.focus-tasks.v1');
    } catch {}
  }
  function sessionState(name){try{options.onSessionState?.(name);}catch{}}
  function rejectLogin(category){try{options.onAuthRejection?.(category);}catch{}throw new Error('B_AUTH_DENIED');}
  const loginTtl=30*60*1000, battleTtl=24*60*60*1000, feedbackTtl=12*60*60*1000;
  function feedbackDeadline(proof){
    const end=proof.feedbackExpiresAt;
    return Number.isSafeInteger(end) && end>proof.expiresAt && end<=proof.expiresAt-loginTtl+feedbackTtl ? end : 0;
  }
  function battleDeadline(proof){
    const end=proof.battleExpiresAt;
    return proof.battleViewAvailable===true && Number.isSafeInteger(end) &&
      end<=proof.expiresAt-loginTtl+battleTtl ? end : 0;
  }
  function savedSession(deviceId,forLogout=false){
    let reason='invalid';
    try {
      const value=JSON.parse(storage?.getItem(storageKey)||'null');
      if(!value){sessionState('missing');return null;}
      if(value.logoutEpoch!==(options.logoutEpoch?.()||'')){reason='epoch';throw Error('B_AUTH_DENIED');}
      if(value.deviceId!==deviceId){reason='device';throw Error('B_AUTH_DENIED');}
      if(value.v!==1 || value.owner!==ownerExecUrl || value.logoutEpoch!==(options.logoutEpoch?.()||'') || value.deviceId!==deviceId ||
        !/^B1_[a-f0-9]_[a-f0-9]{64}$/.test(value.token) || !Number.isSafeInteger(value.expiresAt) ||
        value.expiresAt>now()+loginTtl)throw Error('B_AUTH_DENIED');
      if(value.battleExpiresAt!==undefined && !battleDeadline(value))throw Error('B_AUTH_DENIED');
      if(value.feedbackExpiresAt!==undefined && !feedbackDeadline(value))throw Error('B_AUTH_DENIED');
      if(value.expiresAt<=now() && !((options.battleView || forLogout) && battleDeadline(value)>now()) &&
        !((options.feedbackView || forLogout) && feedbackDeadline(value)>now())){
        if(Math.max(battleDeadline(value),feedbackDeadline(value))>now()){sessionState('expired');return null;}
        reason='expired';throw Error('B_AUTH_DENIED');
      }
      sessionState('restored');return value;
    }catch{sessionState(reason);removeSaved();return null;}
  }
  const requests=new Set(),reads=new Map(),hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  function removePhone(){try{phoneStorage?.removeItem(phoneKey);}catch{}}
  function savedPhone(deviceId){
    try {
      const p=JSON.parse(phoneStorage?.getItem(phoneKey)||'null');if(!p)return null;
      if(p.v!==1 || p.owner!==ownerExecUrl || p.deviceId!==deviceId || p.logoutEpoch!==(options.logoutEpoch?.()||'') ||
        !/^BP1_[a-f0-9]{64}$/.test(p.phoneToken) || !Number.isSafeInteger(p.expiresAt) || p.expiresAt<=now() || p.expiresAt>now()+phoneTtl)throw Error('B_AUTH_DENIED');
      return p;
    }catch{removePhone();return null;}
  }
  function savePhone(p){if(!phoneStorage)throw Error('B_STORAGE_UNAVAILABLE');phoneStorage.setItem(phoneKey,JSON.stringify(p));}
  function saveLease(result,deviceId,expected){
    if(expected!==generation || !/^B1_[a-f0-9]_[a-f0-9]{64}$/.test(result.token) || !Number.isSafeInteger(result.expiresAt) || result.trustSource!=='password-bound' || result.expiresAt<=now() || result.expiresAt>now()+1800000)throw Error('B_AUTH_DENIED');
    session={deviceId,token:result.token};expiresAt=result.expiresAt;
    if(storage)storage.setItem(storageKey,JSON.stringify({v:1,owner:ownerExecUrl,logoutEpoch:options.logoutEpoch?.()||'',...session,expiresAt,...(result.battleViewAvailable===true?{battleViewAvailable:true}:{})}));
    return {expiresAt,trustSource:result.trustSource};
  }
  function suspend(){generation++;session=null;expiresAt=0;reads.clear();for(const controller of requests)controller.abort();requests.clear();}
  function clear(){suspend();removeSaved();}
  async function post(payload,expected=generation,transport=fetch) {
    const clock=()=>typeof performance==='object'?performance.now():now();
    const controller=new AbortController(),started=clock();let outcome='error';requests.add(controller);
    const timer=setTimeout(()=>controller.abort(),90000);
    try {
      let response;
      try{response=await transport(ownerExecUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload),
        credentials:'omit',cache:'no-store',redirect:'follow',signal:controller.signal});}
      catch{throw new Error('B_NETWORK_UNAVAILABLE');}
      if(!response.ok)throw new Error('B_SERVICE_UNAVAILABLE');
      let value;try{value=await response.json();}catch{throw new Error('B_RESPONSE_INVALID');}
      if(expected!==generation)throw new Error('B_CONTEXT_CHANGED');
      if(controller.signal.aborted)throw new Error('B_TIMEOUT');
      if(!value || Array.isArray(value) || typeof value.status!=='string')throw new Error('B_RESPONSE_INVALID');
      if(value.status!=='ok')throw new Error(value.code==='RENEWAL_VERSION_CONFLICT'?'RENEWAL_VERSION_CONFLICT':'B_AUTH_DENIED');
      if(Array.isArray(value.serverTiming)&&value.serverTiming.length<=40){for(const row of value.serverTiming){
        if(row && /^(lockWait|flush|rosterLookup|privateDrive|kpiLocate|strictNative|resultValidation|kpiBlob|request)$/.test(row.name) &&
          Number.isFinite(row.ms)&&row.ms>=0&&row.ms<600000)try{options.onServerTiming?.({action:payload.action,name:row.name,ms:row.ms});}catch{}
      }}outcome='ok';return value;
    } catch(error){if(expected!==generation)throw new Error('B_CONTEXT_CHANGED');if(controller.signal.aborted)throw new Error('B_TIMEOUT');throw error;}
    finally {clearTimeout(timer);requests.delete(controller);try{options.onRequest?.({action:payload.action,ms:clock()-started,outcome});}catch{}}
  }
  function protectedPost(action,extra={}) {
    const key=action+JSON.stringify(extra);
    if(reads.has(key))return reads.get(key);
    const operation=protectedRead(action,extra);reads.set(key,operation);
    const done=()=>{if(reads.get(key)===operation)reads.delete(key);};operation.then(done,done);return operation;
  }
  async function protectedRead(action,extra) {
    if(options.feedbackView && !['employee_renewal_feedback_read','employee_renewal_feedback_save'].includes(action))throw new Error('B_AUTH_DENIED');
    if(!session || expiresAt<=now()){suspend();savedSession(lastDeviceId);throw new Error('B_AUTH_DENIED');}const expected=generation,proof=session;
    // A failed read or an inconclusive server response must lock the view, but
    // the short lease can still be checked again without asking for a password.
    // The server verifies eligibility, revocation and device proof on every call.
    return post({action,...proof,...extra},expected);
  }
  return Object.freeze({
    async status(){
      try{return await post({action:'employee_status'});}
      catch(error){
        // This request contains no employee credentials or session proof.
        // A denial here describes the shared service, never a bad password.
        if(error.message==='B_AUTH_DENIED')throw new Error('B_STATUS_UNAVAILABLE');
        throw error;
      }
    },
    async login(employeeId,deviceId,password) {
      clear();lastDeviceId=deviceId;const expected=generation;
      const nonce=hex(crypto.getRandomValues(new Uint8Array(32))),idem=hex(crypto.getRandomValues(new Uint8Array(16)));
      const result=await post({action:'employee_login',employeeId,deviceId,track:'password-bound',password,sessionNonce:nonce,idempotencyKey:idem},expected);
      if(expected!==generation)rejectLogin('context');
      if(!/^B1_[a-f0-9]_[a-f0-9]{64}$/.test(result.token))rejectLogin('token-shape');
      if(!Number.isSafeInteger(result.expiresAt))rejectLogin('expiry-type');
      if(result.trustSource!=='password-bound')rejectLogin('trust-source');
      session={deviceId,token:result.token};expiresAt=result.expiresAt;
      if(expiresAt<=now()){clear();rejectLogin('expiry-past');}
      if(expiresAt>now()+1800000){clear();rejectLogin('expiry-future');}
      let localReportAccess;
      if(options.localReports){
        try{
          const {sealLocalReportAccess}=await import('./battle-local-reports.mjs?v=20261129-local-reports');
          localReportAccess=await sealLocalReportAccess({owner:ownerExecUrl,employeeId,deviceId,password,token:result.token});
        }catch{ /* An unavailable local cache never prevents login. */ }
        if(expected!==generation)rejectLogin('context');
      }
      if(expiresAt<=now()){clear();rejectLogin('expiry-past');}
      if(storage){try{storage.setItem(storageKey,JSON.stringify({v:1,owner:ownerExecUrl,logoutEpoch:options.logoutEpoch?.()||'',...session,expiresAt,...(result.battleViewAvailable===true?{battleViewAvailable:true}:{}),localReportAccess}));}
        catch{try{await post({action:'employee_logout',...session});}finally{clear();}throw Error('B_STORAGE_UNAVAILABLE');}}
      return {expiresAt,trustSource:result.trustSource};
    },
    hasPhone(deviceId=lastDeviceId){return Boolean(savedPhone(deviceId));},
    async enrollPhone(){
      if(!session || !phoneStorage)throw Error('B_AUTH_DENIED');
      const expected=generation,proof=session;
      const result=await post({action:'employee_phone_enroll',...proof,phoneNonce:hex(crypto.getRandomValues(new Uint8Array(32)))},expected);
      if(!/^BP1_[a-f0-9]{64}$/.test(result.phoneToken) || !Number.isSafeInteger(result.expiresAt) || result.expiresAt<=now() || result.expiresAt>now()+phoneTtl)throw Error('B_AUTH_DENIED');
      try{savePhone({v:1,owner:ownerExecUrl,logoutEpoch:options.logoutEpoch?.()||'',deviceId:proof.deviceId,phoneToken:result.phoneToken,expiresAt:result.expiresAt});}
      catch{removePhone();await post({action:'employee_phone_forget',deviceId:proof.deviceId,phoneToken:result.phoneToken},expected);throw Error('B_STORAGE_UNAVAILABLE');}
      lastPhoneToken=result.phoneToken;return {expiresAt:result.expiresAt};
    },
    async resumePhone(deviceId){
      const p=savedPhone(deviceId);if(!p)return null;
      suspend();lastDeviceId=deviceId;lastPhoneToken=p.phoneToken;const expected=generation;
      // Reuse a lease request across app closures/tabs, avoiding extra server sessions.
      if(!p.request || p.request.until<=now()) {
        p.request={sessionNonce:hex(crypto.getRandomValues(new Uint8Array(32))),idempotencyKey:hex(crypto.getRandomValues(new Uint8Array(16))),until:now()+1800000};
        savePhone(p);
      }
      let result;
      try {result=await post({action:'employee_phone_resume',deviceId,phoneToken:p.phoneToken,sessionNonce:p.request.sessionNonce,idempotencyKey:p.request.idempotencyKey},expected);}
      catch(error){
        // A rejected grant cannot authorize another session. Discard only this
        // stale local proof so a fresh password login is not blocked while
        // trying to forget a grant the server no longer recognizes.
        if(error.message==='B_AUTH_DENIED'){removePhone();lastPhoneToken='';}
        throw error;
      }
      if(!Number.isSafeInteger(result.phoneExpiresAt) || result.phoneExpiresAt<=now() || result.phoneExpiresAt>now()+phoneTtl)throw Error('B_AUTH_DENIED');
      try{const lease=saveLease(result,deviceId,expected);p.expiresAt=result.phoneExpiresAt;p.request.until=lease.expiresAt;savePhone(p);return lease;}
      catch{clear();removePhone();try{await post({action:'employee_phone_forget',deviceId,phoneToken:p.phoneToken},generation);}finally{lastPhoneToken='';}throw Error('B_STORAGE_UNAVAILABLE');}
    },
    async read(kind) {if(!['private','kpi'].includes(kind))throw new Error('B_AUTH_DENIED');return protectedPost(kind==='private'?'employee_private_read':'employee_kpi_read');},
    async readBundle(includeReports=false,trialView=false) {
      const proof=options.battleView && !includeReports ? savedSession(lastDeviceId) : null;
      const battle=proof?.battleViewAvailable===true;
      const result=await protectedPost('employee_dashboard_read',includeReports===true?{includeReports:true}:battle?{battleView:true}:trialView===true?{trialView:true}:{});
      if(battle && (result.expiresAt!==proof.expiresAt || !(battleDeadline({...proof,battleExpiresAt:result.battleExpiresAt})>now()) ||
        proof.battleExpiresAt!==undefined && result.battleExpiresAt!==proof.battleExpiresAt))throw Error('B_AUTH_DENIED');
      if((!battle && result.expiresAt!==expiresAt) || result.trustSource!=='password-bound' || typeof result.phoneEligible!=='boolean' ||
        result.privateResult?.status!=='ok' || result.kpiResult?.status!=='ok' ||
        includeReports===true && (result.reportsResult?.schema!=='daily-report-bundle-v1' || !Array.isArray(result.reportsResult.segments) || result.reportsResult.segments.length!==3))throw new Error('B_AUTH_DENIED');
      return result;
    },
    acceptBattleLease(bundle){
      const proof=savedSession(lastDeviceId);
      if(!options.battleView || !proof || proof.token!==session?.token || proof.expiresAt!==bundle.expiresAt ||
        !Number.isSafeInteger(bundle.battleExpiresAt) || battleDeadline({...proof,battleExpiresAt:bundle.battleExpiresAt})<=now())throw Error('B_AUTH_DENIED');
      storage.setItem(storageKey,JSON.stringify({...proof,battleExpiresAt:bundle.battleExpiresAt}));
      expiresAt=bundle.battleExpiresAt;
      return expiresAt;
    },
    acceptFeedbackLease(result){
      const proof=savedSession(lastDeviceId);
      if(!options.feedbackView || !proof || proof.token!==session?.token || result?.schema!=='renewal-feedback/v1' || result.status!=='ok' ||
        feedbackDeadline({...proof,feedbackExpiresAt:result.feedbackExpiresAt})<=now() ||
        proof.feedbackExpiresAt!==undefined && proof.feedbackExpiresAt!==result.feedbackExpiresAt)throw Error('B_AUTH_DENIED');
      storage.setItem(storageKey,JSON.stringify({...proof,feedbackExpiresAt:result.feedbackExpiresAt}));
      expiresAt=result.feedbackExpiresAt;
      return expiresAt;
    },
    async issueCityHandoff(challenge) {
      if(!challenge || Object.keys(challenge).sort().join('|')!=='audience|challengeId|expiresAt|nonceHash|worldId' ||
        challenge.audience!=='north12b-city-formal-login' || !/^[A-Za-z0-9_-]{24,100}$/.test(challenge.challengeId) ||
        !/^[a-f0-9]{64}$/.test(challenge.nonceHash) || !['current-guests','legacy-owners'].includes(challenge.worldId) ||
        !Number.isSafeInteger(challenge.expiresAt) || challenge.expiresAt<=cityNow() || challenge.expiresAt>cityNow()+120000)throw Error('CITY_CHALLENGE_INVALID');
      const result=await protectedPost('employee_city_handoff',{challengeId:challenge.challengeId,nonceHash:challenge.nonceHash,
        audience:challenge.audience,worldId:challenge.worldId});
      if(result.schema!=='city-employee-handoff/v1' || result.challengeId!==challenge.challengeId || !/^CH1_[a-f0-9]{64}$/.test(result.code) ||
        !Number.isSafeInteger(result.expiresAt) || result.expiresAt<=now() || result.expiresAt>now()+120000)throw Error('CITY_HANDOFF_INVALID');
      return {schema:result.schema,challengeId:result.challengeId,code:result.code,expiresAt:Math.min(result.expiresAt,now()+challenge.expiresAt-cityNow())};
    },
    renewalFeedback(mode, data) {
      if(!['read','save'].includes(mode))throw new Error('B_AUTH_DENIED');
      return protectedPost('employee_renewal_feedback_'+mode,data);
    },
    interimInsuranceRead:dataDate=>protectedPost('employee_interim_insurance_read',{dataDate}),
    readDeputyReview:()=>protectedPost('employee_deputy_review_read'),
    marketingCatalogRead:month=>protectedPost('employee_marketing_read',{month}),
    marketingCatalogPublish:({month,catalogJson,sourceDate,sourceVersion,expectedRevision})=>protectedPost('employee_marketing_publish',{month,catalogJson,sourceDate,sourceVersion,expectedRevision,confirmPublish:true}),
    validate:()=>protectedPost('employee_session'),
    restore(deviceId){suspend();lastDeviceId=deviceId;const value=savedSession(deviceId);if(!value)return null;session={deviceId:value.deviceId,token:value.token};expiresAt=options.feedbackView && feedbackDeadline(value) || options.battleView && battleDeadline(value) || value.expiresAt;lastPhoneToken=savedPhone(deviceId)?.phoneToken||'';return {expiresAt};},
    suspend,
    async logout(transport=fetch) {const previous=session||savedSession(lastDeviceId,true),saved=savedPhone(lastDeviceId),phone=lastPhoneToken?{deviceId:lastDeviceId,phoneToken:lastPhoneToken}:null;clear();if(saved && saved.phoneToken===lastPhoneToken)removePhone();lastPhoneToken='';
      // Forget retires all phone leases and is idempotent if another tab already revoked it.
      if(phone)await post({action:'employee_phone_forget',deviceId:phone.deviceId,phoneToken:phone.phoneToken},generation,transport);
      else if(previous)await post({action:'employee_logout',deviceId:previous.deviceId,token:previous.token},generation,transport);
    },
    clear
  });
}
