import { test } from 'node:test';
import assert from 'node:assert/strict';
import Core from '../department-scores-core.js';
import { documentRowKey, prepareDocumentRows, scoreTable, STORES } from '../store-operations-core.mjs';

function source(monthKey, score, region = '北一二B') {
  return { month: { monthKey, records: STORES.map(store => ({ store, region, score })) } };
}

test('有最近一期月報才推進半年成績表，歷史月份切換與匯出採同一組欄位', () => {
  const initial = [
    source('2026-04', 100), source('2026-10', 100), source('2026-05', 99),
    source('2026-07', 100), source('2026-06', 100), source('2026-08', 100),
    source('2026-09', 100), source('2026-11', 94, '北一二A')
  ];
  const december = scoreTable(initial, '2026-12', Core);
  assert.deepEqual(december.keys, ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']);
  assert.equal(december.summaries[0].total.storeMonths, 54);
  assert.equal(december.summaries[1].total.storeMonths, 6);
  assert.equal(december.summaries[0].total.mean, (99 + 100 * 5) / 6);
  assert.equal(scoreTable(initial, '2026-09', Core).keys.at(-1), '2026-09');
  const later = scoreTable([...initial, source('2026-11', 100)], '2026-12', Core);
  assert.equal(later.keys[0], '2026-06');
  assert.equal(later.keys.at(-1), '2026-11');
  assert.deepEqual(scoreTable(initial, '2026-01', Core).keys, []);
});

test('文件鍵獨立於回送結果及排序，同一來源的重複列可分別填寫', async () => {
  const common = { store: '酒泉', date: '2026-12-01', item: '續約', detail: '', count: 1, status: '待點收' };
  const first = { ...common, sourceCase: 'test-unique' };
  const repeated = { ...common, sourceCase: 'test-duplicate' };
  const prior = await prepareDocumentRows([first, repeated, repeated]);
  const next = await prepareDocumentRows([repeated, { ...first, status: '待查核' }, repeated]);
  assert.match(prior.caseKeys[0], /^[a-f0-9]{64}$/);
  assert.equal(prior.caseKeys[0], next.caseKeys[1]);
  assert.equal(prior.rows.some(row => 'sourceCase' in row), false);
  assert.equal(prior.caseKeys[1], null);
  const snapshot = { caseKeys: prior.caseKeys, version: 'original' };
  assert.notEqual(documentRowKey(snapshot, 1), documentRowKey(snapshot, 2));
});
