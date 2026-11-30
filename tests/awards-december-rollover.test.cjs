const test = require('node:test');
const assert = require('node:assert/strict');
const Catalog = require('../award-model-catalog.js');
const Awards = require('../awards-battle-controller.js');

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
test('Integrated and standalone UI show the new month and preserve null values', () => {
  const {data,kpi}=fixture();
  for(const integrated of [true,false]) {
    const nodes = {awardsBattleSourceNote:{},awardsBattleContent:{}};
    const document={getElementById:id=>nodes[id],addEventListener(){}};
    const controller= Awards.create({window:{document},document,integrated});
    assert.equal(controller.acceptKpiResult({result:{snapshot:{awardsBattle:data,kpiBattle:kpi}},data:kpi}),true);
    assert.match(nodes.awardsBattleSourceNote.textContent,/12 月黃底機款.*10 款/);
    assert.match(nodes.awardsBattleContent.innerHTML,/Pixel Watch 4／5/);
    assert.doesNotMatch(nodes.awardsBattleContent.innerHTML,/十一月依公告/);
    assert.match(nodes.awardsBattleContent.innerHTML,/待確認|尚未有資料/);
  }
});
