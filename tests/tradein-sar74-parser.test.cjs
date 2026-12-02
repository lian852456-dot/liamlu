'use strict';
// All rows and identities below are independently invented synthetic data.
// The legacy fixture uses placeholders for unused labels.
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../tradein-performance-core.js');
const Ref=require('./tradein-reference-fixture.cjs');
const header=()=>{
 const h=Array.from({length:30},(_,i)=>'合成欄'+i);
 Object.assign(h,{0:'序號',1:'店點代碼',3:'區域別',4:'日期',6:'專案類別',11:'回收代碼/IMEI',17:'銷貨單號',23:'員工編號',26:'取消交易日期'});
 return h;
};
const row=(serial=1,extra={})=>{
 const r=Array(30).fill('');
 Object.assign(r,{0:String(serial),1:'DNB10168',3:'北一二B',4:'1151002',6:'RT',11:'SYN-REC-'+serial,17:'000SYN-ORDER-'+serial,23:'0A1B2'},extra);return r;
};
const cell=v=>/[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
const csv=(rows,h=header(),preamble='日期 :,115/10/01 - 115/10/09,列印日期 :,26年10月10日 11:23',footer=true)=>{
 const tail=Array(30).fill('');tail[13]='主管:';tail[18]='製表:';
 return '\uFEFF'+preamble+'\r\n'+[h,...rows,...(footer?[tail]:[])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
};
const build=parsed=>{const input={...parsed,source_sha256:'e'.repeat(64),complete_nine_stores:true};return C.build(input,[],Ref.reference(input));};
test('30-column schema resolves order 17 / employee 23 / cancellation 26 and sparse footer 18',()=>{
 const parsed=C.parseSar74(csv([row()]));
 assert.deepEqual(parsed.records,[{store_code:'DNB10168',trade_date:'2026-10-02',project:'RT',source_employee_id:'0A1B2',recycle_code:'SYN-REC-1',order_number:'000SYN-ORDER-1',cancel_date:null}]);
 assert.equal(parsed.source_start,'2026-10-01');assert.equal(parsed.source_end,'2026-10-09');
 assert.equal(parsed.status_as_of_date,'2026-10-10');assert.equal(parsed.complete_nine_stores,false);
 assert.throws(()=>C.build({...parsed,source_sha256:'e'.repeat(64)},[]),/涵蓋/);
});
test('field mapping follows labels after all columns are reordered',()=>{
 const h=header(),r=row(),order=Array.from({length:30},(_,i)=>29-i);
 assert.deepEqual(C.parseSar74(csv([order.map(i=>r[i])],order.map(i=>h[i]))).records,C.parseSar74(csv([r])).records);
});
const officialHeader=[
 '序號','店點代碼','門市名稱','區域別','日期','客戶門號','專案類別','專案代碼','舊機折抵金額',
 '回收舊機料號','回收舊機品名','回收代碼/IMEI','回收折抵帳金/MOMO紅利金單號  ',
 '回收折抵帳金/MOMO紅利金金額','回收折抵帳單金門號','MOMO會員編號','銷貨單號','銷貨單金額',
 '預繳款折抵金額','專案機料號','專案機品名','員工編號','銷貨員','SUBID','取消交易日期','覆核人員ID','覆核人員'
];
const officialRow={
 序號:'1',店點代碼:'DNB10168',區域別:'北一二B',日期:'1151201',專案類別:'RT',專案代碼:'P123',
 舊機折抵金額:'1,000',回收舊機品名:'(舊機)APPLE iPhone 15 128G', '回收代碼/IMEI':'SYN-REC',
 銷貨單號:'000SYN-ORDER',銷貨單金額:'4,000',專案機品名:'SYN Phone',員工編號:'0A1B2',取消交易日期:'1151202'
};
function officialCsv(blanks){
 const h=officialHeader.slice();
 for(const index of blanks)h.splice(index,0,'');
 const r=h.map(name=>officialRow[name]??'');
 const footer=Array(h.length).fill('');footer[13]='主管:';footer[19]='製表:';
 const encode=(names=h,record=r)=>csv([record,footer],names,'日期 :,(115/12/01 - ,115/12/02),列印日期 :,,,26年12月02日 11:39',false);
 return {h,r,encode};
}
test('official SAR74 named fields survive blank layout columns at different positions',()=>{
 for(const blanks of [[13,16,19],[],[0,6,25,30]]){
  const p=C.parseSar74(officialCsv(blanks).encode());
  assert.equal(p.header_column_count,27+blanks.length);
  assert.equal(p.source_end,'2026-12-02');
  assert.equal(p.has_transaction_details,true);
  assert.deepEqual(p.records,[{
   store_code:'DNB10168',trade_date:'2026-12-01',project:'RT',source_employee_id:'0A1B2',
   recycle_code:'SYN-REC',order_number:'000SYN-ORDER',cancel_date:'2026-12-02',recycle_model:'(舊機)APPLE iPhone 15 128G',
   project_code:'P123',tradein_credit:1000,project_model:'SYN Phone',sales_order_amount:4000
  }]);
 }
});
test('official padded SAR74 rejects a missing or duplicate header and data in an unnamed column',()=>{
 const {h,r,encode}=officialCsv([13,16,19]);
 for(const label of ['', '店點代碼']){
  const changed=h.slice();changed[24]=label;
  assert.throws(()=>C.parseSar74(encode(changed)),/無法辨識 SAR74 欄位/);
 }
 r[19]='shifted';
 assert.throws(()=>C.parseSar74(encode()),/空白表頭欄位含有資料/);
});
test('employee/recycle/order codes preserve zeros, letters and case without numeric or prefix conversion',()=>{
 const p=C.parseSar74(csv([row(1,{23:'a0B2c',11:'000SYNREC',17:'000SYNORDER'})]));
 assert.equal(p.records[0].source_employee_id,'a0B2c');assert.equal(p.records[0].recycle_code,'000SYNREC');assert.equal(p.records[0].order_number,'000SYNORDER');
 assert.notEqual(p.records[0].source_employee_id,'55a0B2c');
});
test('CSV quotes, escaped quotes, CRLF, BOM and Excel text wrappers do not change identifiers',()=>{
 const p=C.parseSar74(csv([row(1,{11:'SYN,"REC',17:'="000SYNORDER"',23:'="0A1B2"',4:'="1151002"'})]));
 assert.equal(p.records[0].recycle_code,'SYN,"REC');assert.equal(p.records[0].order_number,'000SYNORDER');assert.equal(p.records[0].source_employee_id,'0A1B2');
 assert.throws(()=>C.parseSar74('"unfinished'),/引號/);
});
test('missing, duplicate, empty, altered labels and non-30-column headers fail closed',()=>{
 for(const mutate of [h=>h.pop(),h=>h.push('extra'),h=>h[23]='未知員工',h=>h[24]='員工編號',h=>h[2]='']){
  const h=header();mutate(h);assert.throws(()=>C.parseSar74(csv([row()],h)),/欄位/);
 }
 assert.throws(()=>C.parseSar74(csv([header(),row()])),/欄位/);
 assert.throws(()=>C.parseSar74('| 序號 | 店點代碼 | 日期 |\n|---|---|---|\n|1|DNB10168|1151002|'),/欄位/);
});
test('invalid row counts, unknown footer contents and serial conflicts are rejected',()=>{
 assert.throws(()=>C.parseSar74(csv([row().slice(0,29)])),/欄位/);
 const tail=Array(30).fill('');tail[13]='主管:';tail[18]='製表:';tail[20]='unknown content';
 assert.throws(()=>C.parseSar74(csv([row(),tail],header(),undefined,false)),/序號/);
 for(const serial of ['0','-1','1.5','NaN','9007199254740992'])assert.throws(()=>C.parseSar74(csv([row(1,{0:serial})])),/序號/);
 assert.throws(()=>C.parseSar74(csv([row(1),row(1,{11:'SYN-SECOND'})])),/序號/);
});
test('only structurally valid store/region/employee identifiers are accepted',()=>{
 for(const extra of [{1:'10168'},{1:'DNB1016'},{3:'其他區'},{23:'1234'},{23:'123456'},{23:'0A B2'},{23:'0A-B2'},{23:''}])assert.throws(()=>C.parseSar74(csv([row(1,extra)])));
 const p=C.parseSar74(csv([row(1,{1:'DNB10174'})]));assert.equal(p.records[0].store_code,'DNB10174');
 assert.equal(build(p).stores.find(s=>s.store==='通化').total_units,1);
 const legacy=C.parseSar74(csv([row(1,{1:'DNB10059'})]));assert.throws(()=>build(legacy),/店碼/);
 assert.equal(C.STORES.find(s=>s[1]==='通化')[0],'DNB10174');
});
test('different recycler keys on the same sales order remain separate; duplicate recycler rows count once',()=>{
 const p=C.parseSar74(csv([row(1,{17:'SYN-SAME-ORDER'}),row(2,{17:'SYN-SAME-ORDER'}),row(3,{11:'SYN-REC-1',17:'SYN-SAME-ORDER'})]));
 assert.equal(p.records.length,3);assert.equal(new Set(p.records.map(r=>r.order_number)).size,1);
 const s=build(p);assert.equal(s.summary.total_units,2);assert.equal(s.summary.duplicate_rows,1);assert.equal(s.summary.pending_identity_units,2);
});
test('same recycler key with different order/project/employee remains a whole-batch conflict',()=>{
 for(const extra of [{17:'SYN-OTHER-ORDER'},{6:'AQNP'},{23:'0A1B3'}]){
  const p=C.parseSar74(csv([row(1),row(2,{11:'SYN-REC-1',17:'000SYN-ORDER-1',...extra})]));assert.throws(()=>build(p),/衝突/);
 }
});
test('all allowed projects are preserved; unknown project blocks before counting',()=>{
 const p=C.parseSar74(csv([row(1,{6:'單銷'}),row(2,{6:'RT'}),row(3,{6:'AQNP'})]));
 assert.deepEqual(p.records.map(r=>r.project),['單銷','RT','AQNP']);assert.equal(build(p).summary.total_units,3);
 for(const project of ['','unknown','rt'])assert.throws(()=>C.parseSar74(csv([row(1,{6:project})])),/專案/);
});
test('synthetic cancellation merges against the same recycler key without subtracting twice',()=>{
 const p=C.parseSar74(csv([row(1),row(2,{11:'SYN-REC-1',17:'000SYN-ORDER-1',26:'1151008'})]));
 const s=build(p);assert.equal(s.summary.total_units,0);assert.equal(s.summary.cancelled_units,1);assert.equal(s.summary.duplicate_rows,1);
});
test('synthetic next-month cancellation reverses original month',()=>{
 const p=C.parseSar74(csv([row(1,{26:'1151102'})],header(),'日期 :,115/10/01 - 115/10/31,列印日期 :,26年11月03日 11:23'));
 const s=build(p);assert.equal(s.period_key,'2026-10');assert.equal(s.summary.cancelled_units,1);assert.equal(s.summary.total_units,0);
});
test('December 1 can be both endpoints; invalid queries explain which dates to re-export',()=>{
 const parseRange=range=>C.parseSar74(csv([row(1,{4:'1151201'})],header(),'日期 :,'+range));
 const source=parseRange('115/12/01 - 115/12/01');
 assert.equal(source.month,'2026-12');
 assert.equal(source.source_start,'2026-12-01');
 assert.equal(source.source_end,'2026-12-01');
 assert.throws(()=>parseRange('115/11/01 - 115/12/01'),/2026-11-01 ～ 2026-12-01 跨月，請分月匯出/);
 assert.throws(()=>parseRange('115/12/02 - 115/12/09'),/2026-12-02 ～ 2026-12-09 未從月首開始，請改為 2026-12-01 ～ 2026-12-09/);
 assert.throws(()=>parseRange('115/12/02 - 115/12/01'),/2026-12-02 ～ 2026-12-01 的迄日早於起日/);
});
test('invalid dates, reversed ranges and cancellation before sale/after as-of are rejected',()=>{
 for(const extra of [{4:'1150230'},{4:'1151000'},{4:'1150930'},{4:'1151010'},{4:'115/10/02'},{26:'1151001'},{26:'1151011'}])assert.throws(()=>C.parseSar74(csv([row(1,extra)])),/日期|七碼|期間/);
 for(const preamble of ['日期 :,115/10/01 - 115/09/30','日期 :,115/10/01 - 115/10/09,列印日期 :,26年10月08日 11:23','日期 :,115/10/01 - 115/10/09,列印日期 :,26年10月10日 24:00','日期 :,115/10/01 - 115/10/09,再次 :,115/10/01 - 115/10/09'])assert.throws(()=>C.parseSar74(csv([row()],header(),preamble)));
});
test('row region/store presence is not evidence of full-area query scope or zero absent stores',()=>{
 for(const rows of [[],[row()],C.STORES.map((s,i)=>row(i+1,{1:s[0]}))]){
  const p=C.parseSar74(csv(rows));assert.equal(p.complete_nine_stores,false);assert.throws(()=>C.build({...p,source_sha256:'e'.repeat(64)},[]),/涵蓋/);
 }
});
test('empty recycle/order codes and oversized identifiers are blocked',()=>{
 for(const extra of [{11:''},{17:''},{11:'X'.repeat(101)},{17:'X'.repeat(101)}])assert.throws(()=>C.parseSar74(csv([row(1,extra)])),/回收碼／銷貨單號/);
});
