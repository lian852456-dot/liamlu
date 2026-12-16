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
