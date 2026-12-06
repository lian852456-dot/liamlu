const test = require('node:test');
const assert = require('node:assert/strict');
const Catalog = require('../award-model-catalog.js');
const Awards = require('../awards-battle-controller.js');
const Export = require('../battle-html-export.js');

function fixture(cutoff='2026-12-01', publication='2026-12-02') {
  const definitions = Catalog.battleDefinitions(cutoff);
  const items = definitions.map(row => ({name: row.sourceName, display_name: row.shortName,
    modelId: row.modelId, actual: null, target: null, threshold_target:null, rate:null}));
  const kpi = {report_run_date: publication, data_as_of_date: cutoff,
    processing_run_id:'synthetic-dec', supplement_synced: true};
  const data = {...kpi, report_date:cutoff, config_version:cutoff.slice(0,7)+'-v1',
    config_hash:'a'.repeat(64), phone_items:10, store_rows:10,
    overall: {store:'北一二B整體',items}, supervisor: {},
    stores:Array.from({length:9}, (_,i)=>({store:'測試店'+(i+1),items:structuredClone(items)}))};
  return {data,kpi};
}
test('December battle accepts just the 10 unique yellow groups', () => {
  const {data,kpi} = fixture();
  assert.equal(Awards.validateAwardsBattle(data,kpi,kpi).ok, true);
  assert.equal(Catalog.expectedCount(kpi.data_as_of_date),10);
  assert.equal(Catalog.definitions(kpi.data_as_of_date),null, 'unchanged legacy report-form rules');
  assert.equal(Catalog.expectedCount('2027-01-01'),13, 'not applied to later months');
});
test('December rejects stale configuration, mixed Samsung identity, standalone V80 and duplicate groups', () => {
  for(const mutate of [
    a=>{a.config_version='2026-11-v1'},
    a=>{delete a.config_hash},
    a=>{a.overall.items[6].modelId='s26-256g'},
    a=>{a.stores[0].items[3].name='vivo V80'},
    a=>{a.overall.items[9]=a.overall.items[8]},
    a=>{a.processing_run_id='other-batch'},
  ]){
    const {data,kpi}=fixture();
    mutate(data);
    assert.equal(Awards.validateAwardsBattle(data,kpi,kpi).ok,false);
  }
});
test('December publication of November 30 still accepts the November catalogue only', () => {
  const {data,kpi} = fixture('2026-11-30','2026-12-01');
  assert.equal(Awards.validateAwardsBattle(data,kpi,kpi).ok,true);
  data.overall.items=fixture().data.overall.items;
  assert.equal(Awards.validateAwardsBattle(data,kpi,kpi).ok,false);
});
test('December website and export omit only Pixel Watch, after the 10-group source passes', () => {
  const {data,kpi}=fixture();
  const keep = item => item.modelId !== 'pixel-watch-4-5';
  data.supervisor = {actual_total:12345, projected:23456, rank:6, award:'Y'};
  data.missing_model_names = [data.overall.items[9].name, data.overall.items[1].name];
  for (const [i, unit] of [data.overall, ...data.stores].entries()) {
    unit.award = {actual_total:i, projected:i+10, rank:i+1, award:'Y'};
    unit.priorities = [unit.items[9], unit.items[0], unit.items[1]];
  }
  const source = structuredClone(data);
  for(const integrated of [true,false]) {
    const nodes = {awardsBattleSourceNote:{},awardsBattleContent:{},awardsStoreSelect:{value:'北一二B整體'}};
    let change;
    const document={getElementById:id=>nodes[id],addEventListener(event,fn){if(event==='change') change=fn;}};
    const controller= Awards.create({window:{document},document,integrated});
    assert.equal(controller.acceptKpiResult({result:{snapshot:{awardsBattle:data,kpiBattle:kpi}},data:kpi}),true);
    assert.match(nodes.awardsBattleSourceNote.textContent,/12 月黃底機款.*9 款/);
    for (const unit of [data.overall, ...data.stores]) {
      nodes.awardsStoreSelect.value=unit.store;
      change({target:{id:'awardsStoreSelect'}});
      const html=nodes.awardsBattleContent.innerHTML;
      assert.equal((html.match(/class="award-model"/g)||[]).length,9);
      assert.doesNotMatch(html,/Pixel\s*Watch|十一月依公告/i);
      assert.match(html,/待確認|尚未有資料/);
      assert.match(html,/\$12,345/);
    }
    const shown=controller.getData();
    assert.equal(shown.phone_items,9);
    assert.deepEqual(shown.supervisor,source.supervisor);
    assert.deepEqual(shown.missing_model_names,[source.missing_model_names[1]]);
    [shown.overall,...shown.stores].forEach((unit,i)=>{
      const original=[source.overall,...source.stores][i];
      assert.deepEqual(unit.items,original.items.filter(keep));
      assert.deepEqual(unit.priorities,original.priorities.filter(keep));
      assert.deepEqual(unit.award,original.award);
    });
    const exported=Export.buildAwards(shown);
    assert.doesNotMatch(exported,/Pixel\s*Watch/i);
    assert.match(exported,/重點機款 9 項/);
    assert.deepEqual(data,source,'the source must not be mutated');
    assert.equal(Awards.validateAwardsBattle(shown,kpi,kpi).ok,false,'display view is not a replacement publication payload');
  }
});
