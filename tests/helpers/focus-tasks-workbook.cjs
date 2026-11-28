'use strict';
const XLSX = require('../../assets/vendor/xlsx.full.min.js');

function row(columns) {
  const values = [];
  for (const [column, value] of Object.entries(columns)) values[column] = value;
  return values;
}

function workbook(stores, cutoff) {
  const book = XLSX.utils.book_new();
  const append = (name, rows) => XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  const period = `2026/11/01~11/${cutoff}`;
  const region = '北一二B';
  const codes = stores.map((_, index) => 'TEST' + index);
  const totals = {5: 1, 11: 1, 12: 1, 13: 1, 18: 1, 19: 1, 20: 1, 23: 0, 24: 2, 25: 0, 28: 0, 29: 1};

  append('重點機款_店', [
    row({...totals, 2: region, 3: 9, 30: 9}),
    row({2: period, 5: 'iphone系列', 13: 'Mac', 20: '充電多', 23: 'AI眼鏡套裝', 26: 'vivoX500系列'}),
    row({2: '儲督', 3: '店點代碼', 4: '店點名稱', 5: 'KPI目標', 11: '合計', 12: '進度達成率', 13: 'KPI目標',
      18: '合計', 19: '進度達成率', 20: '上線數', 21: '業支目標', 22: '進度達成率', 23: '上線數', 24: '業支目標',
      25: '進度達成率', 28: '合計', 29: '動店目標', 30: '未動店'}),
    ...stores.map((name, index) => row({...totals, 2: region, 3: codes[index], 4: name,
      ...(index ? {11: 0, 12: 0, 18: 0, 19: 0, 20: 0} : {}), 30: 'N'}))
  ]);
  append('重點機款_個人', [
    row({4: region, 13: 1, 14: 1, 15: 1, 20: 1, 21: 1, 22: 1, 23: 1, 24: 0, 25: 2, 26: 0, 27: 2}),
    row({4: period, 9: 'iphone系列', 16: 'Mac', 22: '充電多', 24: 'AI眼鏡套裝', 26: 'vivoX500'}),
    row({1: '督導區', 2: '代碼', 5: '員編', 6: '名字', 8: '未動店項目數', 15: 'i18未動店', 20: '合計', 21: '未動店',
      22: '上線數', 23: '未動店', 24: '上線數', 25: '未動店', 26: '上線數', 27: '未動店'}),
    row({13: 'i18', 14: '合計'}),
    row({1: region, 2: codes[0], 5: 'TEST01', 6: '測試一', 8: 2, 13: 1, 14: 1, 15: 'Y', 20: 1, 21: 'Y',
      22: 1, 23: 'Y', 24: 0, 25: 'N', 26: 0, 27: 'N'}),
    row({1: region, 2: codes[1], 5: 'TEST02', 6: '測試二', 8: 5, 13: 0, 14: 0, 15: 'N', 20: 0, 21: 'N',
      22: 0, 23: 'N', 24: 0, 25: 'N', 26: 0, 27: 'N'})
  ]);
  for (const family of ['i17', 'i18', 'mac', 'S26', 'pixel10', 'pixel11']) {
    append(family, [row({2: period, 5: family}), row({5: '合計'}), row({3: '店點代碼'}), row({5: '庫存', 6: '銷量'}),
      ...codes.map(code => row({2: region, 3: code, 5: 1, 6: 0, 7: 0}))]);
  }
  return Buffer.from(XLSX.write(book, {type: 'array', bookType: 'xlsx'}));
}

module.exports = {workbook};
