'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const M = require('../daily-report-summary-model.js');
const date = '2099-10-02', store = '酒泉';
const saved = {date, store, seg:16, data:{a999:1}};
const draft = {date, store, seg:16, data:{a999:9}, cloudState:'local'};
test('cloud personal summary uses persisted content and omits local-only submissions', () => {
  const local = {[store]:{'合成甲':draft,'合成乙':draft}};
  const response = {status:'ok',data:{[store]:{'合成甲':saved}}};
  assert.deepEqual(M.personal(response,date,16,[store],local)[store],[{name:'合成甲',record:saved}]);
  assert.deepEqual(M.personal({status:'ok',data:{}},date,16,[store],local)[store],[]);
  assert.throws(()=>M.personal({status:'forbidden'},date,16,[store],local));
});

const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
test('reopening explanation preserves filled answers and does not send without step two', () => {
  const nodes = {personalStore:{value:store},personalName:{value:'合成甲'},fillDate:{value:date},
    p_improve_plan:{value:'保留既有答案'},personalFailSavedStatus:{style:{}},personalFailSection:{scrollIntoView(){}}};
  let toast, attempts=0, savedDraft=0;
  const pending={store,name:'合成甲',td:date,seg:16,data:{},failed:[]};
  const a=html.indexOf('function submitPersonalData('),b=html.indexOf('// 僅作單段文字提示',a);
  const ctx=vm.createContext({window:{_pPending:pending},document:{getElementById:id=>nodes[id]||{value:''}},
    PERSONAL_ITEMS:[{key:'a999',type:'count'}],personalSeg:16,validateReportCardInput:()=>true,
    showToast:v=>toast=v,savePersonalDraft:()=>savedDraft++,_savePersonalRecord:()=>attempts++});
  vm.runInContext(html.slice(a,b)+';submitPersonalData();',ctx);
  assert.equal(attempts,0);
  assert.equal(savedDraft,1);
  assert.equal(nodes.p_improve_plan.value,'保留既有答案');
  assert.match(toast,/尚未送出/);
});
test('storage failures stop before upload and do not create a success state', () => {
  const a=html.indexOf('function _savePersonalRecord('),b=html.indexOf('// ── 個人回報上雲',a);
  let uploaded=0, toast;
  const ctx=vm.createContext({reportSaves:{busy:()=>false,pending:()=>null},localStorage:{setItem(){throw Error('quota');}},
    _reviewKey:()=>'',showToast:v=>toast=v,_pushPersonalToCloud:()=>uploaded++});
  const result=vm.runInContext(html.slice(a,b)+`;_savePersonalRecord('酒泉','合成甲','2099-10-02',16,{},[],{});`,ctx);
  assert.equal(result,false);
  assert.equal(uploaded,0);
  assert.match(toast,/尚未送出/);
});

test('retry receipt refreshes the confirmed personal card and invalidates supervisor cache', async () => {
  const start=html.indexOf('async function _pushPersonalToCloud(');
  const end=html.indexOf('// ── 從雲端抓',start);
  const record={date,store,seg:16,name:'合成甲',ts:7,cloudState:'local'};
  const response={readback:{...record,_report_commit:{id:'receipt-id',at:'2099-10-02T09:00:00Z'}}};
  let local, invalidation, cardRefresh=0;
  const cached={[`${date}_16`]:{}};
  const ctx=vm.createContext({record, GAS_URL:'synthetic',personalSeg:16,
    reportSaves:{save:async (_payload,_revision,retryOnly)=>{assert.equal(retryOnly,true);return response;}},
    localStorage:{getItem:()=>null,setItem:(_key,value)=>local=JSON.parse(value),removeItem(){}},
    dailySummaryController:{invalidate:(...args)=>invalidation=args},_pCloudCache:cached,
    _loadReview:()=>record,_reviewKey:()=>'',_updateSummaryIndex(){},renderPersonal:()=>cardRefresh++,
    document:{getElementById:id=>({value:{personalStore:store,personalName:record.name,fillDate:date}[id]})},
    showToast(){},showReportSaveState:(_,state,detail)=>{throw Error(state+': '+detail);}
  });
  await vm.runInContext(html.slice(start,end)+';_pushPersonalToCloud(record.store, record.name, record.date, record.seg, record, true);',ctx);
  assert.deepEqual(invalidation,[date,16]);
  assert.equal(Object.keys(cached).length,0);
  assert.equal(cardRefresh,1);
  assert.equal(local.cloudState,'confirmed');
  assert.equal(local._report_commit.id,'receipt-id');
});
