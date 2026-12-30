// Existing employee B-session only. No credentials, snapshots or cloud offers are persisted here.
(function(root){
'use strict';
const OWNER='https://script.google.com/macros/s/AKfycbxVAnQy9VnKF03CwZlwCENHs-GVAwpS4yGXjhFIn-t0jAon5nKcp-pRVFBZjUBogdW6/exec';
const P=root.MarketingPublic,records=new Map(),states=new Map();
let generation=0,timer,expiry=0,scope='',inflight=new Map();
const monthOK=m=>typeof m==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
function notify(){root.dispatchEvent(new Event('marketing:cloud-updated'));}
function epoch(){try{return JSON.parse(root.localStorage.getItem('north12b_portal_logout_event_v1')||'null')?.id||'';}catch{return '';}}
function reset(){generation++;clearTimeout(timer);expiry=0;scope='';records.clear();states.clear();inflight.clear();notify();}
function connect(){
 let device,storage;
 try{storage=root.sessionStorage;device=root.localStorage.getItem('north12b_private_dashboard_device_id');}catch{return null;}
 if(!device||typeof root.createDashboardBClient!=='function')return null;
 const client=root.createDashboardBClient(OWNER,{storage,logoutEpoch:epoch});
 const proof=client.restore(device);
 if(!proof||!Number.isSafeInteger(proof.expiresAt)||proof.expiresAt<=Date.now())return null;
 const nextScope=device+'|'+epoch()+'|'+proof.expiresAt;
 if(scope&&scope!==nextScope){generation++;records.clear();states.clear();inflight.clear();}
 scope=nextScope;expiry=proof.expiresAt;
 clearTimeout(timer);timer=setTimeout(reset,Math.max(0,expiry-Date.now()));
 return client;
}
function checked(value,m){
 if(!value||value.status!=='ok'||value.schema!=='marketing-shared-read/v1'||value.month!==m||typeof value.published!=='boolean'||typeof value.canPublish!=='boolean')throw Error('雲端版本格式不符');
 if(!value.published){if(value.record!==null)throw Error('雲端版本格式不符');return {record:null,canPublish:value.canPublish};}
 const r=value.record;
 if(!r||r.schema!=='marketing-shared/v1'||!/^[a-f0-9]{64}$/.test(r.revision)||!/^20\d{2}-\d{2}-\d{2}$/.test(r.sourceDate)||!Number.isSafeInteger(r.sourceVersion)||r.sourceVersion<1||!Number.isFinite(Date.parse(r.publishedAt)))throw Error('雲端版本格式不符');
 const catalog=P.validate(r.catalog);if(catalog.month!==m)throw Error('雲端月份不符');
 return {record:{catalog,revision:r.revision,sourceDate:r.sourceDate,sourceVersion:r.sourceVersion,publishedAt:r.publishedAt},canPublish:value.canPublish};
}
function status(m){return states.get(m)||'idle';}
function get(m){if(expiry<=Date.now())return null;return records.get(m)||null;}
async function refresh(m,force=false){
 if(!monthOK(m))return null;
 if(inflight.has(m))return inflight.get(m);
 if(!force&&status(m)!=='idle')return get(m);
 const client=connect();
 if(!client){generation++;clearTimeout(timer);expiry=0;scope='';records.clear();states.clear();inflight.clear();states.set(m,'login');return null;}
 const current=generation;states.set(m,'loading');records.delete(m);
 const task=(async()=>{
  try{
    const result=checked(await client.marketingCatalogRead(m),m);
    if(generation!==current||Date.now()>=expiry)return null;
    records.set(m,result);states.set(m,'ready');return result;
  }catch(e){if(generation===current){records.delete(m);states.set(m,'error');}return null;}
  finally{if(inflight.get(m)===task)inflight.delete(m);if(generation===current)notify();}
 })();
 inflight.set(m,task);return task;
}
async function publish(catalog,sourceDate,sourceVersion,expectedRevision){
 const c=P.validate(catalog),m=c.month,old=get(m);
 if(!old||status(m)!=='ready'||!old.canPublish||(old.record?.revision||'')!==expectedRevision)throw Error('請先重新讀取正式版本並核對');
 const client=connect(),serial=generation;
 if(!client)throw Error('請重新登入同仁大廳');
 const response=checked(await client.marketingCatalogPublish({month:m,catalogJson:JSON.stringify(c),sourceDate,sourceVersion,expectedRevision}),m);
 if(generation!==serial||Date.now()>=expiry||!response.record)throw Error('發布尚未驗收');
 const readback=checked(await client.marketingCatalogRead(m),m);
 if(generation!==serial||Date.now()>=expiry||!readback.record||readback.record.revision!==response.record.revision||JSON.stringify(readback.record.catalog)!==JSON.stringify(c))throw Error('發布後讀回不一致，請勿重複送出');
 records.set(m,readback);states.set(m,'ready');notify();return readback.record;
}
root.MarketingCloudStore=Object.freeze({get,status,refresh,publish,readAll:()=>expiry>Date.now()?[...records.values()].filter(x=>x.record).map(x=>x.record.catalog):[]});
root.addEventListener('storage',e=>{if(e.key==='north12b_portal_logout_event_v1'||e.key==='north12b_portal_login_event_v1'||e.key==='north12b_private_dashboard_device_id'||e.key===null)reset();});
root.addEventListener('portal-login-changed',reset);
root.addEventListener('pagehide',()=>{generation++;clearTimeout(timer);records.clear();states.clear();inflight.clear();expiry=0;scope='';});
root.addEventListener('pageshow',e=>{if(e.persisted)reset();});
})(window);
