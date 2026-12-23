const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const C=require('../north12-officer-core'),T=require('../north12-trends'),R=require('../north12-trend-report'),X=require('../assets/vendor/xlsx.full.min.js'),{workbook}=require('./helpers/readonly-conversion-workbook.cjs');
const parse=bytes=>C.parseWorkbook(X.read(bytes,{type:'buffer'}),X,{sha256:'c'.repeat(64)});
const vmctx={North12OfficerCore:C,North12Trends:T};vm.createContext(vmctx);vm.runInContext(fs.readFileSync('north12-trend-view.js','utf8'),vmctx);const V=vmctx.North12TrendView;
const B='北一二B';
test('Verified TWM and TST values sum to TTL; use weighted rates, not the mean of rates',()=>{
 const d=parse(workbook({days:8,month:'2026-12'})),r=d.records[0];assert.equal(r.twm_n+r.tst_n,r.rt_n);assert.equal(r.twm_d+r.tst_d,r.rt_d);
 const a=C.aggregate(d.records);assert.equal(a.rt_rate,(a.twm_n+a.tst_n)/(a.twm_d+a.tst_d));assert.notEqual(a.rt_rate,(a.twm_rate+a.tst_rate)/2);
 assert.throws(()=>C.validate({...d,records:[{...r,twm_d:r.twm_d+1},...d.records.slice(1)]}),/分項與合併/);
 const legacy=d.records.map(({twm_n,twm_d,tst_n,tst_d,...row})=>row);assert.equal(C.aggregate([...legacy,...d.records]).twm_d,undefined);
 assert.equal(C.aggregate([{...legacy[0],twm_n:0,twm_d:0,tst_n:legacy[0].rt_n,tst_d:legacy[0].rt_d}]).twm_rate,null);
});
test('MoM uses prior month split, falls back only to clearly labeled prior columns, never TTL split guessing',()=>{
 const old=parse(workbook({days:8,month:'2026-11'}));const cur=parse(workbook({days:8,month:'2026-12'}));
 const h=T.apply(new Map(),[old,cur]),model=R.build(h,cur.cutoff,B),row=model.comparisons[0];
 assert.equal(T.changes(row.mom.a,row.mom.b,'twm').delta,0);assert.equal(T.changes(row.mom.a,row.mom.b,'tst').points,0);
 const missing=R.build(T.apply(new Map(),[cur]),cur.cutoff,B).comparisons[0];assert.equal(T.changes(missing.mom.a,missing.mom.b,'twm').delta,null);
 const w=X.read(workbook({days:8,month:'2026-12'}),{type:'buffer'});const rows=X.utils.sheet_to_json(w.Sheets['RT締結率'],{header:1,raw:true,defval:null});
 ['TWM上線數','TWM來客數','TST上線數','TST來客數'].forEach((v,i)=>rows[1][27+i]=v);for(const row of rows.slice(2)){row[27]=2;row[28]=15;row[29]=1;row[30]=5;}
 w.Sheets['RT締結率']=X.utils.aoa_to_sheet(rows);const p=C.parseWorkbook(w,X,{sha256:'b'.repeat(64)});assert.deepEqual(C.SPLIT.map(k=>p.prior[0][k]),[2,15,1,5]);
});
test('All nine weekly stores and same-week office baseline; colors, missing references and one-store projection',()=>{
 const d=parse(workbook({days:15,month:'2026-12'}));const office={...d,name:'北一處',coverage:{},tiers:[],observation:[],records:d.records.map(r=>({...r,twm_n:Math.min(r.twm_d,Math.floor(r.twm_d/2)),rt_n:Math.min(r.twm_d,Math.floor(r.twm_d/2))+r.tst_n}))};d.office=office;
 const h=T.apply(new Map(),[d]),m=R.build(h,d.cutoff,B),trend=R.actualTrend(h,d.period_start,d.cutoff,B);
 assert.equal(trend.stores.length,9);assert.equal(trend.series.length,3);assert.ok(trend.series.every(w=>trend.stores.every(s=>w.values[s.id].twm.rate!=null)));
 const id=trend.stores[0].id,html=V.storeTrend({...m,actualTrend:trend},{base:'office',ch:'twm'},new Set([id]));assert.match(html,/cmp-bad/);assert.match(html,/mini-bar/);assert.ok(!html.includes(trend.stores[1].label));
 const single=R.actualTrend(h,d.period_start,d.cutoff,B,[id]);assert.equal(single.stores.length,1);assert.equal(single.series[0].values[trend.stores[1].id],undefined);
 const without=R.actualTrend(T.apply(new Map(),[{...d,office:null}]),d.period_start,d.cutoff,B);const no=V.storeTrend({...m,actualTrend:without},{base:'office',ch:'twm'},new Set([id]));assert.match(no,/基準缺資料/);assert.doesNotMatch(no,/cmp-bad|cmp-good/);
});

test('A swapped split total cannot color or publish incorrect split, while verified combined remains intact',()=>{
 const w=X.read(workbook({days:8,month:'2026-12'}),{type:'buffer'}),read=name=>X.utils.sheet_to_json(w.Sheets[name],{header:1,raw:true,defval:null});
 const rt=read('RT每日'),total=read('RT締結率'),layout=require('../readonly-dashboard-core').workbookLayout(read('AQ締結率'),rt,total);
 rt[2][layout.rt.total.twN]++;rt[2][layout.rt.total.tsN]--;total[2][layout.totals.twN]++;total[2][layout.totals.tsN]--;
 w.Sheets['RT每日']=X.utils.aoa_to_sheet(rt);w.Sheets['RT締結率']=X.utils.aoa_to_sheet(total);
 const d=C.parseWorkbook(w,X,{sha256:'b'.repeat(64)}),r=d.records.filter(r=>r.store===d.stores[0].id);assert.equal(C.aggregate(r).twm_n,undefined);assert.ok(C.aggregate(r).rt_n>0);assert.equal(C.aggregate(d.records).twm_n,undefined);
});

test('combined-only legacy monthly input retains the original AQ and RT quick headline rates',()=>{
 const b=X.utils.book_new();X.utils.book_append_sheet(b,X.utils.aoa_to_sheet([['資料起日','截止日','區別','店碼','店名','AQ上線數','AQ來客數','RT續約數','RT合格來客數'],['2026-11-01','2026-11-03',B,'DNB10001','示範店',54,120,4,10]]),'部區月累計');
 const d=C.parseWorkbook(b,X,{sha256:'a'.repeat(64)}),m=R.build(T.apply(new Map(),[d]),d.cutoff,B),html=V.summary(m,'rt')[0];assert.match(html,/AQ 45\.00%/);assert.match(html,/RT 合併 40\.00%/);
});
