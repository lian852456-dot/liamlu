'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const fixturePath=path.join(__dirname,'dashboard-password-roster-renewal.test.cjs'),m={exports:{}};
vm.runInNewContext(fs.readFileSync(fixturePath,'utf8').split('\ntest(')[0]+'\nmodule.exports={fixture,passwordLogin};',
 {require,module:m,exports:m.exports,__dirname,__filename:fixturePath,console,process,Buffer,Set,Map});
const {fixture,passwordLogin}=m.exports;
const call=(f,p)=>JSON.parse(f.ctx.privateDashboardGasBMaybePost_({postData:{type:'text/plain',contents:JSON.stringify(p)}}).text);
function setup({primary=false,awardRows=false,supervisorRole=false,authorityUntil}={}){
 const f=fixture();if(primary)f.props.set('DASHBOARD_TRUSTED_EMPLOYEE_ID','SYNTH002');
 if(authorityUntil){
  const key='DASHBOARD_AUTH_B_CONFIG_V1',config=JSON.parse(f.props.get(key));
  config.authority.validUntil=authorityUntil;f.props.set(key,JSON.stringify(config));
 }
 if(supervisorRole)f.rows.DashboardUsers[2][3]='督導';
 f.ctx.privateDashboardBVerifyPassword_=()=>true;
 const device='SYNTHETIC_BUNDLE_DEVICE',login=call(f,passwordLogin('SYNTH002',device,'SYNTHETIC_PASSWORD','SYNTHETIC_BUNDLE_REQUEST','a'));
 assert.equal(login.status,'ok');let reads=0;
 f.ctx.privateDashboardSnapshot=()=>{
  assert.equal(f.held(),true);reads++;
  return f.ctx.privateDashboardBMeasure_('privateDrive',()=>{
   const snapshot={marker:'SYNTHETIC_PRIVATE'};
   if(awardRows)snapshot.awardsBattle={
    data_as_of_date:'2026-11-07',processing_run_id:'synthetic-awards',
    source_files:{person:{source_data_date:'2026-11-07',run_id:'synthetic-awards',sha256:'a'.repeat(64)}},
    stores:[{store:f.rows.DashboardUsers[2][2]},{store:'測試門市'}],
    person_awards:[
     {emp_id:'SYNTH002',store:f.rows.DashboardUsers[2][2],name:'甲＊',actual_total:50,projected:110,award:'Y'},
     {emp_id:'SYNTH003',store:'測試門市',name:'未遮罩的合成姓名',actual_total:70,projected:100,award:'N'},
    ],
   };
   return snapshot;
  });
 };
 f.ctx.kpiCalcLatestDataFile=()=>{assert.equal(f.held(),true);reads++;return f.ctx.privateDashboardBMeasure_('kpiLocate',()=>({getBlob:()=>({getDataAsString:()=>JSON.stringify({meta:{marker:'SYNTHETIC_KPI'},stores:[],persons:[]})})}));};
 return {f,login,device,reads:()=>reads,read:extra=>call(f,{action:'employee_dashboard_read',deviceId:device,token:login.token,...extra})};
}
test('awards response uses the authenticated subject and limits personal data for each role',()=>{
 for(const [primary,supervisorRole,mode] of [[false,false,'member'],[false,true,'member'],[true,false,'member'],[true,true,'supervisor']]){
  const h=setup({primary,supervisorRole,awardRows:true}), result=h.read();
  assert.equal(result.status,'ok');
  const awards=result.privateResult.snapshot.awardsBattle;
  assert.equal(awards.viewer.mode,mode);
  assert.equal(result.privateResult.profile.role,'employee');
  const text=JSON.stringify(awards);
  for(const forbidden of ['person_awards','emp_id','SYNTH002','SYNTH003','未遮罩的合成姓名'])assert.equal(text.includes(forbidden),false);
  if(mode==='supervisor'){
   assert.deepEqual(awards.viewer.actual,{amount:70,leaders:['未＊']});
   assert.deepEqual(awards.viewer.projected,{amount:110,leaders:['甲＊']});
  }else{
   assert.deepEqual(awards.viewer.actual,{amount:50,rank:2,gap:20});
   assert.deepEqual(awards.viewer.projected,{amount:110,rank:1,gap:0});
  }
  const ownStore = h.f.rows.DashboardUsers[2][2];
  assert.deepEqual(awards.viewer.rankings.actual,[
   {name:'未＊',store:'測試門市',amount:70,eligible:false,rank:1,gap:0,self:false},
   {name:'甲＊',store:ownStore,amount:50,eligible:true,rank:2,gap:20,self:mode==='member'},
  ]);
  assert.deepEqual(awards.viewer.rankings.projected.map(row=>[row.name,row.rank,row.gap]),[['甲＊',1,0],['未＊',2,10]]);
  assert.deepEqual(h.read({employeeId:'SYNTH003'}),{status:'error',code:'B_AUTH_DENIED'});
 }
});
test('personal leaderboard preserves ties and zero, and suppresses unverified district data',()=>{
 const h=setup();
 const fixture=()=>({awardsBattle:{
  data_as_of_date:'2026-11-07',processing_run_id:'synthetic-awards',
  source_files:{person:{source_data_date:'2026-11-07',run_id:'synthetic-awards',sha256:'a'.repeat(64)}},
  stores:[{store:'台北甲店'}],
  person_awards:[
   {emp_id:'A',store:'甲店',name:'甲＊',actual_total:50,projected:100},
   {emp_id:'B',store:'甲店',name:'乙＊',actual_total:50,projected:null},
   {emp_id:'C',store:'甲店',name:'丙＊',actual_total:0,projected:0},
  ],
 }});
 const project=(snapshot,id='C')=>JSON.parse(JSON.stringify(
  h.f.ctx.privateDashboardAwardsForViewer_(snapshot,id,'甲店',false).awardsBattle));
 const valid=project(fixture());
 assert.deepEqual(valid.viewer.rankings.actual.map(row=>[row.rank,row.amount,row.gap,row.self]),[[1,50,0,false],[1,50,0,false],[3,0,50,true]]);
 assert.equal(valid.viewer.rankings.projected,undefined);
 for(const mutate of [
  value=>{value.source_files.person.run_id='wrong';},
  value=>{value.person_awards[0].store='外區';},
  value=>{value.person_awards[0].emp_id='C';},
 ]){
  const invalid=fixture();
  mutate(invalid.awardsBattle);
  assert.equal(project(invalid).viewer.rankings,undefined);
 }
 const anonymous=project(fixture(),'');
 assert.equal(anonymous.viewer,undefined);
 assert.equal(anonymous.person_awards,undefined);
});
test('bundle retains both strict read projections under one unchanged owner lock and fixed lease',()=>{
 for(const primary of [false,true]){
  const h=setup({primary}),r=h.read();assert.equal(r.status,'ok');assert.equal(r.expiresAt,h.login.expiresAt);assert.equal(r.phoneEligible,primary);
  assert.equal(r.privateResult.snapshot.marker,'SYNTHETIC_PRIVATE');assert.equal(r.kpiResult.data.meta.marker,'SYNTHETIC_KPI');
  for(const child of [r.privateResult,r.kpiResult]){assert.equal(child.status,'ok');assert.equal(child.trustSource,'password-bound');assert.equal(child.profile.role,'employee');assert.equal(child.profile.isTrusted,false);}
  for(const stage of ['lockWait','strictNative','privateDrive','kpiLocate','kpiBlob','flush'])assert.equal(r.serverTiming.filter(x=>x.name===stage).length,1,stage);
  assert.equal(r.serverTiming.filter(x=>x.name==='resultValidation').length,2);assert.equal(h.reads(),2);assert.equal(h.f.held(),false);
  const text=JSON.stringify(r);for(const secret of [h.device,h.login.token,'SYNTHETIC_PASSWORD'])assert.equal(text.includes(secret),false);
 }
});
test('bundle rejects invalid device, inactive/revoked roster, native revoke, epoch and binding drift before any data read',()=>{
 for(const scenario of ['device','inactive','revoked','native','epoch','binding','admin-reset','extra-reader']){
  const h=setup(),{f}=h;let extra={};
  if(scenario==='device')extra.deviceId='SYNTHETIC_WRONG_DEVICE';
  if(scenario==='inactive'||scenario==='revoked')f.rows.DashboardUsers[2][4]=scenario;
  if(scenario==='native')f.ctx.privateDashboardAdminRevoke({adminSecret:'SYNTHETIC_ADMIN_ONLY',employeeId:'SYNTH002'});
  if(scenario==='epoch'){const k='DASHBOARD_AUTH_B_CONFIG_V1',v=JSON.parse(f.props.get(k));v.epoch++;f.props.set(k,JSON.stringify(v));}
  if(scenario==='binding'){const k='DASHBOARD_AUTH_B_BIND_V1',v=JSON.parse(f.props.get(k));v.bindings.SYNTH002[1]++;f.props.set(k,JSON.stringify(v));}
  if(scenario==='admin-reset')assert.equal(call(f,{action:'employee_admin_reset_device',adminSecret:'SYNTHETIC_ADMIN_ONLY',employeeId:'SYNTH002'}).status,'ok');
  if(scenario==='extra-reader')extra.kind='WORK';
  assert.deepEqual(h.read(extra),{status:'error',code:'B_AUTH_DENIED'},scenario);assert.equal(h.reads(),0,scenario);assert.equal(f.held(),false);
 }
});
test('bundle never returns a partial projection or data that expires during the two reads',()=>{
 for(const scenario of ['invalid-kpi','secret-private','expiry']){
  const h=setup(),{f}=h;
  if(scenario==='invalid-kpi')f.ctx.kpiCalcLatestDataFile=()=>({getBlob:()=>({getDataAsString:()=>JSON.stringify({meta:{}})})});
  if(scenario==='secret-private')f.ctx.privateDashboardSnapshot=()=>({password:'FORBIDDEN'});
  if(scenario==='expiry'){
   let time=Date.now();f.ctx.Date=class extends Date{static now(){return time;}};
   const original=f.ctx.kpiCalcLatestDataFile;f.ctx.kpiCalcLatestDataFile=()=>{const file=original();time=h.login.expiresAt;return file;};
  }
  assert.deepEqual(h.read(),{status:'error',code:'B_AUTH_DENIED'},scenario);assert.equal(f.held(),false);
 }
});
test('client coalesces bundle reads, rejects deadline drift and blocks late data after logout',async()=>{
 const clientSource=fs.readFileSync(path.join(__dirname,'../GasBClient.js'),'utf8'),pending=[],actions=[];
 let deadline=Date.now()+1700000;
 const ctx={crypto:require('node:crypto').webcrypto,AbortController,setTimeout,clearTimeout,Date,fetch:async(_,opts)=>{
  const p=JSON.parse(opts.body);actions.push(p.action);
  if(p.action==='employee_login')return {ok:true,json:async()=>({status:'ok',token:'B1_a_'+'a'.repeat(64),expiresAt:deadline,trustSource:'password-bound'})};
  if(p.action==='employee_logout')return {ok:true,json:async()=>({status:'ok'})};
  return new Promise(resolve=>pending.push({signal:opts.signal,resolve:(change={})=>resolve({ok:true,json:async()=>({status:'ok',expiresAt:deadline,trustSource:'password-bound',phoneEligible:false,privateResult:{status:'ok'},kpiResult:{status:'ok'},...change})})}));
 }};vm.createContext(ctx);vm.runInContext(clientSource,ctx);
 const client=ctx.createDashboardBClient('https://script.google.com/macros/s/ABCDEFGHIJKLMNOPQRST/exec');
 await client.login('SYNTHETIC','synthetic-device','synthetic-password');
 const a=client.readBundle(),b=client.readBundle();assert.equal(actions.filter(x=>x==='employee_dashboard_read').length,1);
 pending[0].resolve();await Promise.all([a,b]);
 const drift=client.readBundle(),denied=assert.rejects(drift,/B_AUTH_DENIED/);pending[1].resolve({expiresAt:deadline+1});await denied;
 const late=client.readBundle(),stale=assert.rejects(late,/B_CONTEXT_CHANGED/);await client.logout();assert.equal(pending[2].signal.aborted,true);pending[2].resolve();await stale;
});

test('battle-only view survives 30 minutes, restores and refreshes until exactly 24 hours from login',async()=>{
 const day=86400000,short=1800000,h=setup({authorityUntil:Date.now()+2*day});
 const base=h.login.expiresAt-short;
 let time=base;
 h.f.ctx.Date=class extends Date{static now(){return time;}};
 const url='https://script.google.com/macros/s/ABCDEFGHIJKLMNOPQRST/exec';
 const key='north12b_password_session_v1',values=new Map();
 const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 storage.setItem(key,JSON.stringify({v:1,owner:url,logoutEpoch:'',deviceId:h.device,token:h.login.token,
  expiresAt:h.login.expiresAt,battleViewAvailable:h.login.battleViewAvailable}));
 const requests=[];
 const ctx=vm.createContext({AbortController,setTimeout,clearTimeout,fetch:async(_,opts)=>{
  const payload=JSON.parse(opts.body);requests.push(payload);
  return {ok:true,json:async()=>call(h.f,payload)};
 }});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../GasBClient.js'),'utf8'),ctx);
 const client=battleView=>ctx.createDashboardBClient(url,{storage,battleView,now:()=>time});
 const view=client(true);assert.equal(view.restore(h.device).expiresAt,base+short);
 const ledgerKey='DASHBOARD_AUTH_B_SESS_V1_'+h.login.token.split('_')[1];
 const originalLedger=h.f.props.get(ledgerKey);
 const bundle=await view.readBundle();assert.equal(view.acceptBattleLease(bundle),base+day);
 assert.equal(h.f.props.get(ledgerKey),originalLedger);
 time=base+day-1;
 assert.equal(client(false).restore(h.device),null);
 const restored=client(true);assert.equal(restored.restore(h.device).expiresAt,base+day);
 assert.equal(requests.length,1);
 assert.equal((await restored.readBundle()).battleExpiresAt,base+day);
 for(const action of ['employee_session','employee_private_read','employee_kpi_read','employee_phone_enroll']){
  assert.equal(call(h.f,{action,token:h.login.token,deviceId:h.device}).status,'error');
 }
 assert.equal(h.read().status,'error');assert.equal(h.read({includeReports:true}).status,'error');
 assert.equal(h.read({includeReports:true,battleView:true}).status,'error');
 time=base+day;
 assert.equal(client(true).restore(h.device),null);assert.equal(h.read({battleView:true}).status,'error');
});

test('battle access respects the authority deadline and explicit logout after the ordinary login expires',()=>{
 const h=setup(),key='DASHBOARD_AUTH_B_CONFIG_V1',until=JSON.parse(h.f.props.get(key)).authority.validUntil;
 assert.equal(h.read({battleView:true}).battleExpiresAt,until);
 h.f.ctx.Date=class extends Date{static now(){return h.login.expiresAt+1;}};
 assert.equal(call(h.f,{action:'employee_logout',token:h.login.token,deviceId:h.device}).status,'ok');
 assert.equal(h.read({battleView:true}).status,'error');
});

test('feedback grant is fixed at 12 hours, allows only feedback and respects device, roster and logout',async()=>{
 const day=86400000,half=1800000,ttl=43200000,h=setup({authorityUntil:Date.now()+2*day});
 const base=h.login.expiresAt-half;let time=base;
 h.f.ctx.Date=class extends Date{static now(){return time;}};
 const dayString='2026-12-18',storeCode='DNB10440';
 let operations=0;
 h.f.ctx.renewalFeedbackOperation_=(p,viewer)=>{
  operations++;assert.equal(viewer.store,h.f.rows.DashboardUsers[2][2]);
  return {status:'ok',schema:'renewal-feedback/v1',day:p.day,store:storeCode,home:storeCode,supervisor:false,stores:[],batches:[]};
 };
 const url='https://script.google.com/macros/s/ABCDEFGHIJKLMNOPQRST/exec',key='north12b_password_session_v1',values=new Map();
 const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 storage.setItem(key,JSON.stringify({v:1,owner:url,logoutEpoch:'',deviceId:h.device,token:h.login.token,
  expiresAt:h.login.expiresAt,battleViewAvailable:true}));
 const ctx=vm.createContext({AbortController,setTimeout,clearTimeout,fetch:async(_,opts)=>({ok:true,json:async()=>call(h.f,JSON.parse(opts.body))})});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../GasBClient.js'),'utf8'),ctx);
 const client=(feedbackView=false)=>ctx.createDashboardBClient(url,{storage,feedbackView,now:()=>time});
 const first=client(true);assert.equal(first.restore(h.device).expiresAt,base+half);
 const data={day:dayString,store:storeCode},read=()=>first.renewalFeedback('read',data);
 const saved=JSON.parse(storage.getItem(key)); const ledgerKey='DASHBOARD_AUTH_B_SESS_V1_'+h.login.token.split('_')[1],ledger=h.f.props.get(ledgerKey);
 const response=await read();assert.equal(response.feedbackExpiresAt,base+ttl);assert.equal(first.acceptFeedbackLease(response),base+ttl);
 assert.equal(h.f.props.get(ledgerKey),ledger);assert.equal(JSON.parse(storage.getItem(key)).expiresAt,saved.expiresAt);
 time=base+half+1;assert.equal(client().restore(h.device),null);assert.ok(storage.getItem(key));
 const restored=client(true);assert.equal(restored.restore(h.device).expiresAt,base+ttl);
 assert.equal((await restored.renewalFeedback('save',{...data,version:0,rows:[]})).feedbackExpiresAt,base+ttl);
 assert.equal((await restored.renewalFeedback('read',data)).feedbackExpiresAt,base+ttl);
 await assert.rejects(restored.readBundle(),/B_AUTH_DENIED/);
 const direct=(action,extra={})=>call(h.f,{action,deviceId:h.device,token:h.login.token,...extra});
 for(const action of ['employee_session','employee_private_read','employee_kpi_read','employee_deputy_review_read','employee_dashboard_read'])assert.equal(direct(action).status,'error');
 assert.equal(direct('employee_renewal_feedback_read',{...data,deviceId:'OTHER_SYNTHETIC_DEVICE'}).status,'error');
 assert.equal(operations,3);
 time=base+ttl-1;assert.equal((await restored.renewalFeedback('read',data)).feedbackExpiresAt,base+ttl);
 const localProof=storage.getItem(key);
 const logoutClient=client();assert.equal(logoutClient.restore(h.device),null);await logoutClient.logout();
 assert.equal(direct('employee_renewal_feedback_read',data).status,'error');
 storage.setItem(key,localProof);time=base+ttl;assert.equal(client(true).restore(h.device),null);
});

test('feedback cannot mint from a battle-only proof; expired feedback save is denied even with battle grant',()=>{
 const day=86400000,half=1800000,ttl=43200000;
 for(const firstRead of [false,true]){
  const h=setup({authorityUntil:Date.now()+2*day}),base=h.login.expiresAt-half;let time=base;
  h.f.ctx.Date=class extends Date{static now(){return time;}};
  h.f.ctx.renewalFeedbackOperation_=p=>({status:'ok',schema:'renewal-feedback/v1',day:p.day});
  const req=(action,extra={})=>call(h.f,{action,token:h.login.token,deviceId:h.device,...extra});
  const data={day:'2026-12-18',store:'DNB10440'};
  assert.equal(h.read({battleView:true}).status,'ok');
  if(firstRead)assert.equal(req('employee_renewal_feedback_read',data).feedbackExpiresAt,base+ttl);
  time=base+(firstRead?ttl:half+1);
  const read=req('employee_renewal_feedback_read',data);
  assert.equal(read.status,'ok');assert.equal(read.feedbackExpiresAt,undefined);
  assert.equal(req('employee_renewal_feedback_save',{...data,version:0,rows:[]}).status,'error');
 }
});

test('feedback rejects stale or ineligible proof and clamps lease to authority end',()=>{
 const h=setup({authorityUntil:Date.now()+7200000}),base=h.login.expiresAt-1800000;let time=base;
 h.f.ctx.Date=class extends Date{static now(){return time;}};
 h.f.ctx.renewalFeedbackOperation_=p=>({status:'ok',schema:'renewal-feedback/v1',day:p.day});
 const req=()=>call(h.f,{action:'employee_renewal_feedback_read',token:h.login.token,deviceId:h.device,day:'2026-12-18',store:'DNB10440'});
 const end=JSON.parse(h.f.props.get('DASHBOARD_AUTH_B_CONFIG_V1')).authority.validUntil;
 assert.equal(req().feedbackExpiresAt,end);
 time=h.login.expiresAt+1;
 h.f.rows.DashboardUsers[2][4]='inactive';assert.equal(req().status,'error');
 time=end;assert.equal(req().status,'error');
});
