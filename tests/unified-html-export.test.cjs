const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const H=require('../offline-html.js'),B=require('../battle-html-export.js'),K=require('../kpi-battle-controller.js'),S=require('../readonly-store-snapshot.js'),A=require('../readonly-dashboard-adapter.js'),D=require('../department-readonly-core.js'),DA=require('../department-readonly-assets.js'),DF=require('./helpers/department-readonly-synthetic.cjs'),P=require('../patrol-inspection-export.js'),O=require('../north12-officer-core.js'),X=require('../assets/vendor/xlsx.full.min.js');
const {fixture}=require('./helpers/readonly-dashboard-fixture.cjs'),{workbook}=require('./helpers/readonly-conversion-workbook.cjs');
const {samples}=require('./helpers/unified-html-samples.cjs');
const body=html=>html.slice(html.indexOf('<body>'));
const inspect=html=>{
 assert.ok(html.startsWith('<!doctype html>\n'));assert.ok(!html.startsWith('\uFEFF'));assert.equal((html.match(/<meta charset=/g)||[]).length,1);
 assert.ok(html.includes('content="'+H.PROFILE+'"'));assert.ok(html.includes('content="'+H.CSP+'"'));
 assert.ok(!/<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=|<iframe\b|<form\b|type=["']module["']/i.test(html));
};
test('all seven HTML exports use one plain UTF-8 offline profile and omit credentials',async()=>{
 const {html}=await samples();for(const value of Object.values(html)){inspect(value);assert.ok(!/DO_NOT_EXPORT_SECRET|DO_NOT_EXPORT_ID|SESSION_SECRET|HISTORY_SECRET/.test(value));}
});
test('format normalization changes only the head and leaves the report body intact',()=>{
 const html='\uFEFF<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8"><title>測試</title></head><body><p>原值 0／—</p><script>const value="<head>內文</head>";</script></body></html>';
 assert.equal(body(H.finalize(html)),body(html));assert.equal(H.finalize(H.finalize(html)),H.finalize(html));
});
test('KPI and awards include all authorized stores, people and model rows, with safe source text',async()=>{
 const s=await samples();s.data.source_file='</script><img src=x onerror=alert(1)>';const html=B.buildKpi(s.data);
 assert.ok(!html.includes('</script><img'));assert.ok(html.includes('&lt;img'));
 for(const row of s.data.personal)assert.ok(html.includes(H.escape(row.name)));
 for(const row of s.data.stores)for(const metric of Object.keys(row.metrics))assert.ok(html.includes(H.escape(metric)));
 assert.equal((s.html.awards.match(/<summary>[^<]+｜(?:督導|店長) /g)||[]).length,10);
 assert.ok(s.html.awards.indexOf('id="priorities"')<s.html.awards.indexOf('id="models"'));
 const person=s.data.personal[0], personal=B.buildPersonal(s.data,{store:person.store,role:person.category});
 inspect(personal);
 assert.ok(personal.includes(H.escape(person.name)));
 assert.ok(!personal.includes('id="stores"'));
 for(const r of s.data.personal.filter(r=>r.store!==person.store))assert.ok(!personal.includes(H.escape(r.name)));
 assert.ok(!personal.includes('DO_NOT_EXPORT_SECRET'));
 assert.ok(s.html.awards.includes('尚未有資料'));assert.throws(()=>B.buildKpi(null));assert.throws(()=>B.buildAwards({}));
});
test('TOP3/BOT3 keep zero, exclude unknowns, report ties and never mutate data',async()=>{
 const {rankings,reminderBrief}=await import('../tradein-reminder.mjs'),s=await samples(),before=JSON.stringify(s.tradein),r=rankings(s.tradein.rows);
 assert.equal(r.top.length,3);assert.equal(r.bottom.length,3);assert.equal(r.unknown,1);assert.equal(r.bottom[0].actual,0);
 assert.ok(!r.bottom.some(row=>r.top.some(top=>top.name===row.name)));assert.equal(JSON.stringify(s.tradein),before);
 const tied=rankings([{store:'甲',name:'測＊甲',actual:1},{store:'乙',name:'測＊乙',actual:1},{store:'丙',name:'測＊丙',actual:null}]);assert.equal(tied.equal,true);assert.equal(tied.unknown,1);
 const brief=reminderBrief(s.tradein);assert.ok(brief.includes('店點 TOP3'));assert.ok(brief.includes('個人 BOT3'));assert.ok(brief.includes('回收參考價 TOP3：請'));assert.ok(!brief.includes('FDI 多'));
});
test('store totals use verified store summaries, keep support independent, and filtered scopes fail closed',async()=>{
 const E=await import('../tradein-export-core.mjs'),rules={...E.rulesForMonth('2026-10'),isDemo:false},c={active:true,mode:'public',allowedStores:['萬大'],people:[['萬大','測＊員','同仁',1]],storeSummaries:[{store:'萬大',actual:7,target:15}],selectedStore:'萬大'};
 const model=E.buildExportModel(c,'all',rules);assert.equal(model.stores[0].actual,7);assert.equal(model.rows[0].actual,1);
 assert.equal(E.buildExportModel({...c,currentPeople:c.people,countFilterLabel:'回收1筆'},'current',rules).stores.length,0);
 assert.equal(E.buildExportModel(c,'all',{...rules,month:'2026-12',start:'2026-12-01',end:'2026-12-31',staffTarget:3,actingManager:'exempt'}).stores.length,0);
 assert.throws(()=>E.buildExportModel({...c,storeSummaries:[{store:'萬大',actual:-1,target:15}]},'all',rules));
});
test('trade-in trends use reconciled store days, preserve verified zeroes and respect export scope',async()=>{
 const E=await import('../tradein-export-core.mjs'),R=await import('../tradein-reminder.mjs');
 const rules={...E.rulesForMonth('2026-11'),sourceStart:'2026-11-02',sourceEnd:'2026-11-04',cutoff:'2026-11-04',isDemo:false};
 const people=[['萬大','甲＊員','同仁',1],['杭州南','乙＊員','同仁',1],['三創','丙＊員','同仁',0]];
 const day=(date,actual_units)=>({date:'2026-11-'+date,actual_units});
 const storeSummaries=[{store:'萬大',actual:2,target:3},{store:'杭州南',actual:1,target:3},{store:'三創',actual:0,target:3}];
 const context={active:true,mode:'public',allowedStores:storeSummaries.map(s=>s.store),people,storeSummaries,selectedStore:'萬大',dailyAvailable:true,
  storeDaySource:{
   stores:[{store:'萬大',support_in_units:1,recovered_days:[day('03',2)]},{store:'杭州南',recovered_days:[day('02',1)]},{store:'三創',recovered_days:[]}],
   people:[{store:'萬大',recovered_days:[day('04',1)],secret:'DO_NOT_EXPORT_ID'},{store:'杭州南',recovered_days:[day('02',1)]}]
  }
 };
 const all=E.buildExportModel(context,'all',rules);
 assert.deepEqual(all.storeTrend,{dates:['2026-11-02','2026-11-03','2026-11-04'],series:[
  {store:'萬大',daily:[0,2,0]},{store:'杭州南',daily:[1,0,0]},{store:'三創',daily:[0,0,0]}
 ]});
 const html=R.createTradeinHtml(all);
 inspect(html);
 assert.ok(html.includes('萬大｜11/03｜2 台'));
 assert.ok(!html.includes('DO_NOT_EXPORT_ID'));
 assert.match(html,/店點累計回收進度/);
 assert.match(html,/store-column-actual" style="height:0%"/);
 assert.match(html,/尚缺 3 台/);
 assert.match(html,/<details class="store-trend-details"><summary>查看各店日動能/);
 const pending=R.createTradeinHtml({...all,storeTrend:null,stores:[
  {store:'萬大',actual:null,target:3},{store:'杭州南',actual:4,target:3},{store:'三創',actual:2,target:null}
 ]});
 assert.equal((pending.match(/class="store-column-actual"/g)||[]).length,2);
 assert.equal((pending.match(/class="store-column-marker"/g)||[]).length,2);
 assert.match(pending,/133\.3%/);
 assert.match(pending,/超標 1 台/);
 assert.match(pending,/差距待核/);
 assert.deepEqual(E.buildExportModel(context,'current',rules).storeTrend.series,[{store:'萬大',daily:[0,2,0]}]);
 assert.equal(E.buildExportModel({...context,countFilterLabel:'回收 1 筆'},'current',rules).storeTrend,null);
 const singleDay=E.buildExportModel(context,'all',{...rules,selectedDate:'2026-11-03'});
 assert.equal(singleDay.storeTrend,null);
 assert.doesNotMatch(R.createTradeinHtml(singleDay),/id="store-progress-title"/);
 const legacy={...context,storeDaySource:{...context.storeDaySource,stores:storeSummaries}};
 assert.deepEqual(E.buildExportModel(legacy,'all',rules).storeTrend.series,[
  {store:'萬大',daily:null},{store:'杭州南',daily:[1,0,0]},{store:'三創',daily:[0,0,0]}
 ]);
});
