/* Local-only reviewed marketing catalogs. IndexedDB avoids the shared Web Storage quota.
   Legacy records are read and copied without deleting or modifying any localStorage keys. */
(function(root){
'use strict';
const P=root.MarketingPublic;
if(!P)return;
const DB='north12b-marketing-reviewed-v2', TABLE='catalogs';
let connection=null, opening=null, dbRows=[], rows=[], state='loading', failure='', generation=0, channel=null;
function legacy(){try{return P.readAll(root.localStorage);}catch{return [];}}
const labels={mobile:'門號',media:'影音',broadband:'好速',insurance:'新復原者',tradein:'舊換新',phone:'手機優惠'};
function coverage(c){
 const counts={};for(const r of c.offers){const key=r.type==='tradein'?'tradein':'phone';counts[key]=(counts[key]||0)+1;}
 for(const r of c.cards){const key=r.section==='mobile'&&(/影音多/.test(r.title)||r.lines.some(x=>/^方案：.*影音多/.test(x)))?'media':r.section;counts[key]=(counts[key]||0)+1;}return counts;
}
function assertCoverage(prior,next){
 if(!prior||prior.month!==next.month)return;
 const before=coverage(prior),after=coverage(next),missing=Object.keys(labels).filter(k=>before[k]&&!after[k]);
 if(missing.length)throw Error('本次核對檔缺少既有分類：'+missing.map(k=>labels[k]).join('、')+'。已阻止覆蓋；請使用完整月份交流檔，勿將手機專用檔當整月更新');
}
function sort(a){return a.sort((a,b)=>b.month.localeCompare(a.month));}
function merged(records){const m=new Map(legacy().map(c=>[c.month,c]));for(const c of records)m.set(c.month,c);return sort([...m.values()]);}
function open(){
 if(connection)return Promise.resolve(connection);
 if(opening)return opening;
 opening=new Promise((resolve,reject)=>{
  let request,settled=false,timer;
  const fail=e=>{if(!settled){settled=true;clearTimeout(timer);reject(e);}};
  try{if(!root.indexedDB)throw Error('瀏覽器不支援本機資料庫');request=root.indexedDB.open(DB,1);}
  catch(e){fail(e);return;}
  timer=setTimeout(()=>fail(Error('本機資料庫開啟逾時，請關閉舊版頁籤後重試')),8000);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(TABLE))request.result.createObjectStore(TABLE,{keyPath:'month'});};
  request.onblocked=()=>fail(Error('本機資料庫被其他頁籤占用，請關閉舊版頁籤後重試'));
  request.onerror=()=>fail(request.error||Error('無法開啟本機資料庫'));
  request.onsuccess=()=>{
   const db=request.result;if(settled){db.close();return;}
   settled=true;clearTimeout(timer);connection=db;
   db.onversionchange=()=>{db.close();if(connection===db)connection=null;};
   db.onclose=()=>{if(connection===db)connection=null;};
   resolve(db);
  };
 }).finally(()=>{opening=null;});
 return opening;
}
function transact(db,mode,work){
 return new Promise((resolve,reject)=>{
  let tx,result,problem;
  try{tx=db.transaction(TABLE,mode);}catch(e){reject(e);return;}
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(problem||tx.error||Error('本機資料庫交易已中止'));
  tx.onerror=()=>{problem=problem||tx.error;};
  const fail=e=>{problem=e;try{tx.abort();}catch{reject(e);}};
  try{work(tx.objectStore(TABLE),x=>{result=x;},fail);}catch(e){fail(e);}
 });
}
async function loadDB(){
 const db=await open();
 return transact(db,'readonly',(table,done,fail)=>{
  const req=table.getAll();
  req.onsuccess=()=>{try{done(req.result.map(P.validate));}catch(e){fail(e);}};
 });
}
function message(e){
 return e?.name==='QuotaExceededError'?'裝置的本機資料庫空間不足。請先下載核對交流檔，釋放裝置磁碟空間後重試（勿清除網站資料）。':(e?.message||'本機資料庫無法讀寫');
}
function publish(next,status,err=''){
 const change=state!==status||failure!==err||JSON.stringify(rows)!==JSON.stringify(next);
 rows=next;state=status;failure=err;
 if(change)root.dispatchEvent(new Event('marketing:updated'));
}
async function refresh(){
 const serial=++generation;
 try{const data=sort(await loadDB()),next=merged(data);if(serial===generation){dbRows=data;publish(next,'ready');}return next;}
 catch(e){if(serial===generation){dbRows=[];publish([],'error',message(e));}return null;}
}
function readAll(){return rows.slice();}
function current(d=P.today()){return rows.find(c=>P.active(c,d))||null;}
async function save(raw){
 const value=P.validate(raw),old=legacy(),db=await open();
 // One atomic transaction: copy only missing legacy months and replace only the requested month.
 // Unrelated keys/records, including other applications' local data, are never removed.
 await transact(db,'readwrite',(table,done,fail)=>{
  const req=table.getAllKeys();
  req.onsuccess=()=>{try{
   const existing=new Set(req.result);
   for(const c of old)if(c.month!==value.month&&!existing.has(c.month))table.put(P.validate(c));
   // Check the current committed row inside the same write transaction; do
   // not let a phone-only or other partial import silently erase reviewed sections.
   const current=table.get(value.month);
   current.onsuccess=()=>{try{
    if(current.result)assertCoverage(P.validate(current.result),value);
    for(const c of old)if(c.month===value.month)assertCoverage(c,value);
    table.put(value);done(value);
   }catch(e){fail(e);}};
  }catch(e){fail(e);}};
 });
 // Verify committed content against the normalized payload; never report success on a failed readback.
 const records=await loadDB(),actual=records.find(c=>c.month===value.month);
 if(!actual||JSON.stringify(actual)!==JSON.stringify(value))throw Error('寫入後讀回核對失敗，請保留交流檔並重試');
 ++generation;dbRows=sort(records);publish(merged(dbRows),'ready');
 try{channel?.postMessage('updated');}catch{}
 return actual;
}
root.MarketingLocalStore={DB,TABLE,readAll,current,refresh,save,coverage,assertCoverage,state:()=>state,error:()=>failure,message};
try{if(root.BroadcastChannel){channel=new root.BroadcastChannel(DB);channel.onmessage=e=>{if(e.data==='updated')refresh();};}}catch{}
root.addEventListener('storage',e=>{if(e.key===P.KEY||e.key===null)refresh();});
root.addEventListener('focus',refresh);
root.addEventListener('pageshow',refresh);
root.document.addEventListener('visibilitychange',()=>{if(root.document.visibilityState==='visible')refresh();});
refresh();
})(window);
