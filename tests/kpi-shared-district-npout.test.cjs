'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../kpi-battle-controller.js');
const shared = '解約後NP OUT(督導績)', individual = '解約後NP OUT';
const stores=['酒泉','永吉','復興南','杭州南','萬大','通化','大稻埕','三創','六張犁'];
function fixture(){
  return {meta:{month:'2026-12',monthDays:31,snapshotDay:31},
    items:[{key:shared},{key:individual}],aggregateRates:{[shared]:1.1,[individual]:1.2},
    stores:stores.map((name,i)=>({name:'台北'+name,items:{[shared]:{a:12,t:35,reportRate:1.1},[individual]:{a:i+1,t:i+2,reportRate:1.2}}}))};
}
test('shared supervisor metric and daily target counted once, normal NP OUT remains additive',()=>{
 const raw=fixture(),before=JSON.stringify(raw),v=C.kpicalcToKpiBattleView(raw);
 assert.deepEqual(v.aggregate.metrics[shared],{actual:12,target:35,rate:1.1,daily_gap:-23});
 assert.equal(v.aggregate.daily_targets[shared].value,2);
 assert.equal(v.aggregate.metrics[individual].actual,45);
 assert.equal(v.aggregate.metrics[individual].target,54);
 assert.equal(v.aggregate.daily_targets[individual].value,9);
 assert.equal(v.stores[0].metrics[shared].actual,12);
 assert.equal(JSON.stringify(raw),before);
});
test('conflicting, missing, and duplicate shared source copies fail closed without changing other metrics',()=>{
 for(const mutate of [d=>{d.stores[0].items[shared].a=13;d.stores[0].items[shared].t=36},d=>{delete d.stores[0].items[shared]},d=>{d.stores[0].name=d.stores[1].name}]){
  const raw=fixture();mutate(raw);const v=C.kpicalcToKpiBattleView(raw);
  assert.equal(v.aggregate.metrics[shared].actual,null);
  assert.equal(v.aggregate.metrics[shared].target,null);
  assert.equal(v.aggregate.metrics[shared].daily_gap,null);
  assert.equal(v.aggregate.daily_targets[shared].value,null);
  assert.equal(v.aggregate.daily_targets[shared].status,'partial');
  assert.equal(v.aggregate.metrics[individual].actual,45);
 }
});
test('valid explicit zero shared target is not nine zero targets summed into a fake goal',()=>{
 const raw=fixture();for(const store of raw.stores)store.items[shared]={a:0,t:0,reportRate:null};
 const v=C.kpicalcToKpiBattleView(raw);
 assert.equal(v.aggregate.metrics[shared].actual,0);
 assert.equal(v.aggregate.metrics[shared].target,0);
 assert.equal(v.aggregate.daily_targets[shared].status,'no-target');
});
