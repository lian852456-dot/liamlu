import assert from 'node:assert/strict';
import test from 'node:test';
import XLSX from '../assets/vendor/xlsx.full.min.js';
import {parseFocus} from '../focus-tasks-core.mjs';
import {workbook} from './helpers/focus-tasks-workbook.cjs';

const stores = ['酒泉', '永吉', '復興南', '杭州南', '萬大', '通化', '大稻埕', '三創', '六張犁'];

function sourceWithGta6() {
  const book = XLSX.read(workbook(stores, 29), {type: 'buffer'});
  const sheet = book.Sheets['重點機款_個人'];
  XLSX.utils.sheet_add_aoa(sheet, [[1, 1], ['GTA6'], ['上線數', '未動店'], [], [1, 'Y'], [0, 'N']], {origin: 'AC1'});
  sheet.I6.v = 6;
  return {book, sheet};
}

test('imports the earlier five-item workbook', () => {
  const book = XLSX.read(workbook(stores, 29), {type: 'buffer'});
  const report = parseFocus(book, XLSX);
  assert.deepEqual(report.people.map(person => person.idle), [2, 5]);
});

test('reconciles six source items and uses five items for the dashboard', () => {
  const {book} = sourceWithGta6();
  const report = parseFocus(book, XLSX);
  assert.equal(report.stores.length, 9);
  assert.deepEqual(report.people.map(person => person.idle), [2, 5]);
  assert.deepEqual(report.people.map(person => person.actual), [[1, 1, 1, 0, 0], [0, 0, 0, 0, 0]]);
});

test('rejects inconsistent totals, flags, and regional counts in a six-item workbook', () => {
  for (const [cell, value, message] of [
    ['I6', 5, /個人動店紀錄不一致/],
    ['AD6', 'Y', /個人動店紀錄不一致/],
    ['AC1', 2, /個人明細與個人區彙總不一致/],
    ['AD1', 2, /個人明細與個人區彙總不一致/],
  ]) {
    const {book, sheet} = sourceWithGta6();
    sheet[cell].v = value;
    assert.throws(() => parseFocus(book, XLSX), message, cell);
  }
});
