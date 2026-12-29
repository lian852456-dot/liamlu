const {test}=require('node:test');const assert=require('node:assert/strict');const C=require('../promotion-catalog-core.js');
const fixture=()=>({schema:C.SCHEMA,title:'合成活動',version:'synthetic-v1',reviewDate:'2026-11-05',coverageNotes:['測試資料'],sources:[{id:'S1',title:'測試圖',fileName:'synthetic.png',sha256:'a'.repeat(64)}],rows:[{id:'R1',type:'tradein',status:'new',brand:'測試',model:'測試手機 256G',start:'2026-11-01',end:'2026-11-30',sourceId:'S1',sourceRow:'測試列',band100:'unknown',channels:['DS','FS'],audience:'測試對象',plans:'測試專案',codes:['QA'],notes:'合成條件',benefits:[{kind:'discount',amount:0,condition:'來源明示0',codes:[]},{kind:'stacked_cap',amount:100,condition:'疊加最高',codes:['QA']}]}]});
test('保留零、缺漏與最高額性質，忽略任意外來欄位',()=>{const raw=fixture();raw.token='must-not-retain';raw.rows[0].secret='not-retained';raw.rows[0].benefits.push({kind:'discount',amount:null,condition:'未知',codes:[]});const x=C.normalize(raw);assert.equal(x.rows[0].benefits[0].amount,0);assert.equal(x.rows[0].benefits[2].amount,null);assert.match(C.amountLabel(x.rows[0].benefits[1]),/疊加後最高/);assert.equal(x.token,undefined);assert.equal(x.rows[0].secret,undefined);assert.equal(x.rows[0].total,undefined);});
test('活動起訖日含當天，關閉優先；無效日期與來源不補值',()=>{const row=C.normalize(fixture()).rows[0];assert.equal(C.validity(row,'2026-11-01'),'active');assert.equal(C.validity(row,'2026-11-30'),'active');assert.equal(C.validity(row,'2026-10-31'),'upcoming');assert.equal(C.validity(row,'2026-12-01'),'expired');assert.equal(C.validity({...row,status:'closed'},'2026-11-05'),'closed');for(const modify of [x=>x.rows[0].start='2026-02-30',x=>x.rows[0].sourceId='missing',x=>x.rows[0].benefits[0].amount='',x=>x.rows.push(x.rows[0])]){const x=fixture();modify(x);assert.throws(()=>C.normalize(x));}});
test('日期、通路、狀態與多詞搜尋一起篩選，全通路可通過通路篩選',()=>{const x=fixture();x.rows.push({...x.rows[0],id:'R2',type:'purchase',channels:['全通路']},{...x.rows[0],id:'R3',status:'closed'});const c=C.normalize(x);assert.equal(C.filter(c,{query:'測試 256G',channel:'CS',date:'2026-11-05'}).length,1);assert.equal(C.filter(c,{type:'tradein',date:'2026-11-05'}).length,1);assert.equal(C.filter(c,{date:'2026-11-05',includeInactive:true}).length,3);assert.equal(C.filter(c,{date:'2026-12-01'}).length,0);});
test('原圖僅接受內嵌像素，不讀外部URL',()=>{for(const image of ['https://example.com/x.png','data:text/html;base64,AAAA','javascript:alert(1)']){const x=fixture();x.sources[0].image=image;assert.throws(()=>C.normalize(x));}});
test('臺北日期跨UTC午夜前換日',()=>assert.equal(C.taipeiDate(new Date('2026-11-04T16:01:00Z')),'2026-11-05'));
test('機款獨立數字不匹配另一代或型號',()=>{const x=fixture();x.rows[0].model='Test Phone 1 VIII';x.rows.push({...x.rows[0],id:'R2',model:'Test Phone 10 VIII'});assert.equal(C.filter(C.normalize(x),{query:'Test Phone 1 VIII',date:'2026-11-05'}).length,1);});


test('conditional quote uses a confirmed single active discount without changing source price',()=>{
  const data=fixture();data.rows[0].benefits[0].amount=200;
  const row=C.normalize(data).rows[0],benefit=row.benefits[0];
  assert.deepEqual(C.quote(2180,row,benefit,'2026-11-05',true),{base:2180,discount:200,after:1980});
  assert.throws(()=>C.quote(2180,row,benefit,'2026-11-05',false));
  assert.throws(()=>C.quote(2180,row,benefit,'2026-12-01',true));
  assert.throws(()=>C.quote(2180,row,row.benefits[1],'2026-11-05',true));
  assert.throws(()=>C.quote(100,row,benefit,'2026-11-05',true));
});
