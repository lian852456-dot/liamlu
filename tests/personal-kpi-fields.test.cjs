const {test}=require('node:test'), assert=require('node:assert/strict');
const K=require('../kpi-battle-controller.js'), X=require('../battle-html-export.js');
test('personal district rank is separate, tied, excludes missing, and survives filters',()=>{
  const people=[{name:'甲＊甲',store:'甲',category:'店長',overall_rate:1.5,rank:17},{name:'乙＊乙',store:'乙',category:'店長',overall_rate:1.5,rank:null},{name:'丙＊丙',store:'乙',category:'店長',overall_rate:0,rank:null},{name:'丁＊丁',store:'甲',category:'店長',overall_rate:null,rank:null}];
  const ranks=K.kpiBattleDistrictPersonalRanks(people);
  assert.deepEqual(ranks.map(r=>r.district_rank),[1,1,3,null]);
  assert.deepEqual(ranks.map(r=>r.rank),[17,null,null,null]);
  assert.ok(people.every(r=>!('district_rank' in r)));
  const exportHtml=X.buildPersonal({personal:people},{store:'乙'});
  assert.match(exportHtml,/區內第 3 名（非公司排名）/);
  assert.doesNotMatch(exportHtml,/甲＊甲/);
});
test('personal AQ and RT are independent exact source metrics, never mapped to RT count',()=>{
  const data={meta:{month:'2026-12',snapshotDay:16,monthDays:31},persons:[
    {store:'x',pname:'測＊甲',official:1,items:{'TTL AQ上線點數':{a:0,t:5,reportRate:0},'RT上線點數':{a:20,t:31,reportRate:1.25},'RT上線數':{a:99,t:99,reportRate:1}}},
    {store:'x',pname:'測＊乙',official:1,items:{'RT上線數':{a:99,t:99,reportRate:1}}}
  ]};
  const view=K.kpicalcToKpiBattleView(data);
  assert.deepEqual(view.personal[0].metrics.RT,{actual:20,target:31,rate:1.25,daily_gap:4});
  assert.equal(view.personal[0].metrics.AQ.actual,0);
  assert.equal(view.personal[1].metrics.RT,null);
});
