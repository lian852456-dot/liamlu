'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
const helpers = html.slice(html.indexOf('function parseManagementFocus('), html.indexOf('function getFormData('));
const storage = html.slice(html.indexOf('async function saveToStorage('), html.indexOf('function pct('));
const valid = { aq999:0, aq1399:0, haosu:0, rt1399:0, rt999:0, insurance_num:0, insurance_den:2, insurance_pct:0, management_focus_json:JSON.stringify({op_online:0,op_accum:0,op_target:0,mycharge_clicked:0,mycharge_tagged:0,mycharge_pct:null}) };
function api(extra = {}) {
  const context = { ...extra };
  vm.runInNewContext(helpers, context);
  return context;
}

test('empty counts are blocked while explicitly entered zero counts are accepted', () => {
  const c = api();
  assert.equal(c.closingReportIssues(valid, 21).length, 0);
  for (const key of ['aq999','aq1399','haosu','rt1399','rt999','insurance_num','insurance_den']) {
    for (const value of [null, undefined, '', ' ', NaN, Infinity, -1, true]) {
      assert.ok(c.closingReportIssues({...valid, [key]:value}, 21).some(issue => issue.key === key), key);
    }
  }
  assert.equal(c.closingReportIssues({}, 16).length, 0, 'afternoon partial reports remain available');
});

test('insurance zero numerator/denominator is valid without inventing a zero percentage', () => {
  const c = api();
  const data = {...valid, insurance_den:0, insurance_pct:null};
  assert.equal(c.closingReportIssues(data, 21).length, 0);
  assert.equal(data.insurance_pct, null);
  assert.ok(c.closingReportIssues({...data, insurance_pct:100}, 21).length);
});

test('inconsistent insurance data cannot be submitted as a complete report', () => {
  const c = api();
  assert.ok(c.closingReportIssues({...valid, insurance_num:3}, 21).length);
  assert.ok(c.closingReportIssues({...valid, insurance_num:1, insurance_pct:0}, 21).length);
  assert.equal(c.closingReportIssues({...valid, insurance_num:1, insurance_den:3, insurance_pct:33.3}, 21).length, 0);
});

test('management focus is required at 21:00 and MyCharge clicked cannot exceed tagged', () => {
  const c = api();
  const missing={...valid,management_focus_json:JSON.stringify({op_online:1,op_accum:null,op_target:3,mycharge_clicked:1,mycharge_tagged:2,mycharge_pct:50})};
  assert.ok(c.closingReportIssues(missing,21).some(issue=>issue.label==='OP 累積'));
  const invalid={...valid,management_focus_json:JSON.stringify({op_online:1,op_accum:2,op_target:3,mycharge_clicked:3,mycharge_tagged:2,mycharge_pct:150})};
  assert.ok(c.closingReportIssues(invalid,21).some(issue=>/不可大於/.test(issue.label)));
});

test('formal readback must match the requested date, store, segment and all closing fields', () => {
  const c = api();
  const date = '2026-12-22', store = '酒泉';
  const row = {...valid, date, store, seg:21};
  const response = {status:'ok', data:{[store]:row}};
  c.assertClosingReportReadback(response, date, store, 21, valid);
  for (const patch of [{date:'2026-12-21'}, {store:'永吉'}, {seg:16}, {aq999:''}, {haosu:2}, {insurance_pct:50}]) {
    assert.throws(() => c.assertClosingReportReadback({status:'ok', data:{[store]:{...row,...patch}}}, date, store, 21, valid));
  }
  assert.throws(() => c.assertClosingReportReadback({status:'error', data:{[store]:row}}, date, store, 21, valid));
});

test('write success alone cannot update local shadow when closing readback is inconsistent', async () => {
  const date = '2026-12-22', store = '酒泉';
  let writes = 0, calls = 0;
  const c = api({
    GAS_URL:'mock', _cache:{}, showToast() {}, cacheKey:()=> 'mock',
    writeLocalShadow() { writes++; },
    async privateDashboardPost(payload) {
      calls++;
      if (payload.action === 'write') return {
        status:'ok', rowWritten:true, spreadsheetId:'mock', sheetName:'回報資料',
        date, store, seg:21, readbackMatches:true
      };
      return {status:'ok', data:{[store]:{...valid,date,store,seg:21,aq999:''}}};
    }
  });
  vm.runInNewContext(storage, c);
  await assert.rejects(c.saveToStorage(date, store, 21, valid), /讀回不一致/);
  assert.equal(calls, 2);
  assert.equal(writes, 0);
  assert.equal(Object.keys(c._cache).length, 0);
});

test('missing closing fields are rejected before writing any formal data', async () => {
  let calls = 0;
  const c = api({GAS_URL:'mock', privateDashboardPost() { calls++; }});
  vm.runInNewContext(storage, c);
  await assert.rejects(c.saveToStorage('2026-12-22','酒泉',21,{...valid,aq999:null}), /A999/);
  assert.equal(calls, 0);
});

test('complete persisted closing report updates local state only after readback', async () => {
  const date='2026-12-22', store='酒泉';
  const actions=[];
  const c=api({
    GAS_URL:'mock', _cache:{}, cacheKey:()=> 'mock',
    writeLocalShadow() { actions.push('shadow'); },
    async privateDashboardPost(payload) {
      actions.push(payload.action);
      return payload.action === 'write' ? {
        status:'ok', rowWritten:true, spreadsheetId:'mock', sheetName:'回報資料',
        date,store,seg:21,readbackMatches:true
      } : {status:'ok',data:{[store]:{...valid,date,store,seg:21}}};
    }
  });
  vm.runInNewContext(storage,c);
  assert.equal(await c.saveToStorage(date,store,21,valid),true);
  assert.deepEqual(actions,['write','read','shadow']);
  assert.equal(c._cache.mock[store].aq999,0);
});

test('save button stops missing data before the zero-case explanation modal', async () => {
  let modal=0, saves=0, focused;
  const error={hidden:true,textContent:''};
  const c=api({
    GAS_URL:'mock',currentSeg:21,_zeroPending:null,
    getSelectedStore:()=> '酒泉',getFormData:()=> ({...valid,aq999:null}),
    document:{getElementById(id) {
      if(id==='closingReportError') return error;
      if(id==='fillDate') return {value:'2026-12-22'};
      if(id==='f_cobranded_card') return {value:'',validity:{badInput:false}};
      return {focus() {focused=id;}};
    }},
    showToast() {}, openZeroModal() {modal++;}, _doSave() {saves++;}
  });
  const start=html.lastIndexOf('async function saveData()');
  vm.runInNewContext(html.slice(start,html.indexOf('async function _doSave(',start)),c);
  await c.saveData();
  assert.equal(modal,0);
  assert.equal(saves,0);
  assert.equal(error.hidden,false);
  assert.match(error.textContent,/A999/);
  assert.equal(focused,'f_aq999');
});

const strictDate='2026-12-24';
const completeStrict={...valid,kpi:0,rank:0,cobranded_card:0,early_renew:0,rt_close_num:0,rt_close_den:0,rt_close_pct:null,'5g':0,aq_ttl:0,rt_pts:0,special_renew:0,premium_renew:0,acc:0,film:0,insurance:0,myvideo:0,apple_google:0,hbo:0,netflix:0,management_focus_json:JSON.stringify({...JSON.parse(valid.management_focus_json),cyber_insurance:0,mobile_assurance:0})};
test('both periods require all manual fields; explicit zero is valid, derived 0/0 stays blank',()=>{
 const c=api();
 for(const seg of [16,21]) {
  assert.equal(c.closingReportIssues(completeStrict,seg,strictDate).length,0);
  for(const key of ['aq999','kpi','rank','cobranded_card','acc','netflix','rt_close_num','rt_close_den']){
   for(const value of [null,'',-1]) assert.ok(c.closingReportIssues({...completeStrict,[key]:value},seg,strictDate).some(i=>i.key===key),key);
  }
  const mg=JSON.parse(completeStrict.management_focus_json);
  for(const key of ['op_online','mycharge_clicked','cyber_insurance','mobile_assurance']){
   for(const value of [null,'',-1]) assert.ok(c.closingReportIssues({...completeStrict,management_focus_json:JSON.stringify({...mg,[key]:value})},seg,strictDate).some(i=>i.key==='mgmt_'+key),key);
  }
  assert.ok(c.closingReportIssues({...completeStrict,rt_close_num:2,rt_close_den:1},seg,strictDate).some(i=>/分子不可大於分母/.test(i.label)));
 }
});
test('modern missing fields cannot reach write transport in either period',async()=>{
 let calls=0;const c=api({GAS_URL:'mock',privateDashboardPost(){calls++;}});
 vm.runInNewContext(storage,c);
 for(const seg of [16,21])await assert.rejects(c.saveToStorage(strictDate,'酒泉',seg,{...completeStrict,acc:null}),/配件/);
 assert.equal(calls,0);
});
