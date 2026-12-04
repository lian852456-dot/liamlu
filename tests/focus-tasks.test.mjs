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

function sourceWithDecemberTasks() {
  const {book,sheet} = sourceWithGta6();
  const shops = XLSX.utils.sheet_to_json(book.Sheets['重點機款_店'],{header:1,defval:null});
  const eero = [[0,10,9], ['eero 6+ WiFi路由器',null,null], ['上線數','動店目標','未動店'], [0,2,'N']];
  const gta6 = [[2,1,4,7], ['GTA6',null,null,null], ['OP套裝','遊戲序號綁約','單購遊戲序號','合計'], [2,1,4,7]];
  shops[1][26] = 'vivo X500系列(11/1~)';
  for (const [i,row] of shops.entries()) {
    row.splice(26,0,...(eero[i]??[0,1,'N']));
    row.push(...(gta6[i]??[0,0,0,0]));
  }
  book.Sheets['重點機款_店'] = XLSX.utils.aoa_to_sheet(shops);
  XLSX.utils.sheet_add_aoa(sheet, [[1,1], ['eero 6+ WiFi路由器'], ['上線數','未動店'], [], [1,'Y'], [0,'N']], {origin:'AE1'});
  sheet.I6.v = 7;
  return {book,sheet};
}

test('imports the earlier five-item workbook', () => {
  const book = XLSX.read(workbook(stores, 29), {type: 'buffer'});
  const report = parseFocus(book, XLSX);
  assert.deepEqual(report.people.map(person => person.idle), [2, 5]);
  assert.deepEqual(report.area.additional,{});
});

test('reconciles six source items and uses five items for the dashboard', () => {
  const {book} = sourceWithGta6();
  const report = parseFocus(book, XLSX);
  assert.equal(report.stores.length, 9);
  assert.deepEqual(report.people.map(person => person.idle), [2, 5]);
  assert.deepEqual(report.people.map(person => person.actual), [[1, 1, 1, 0, 0], [0, 0, 0, 0, 0]]);
  assert.deepEqual(report.people.map(person=>person.additional),[{gta6:1},{gta6:0}]);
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

test('finds the annotated X500 group after an inserted task and reconciles seven personal activities', () => {
  const {book} = sourceWithDecemberTasks();
  const result = parseFocus(book,XLSX);
  assert.deepEqual(result.area.actual,[1,1,1,0,0]);
  assert.equal(result.area.x500Missing,9);
  assert.deepEqual(result.people.map(person=>person.idle),[2,5]);
  assert.deepEqual(result.area.additional,{eero:[0,10,9],gta6:[2,1,4,7]});
  assert.deepEqual(result.stores[0].additional,{eero:[0,2,1],gta6:[2,1,4,7]});
  assert.deepEqual(result.stores[1].additional,{eero:[0,1,1],gta6:[0,0,0,0]});
  assert.deepEqual(result.people.map(person=>person.additional),[{eero:1,gta6:1},{eero:0,gta6:0}]);
});

test('rejects inconsistent eero store flags and GTA6 store or section totals', () => {
  for (const [changes,message] of [
    [{AC4:'Y'},/eero 九店與區彙總不一致/],
    [{AL4:8},/GTA6 分項與合計不一致/],
    [{AI1:3,AL1:8},/GTA6 九店與區彙總不一致/]
  ]) {
    const {book} = sourceWithDecemberTasks();
    const sheet=book.Sheets['重點機款_店'];
    for(const [cell,value] of Object.entries(changes))sheet[cell].v=value;
    assert.throws(()=>parseFocus(book,XLSX),message);
  }
});

test('rejects invalid eero flags and regional totals', () => {
  for (const [cell,value,message] of [
    ['AF6','Y',/個人動店紀錄不一致/],
    ['AE1',2,/個人明細與個人區彙總不一致/],
    ['AF1',2,/個人明細與個人區彙總不一致/]
  ]) {
    const {book,sheet} = sourceWithDecemberTasks();
    sheet[cell].v = value;
    assert.throws(()=>parseFocus(book,XLSX),message,cell);
  }
});
