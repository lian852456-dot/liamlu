const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Core = require('../daily-log-core.js');

test('延後出現的七欄表頭仍可辨識', () => {
  const matrix = [
    ['北一二B 日誌匯出'],
    [],
    ['店點', '填寫人員', '填寫時間', '檢查項目', '處理狀態', '大項名稱', '細項名稱']
  ];
  const found = Core.detectHeader(matrix);
  assert.equal(found.rowIndex, 2);
  assert.deepEqual(found.map, {
    store:0,
    submitter:1,
    submittedAt:2,
    formName:3,
    status:4,
    section:5,
    itemText:6
  });
});

test('已確認的每日四項、每週四項與每月兩項都有固定分類', () => {
  const cases = [
    ['店務行事曆', 'calendar'],
    ['每日營業前檢查表', 'opening'],
    ['每日營業中檢查表', 'midday'],
    ['每日打烊後檢查表', 'closing'],
    ['門市環境檢查表（第一週，每周日前完成）', 'environment-w1'],
    ['門市環境檢查表(第二週)', 'environment-w2'],
    ['門市環境檢查表（第三週）', 'environment-w3'],
    ['門市環境檢查表（第四週）', 'environment-w4'],
    ['重要店務物品清點表', 'inventory'],
    ['資安個資檢查表', 'security']
  ];
  assert.equal(Core.FORM_DEFINITIONS.length, 10);
  cases.forEach(([input, id]) => assert.equal(Core.classifyForm(input)?.id, id));
  assert.equal(Core.classifyForm('門市環境檢查表（第五週）'), null);
});

test('門市、日期與狀態可容忍常見匯出格式', () => {
  assert.equal(Core.canonicalStore('台灣大哥大數位生活台北三創直營'), '台北三創');
  assert.equal(Core.canonicalStore('六張犁'), '台北六張犁');
  assert.equal(Core.normalizeDate('2026/9/2 10:30'), '2026-09-02');
  assert.equal(Core.normalizeDate(25569), '1970-01-01');
  assert.equal(Core.normalizeStatus('已完成'), 'done');
  assert.equal(Core.normalizeStatus('未完成'), 'pending');
  assert.equal(Core.normalizeStatus('人工複核'), 'unknown');
});

test('解析保留長細項，未定義表單不混入正式結果', () => {
  const longItem = '確認展示手機、平板及配件均依規定定位，價卡內容正確，並完成逐項清潔與異常回報。';
  const matrix = [
    ['報表產生時間', '2026-09-02'],
    ['店點', '填寫人員', '填寫時間', '檢查項目', '處理狀態', '大項名稱', '細項名稱'],
    ['台北三創', '王小明', '2026/09/02 09:15', '每日營業前檢查表', '已完成', '展示區', longItem],
    ['台北三創', '王小明', '2026/09/02 09:20', '自訂臨時檢查', '已完成', '其他', '臨時題目']
  ];
  const result = Core.normalizeMatrix(matrix, { asOfDate:'2026-09-02' });
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].itemText, longItem);
  assert.equal(result.rows[0].formId, 'opening');
  assert.equal(result.unknownForms.length, 1);
  assert.match(result.warnings.at(-1), /正式發布前需確認/);
});

test('跨午夜填寫的打烊後檢查仍歸入檢查年月日', () => {
  const matrix = [
    ['店點', '檢查年月日', '填寫人員', '填寫時間', '檢查項目', '處理狀態', '大項名稱', '細項名稱'],
    ['台北酒泉', '2026/09/02', '王小明', '2026/09/03 00:18', '每日檢查表-打烊後', '已完成', '閉店作業', '完成打烊檢查']
  ];
  const result = Core.normalizeMatrix(matrix, { asOfDate:'2026-09-02' });
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].formId, 'closing');
  assert.equal(result.rows[0].date, '2026-09-02');
  assert.equal(result.rows[0].submittedAt, '2026-09-03 00:18');
  assert.equal(Core.buildDashboard(result.rows, '2026-09-02').stores[0].daily.find(item => item.id === 'closing').status, 'done');
});

test('表單後方的空白狀態列不會把全數完成誤判為未完成', () => {
  const rows = Array.from({ length:23 }, (_, index) => ({
    store:'台北酒泉', date:'2026-09-02', month:'2026-09', formId:'closing',
    status:'done', statusRaw:'已完成', submittedAt:'2026-09-03 00:18',
    submitter:'王小明', section:'閉店作業', itemText:`完成項目 ${index + 1}`
  }));
  rows.push({
    store:'台北酒泉', date:'2026-09-02', month:'2026-09', formId:'closing',
    status:'pending', statusRaw:'', submittedAt:'', submitter:'', section:'', itemText:'彙總列'
  });
  const closing = Core.buildDashboard(rows, '2026-09-02').stores[0].daily.find(item => item.id === 'closing');
  assert.equal(closing.status, 'done');
  assert.equal(closing.doneItems, 23);
  assert.equal(closing.totalItems, 23);
});

test('有正式回填資料時忽略同表單未填寫的預設列', () => {
  const definition = { id:'closing', label:'打烊後', cadence:'daily' };
  const summary = Core.summarizeForm([
    { formId:'closing', status:'pending', statusRaw:'未完成', submittedAt:'', itemText:'預設題目' },
    { formId:'closing', status:'done', statusRaw:'已完成', submittedAt:'2026-09-02 21:20', itemText:'正式回填' }
  ], definition);

  assert.equal(summary.status, 'done');
  assert.equal(summary.doneItems, 1);
  assert.equal(summary.totalItems, 1);
  assert.equal(summary.submittedAt, '2026-09-02 21:20');
});

test('到期判斷排除尚未到期的週表與月表', () => {
  const rows = [
    {
      store:'台北酒泉', date:'2026-09-02', month:'2026-09', formId:'calendar',
      status:'done', submittedAt:'2026-09-02 09:00', submitter:'A', section:'店務', itemText:'查看今日事項'
    },
    {
      store:'台北酒泉', date:'2026-09-01', month:'2026-09', formId:'inventory',
      status:'done', submittedAt:'2026-09-01 10:00', submitter:'A', section:'清點', itemText:'完成清點'
    }
  ];
  const model = Core.buildDashboard(rows, '2026-09-02');
  const firstStore = model.stores[0];
  assert.equal(model.dailyExpected, 36);
  assert.equal(model.weeklyExpected, 36);
  assert.equal(model.monthlyExpected, 18);
  assert.equal(model.exceptionCount, 43);
  assert.ok(firstStore.weekly.every(item => item.status === 'upcoming' && item.isDue === false));
  assert.equal(firstStore.monthly.find(item => item.id === 'inventory').status, 'done');
  assert.equal(firstStore.monthly.find(item => item.id === 'security').status, 'upcoming');
  assert.equal(Core.dueDateFor(Core.FORM_DEFINITIONS.find(item => item.id === 'environment-w1'), '2026-09-02'), '2026-09-06');
});

test('群組提醒只列已到期需追蹤項目並附完成摘要', () => {
  const rows = [{
    store:'台北酒泉', date:'2026-09-02', month:'2026-09', formId:'calendar',
    status:'done', submittedAt:'2026-09-02 09:00', submitter:'A', section:'店務', itemText:'查看今日事項'
  }];
  const model = Core.buildDashboard(rows, '2026-09-02');
  const reminder = Core.buildGroupReminder(model, [{ store:'台北酒泉', formName:'臨時測試表' }]);
  assert.match(reminder, /📋 北一二B每日日誌提醒｜2026\/09\/02/);
  assert.match(reminder, /完成：每日 1\/36｜每週 0\/36｜每月 0\/18/);
  assert.match(reminder, /台北酒泉｜每日：營業前（缺資料）、營業中（缺資料）、打烊後（缺資料）｜每月：物品清點（缺資料）｜未定義表單：臨時測試表/);
  assert.doesNotMatch(reminder, /第一週（未到期）/);
  assert.match(reminder, /需追蹤 45 項/);
});

test('獨立店務行事曆報表可依店名或營業點代碼解析', () => {
  const matrix = [
    ['店務行事曆填寫狀況'],
    ['機密等級：'],
    ['檢查日期', '督導區', '業務督導姓名', '營業點代碼', '店點名稱', '檢查人員', '填寫時間', '處理狀態'],
    ['2026/09/02', '北一二B', '盧*榮', 'DNB10307', '台灣大哥大數位生活台北三創', '鍾*玲', '2026-09-02 16:35', '已完成'],
    ['2026/09/02', '北一二B', '盧*榮', 'DNB10440', '', '劉*妮', '2026-09-02 16:58', '未完成']
  ];
  const result = Core.normalizeCalendarMatrix(matrix);
  assert.deepEqual(result.errors, []);
  assert.equal(result.meta.headerRow, 2);
  assert.deepEqual(result.rows.map(row => [row.store, row.date, row.formId, row.status]), [
    ['台北三創', '2026-09-02', 'calendar', 'done'],
    ['台北六張犁', '2026-09-02', 'calendar', 'pending']
  ]);
});

test('獨立行事曆只覆蓋相同店點與日期的行事曆列', () => {
  const logRows = [
    { store:'台北三創', date:'2026-09-02', formId:'calendar', status:'pending' },
    { store:'台北三創', date:'2026-09-02', formId:'opening', status:'done' },
    { store:'台北三創', date:'2026-09-01', formId:'calendar', status:'done' }
  ];
  const calendarRows = [{ store:'台北三創', date:'2026-09-02', formId:'calendar', status:'done' }];
  const merged = Core.mergeLogAndCalendarRows(logRows, calendarRows);
  assert.equal(merged.length, 3);
  assert.equal(merged.find(row => row.date === '2026-09-02' && row.formId === 'calendar').status, 'done');
  assert.equal(merged.find(row => row.date === '2026-09-01' && row.formId === 'calendar').status, 'done');
});

test('頁面契約使用本機 SheetJS、標示候選版並接入同仁大廳', () => {
  const root = path.resolve(__dirname, '..');
  const page = fs.readFileSync(path.join(root, 'daily-log-dashboard.html'), 'utf8');
  const controller = fs.readFileSync(path.join(root, 'daily-log-dashboard.js'), 'utf8');
  const home = fs.readFileSync(path.join(root, 'home.html'), 'utf8');
  assert.match(page, /src="workbook-reader\.js/);
  assert.doesNotMatch(page, /<script[^>]+src="assets\/vendor\/xlsx/);
  assert.match(fs.readFileSync(path.join(root, 'workbook-reader.js'), 'utf8'), /assets\/vendor\/xlsx\.full\.min\.js/);
  assert.doesNotMatch(page, /https?:\/\//);
  assert.match(page, /<input class="file-input" id="fileInput" type="file" accept="\.xlsx,\.xls,\.csv,\.tsv">/);
  assert.doesNotMatch(page, /id="chooseFile"/);
  assert.match(page, /<script src="daily-log-dashboard\.js\?v=20261218-month-progress"><\/script>/);
  assert.doesNotMatch(page, /type="module" src="daily-log-dashboard\.js"/);
  assert.match(page, /候選版 · 本機預覽/);
  assert.match(page, /尚未寫入雲端/);
  assert.match(controller, /bei12b_daily_log_snapshot_v1/);
  assert.match(controller, /MAX_FILE_BYTES = 20 \* 1024 \* 1024/);
  assert.match(controller, /SUPPORTED_EXTENSIONS = new Set\(\['xlsx', 'xls', 'csv', 'tsv'\]\)/);
  assert.match(page, /id="copyReminder"[^>]*>一鍵複製群組提醒</);
  assert.match(controller, /Core\.buildGroupReminder/);
  assert.match(page, /id="calendarFileInput" type="file"/);
  assert.match(page, /店務行事曆 Excel/);
  assert.match(controller, /Core\.chooseBestCalendarSheet/);
  assert.match(page, /daily-log-dashboard\.js\?v=20261218-month-progress/);
  assert.match(home, /href="daily-log-dashboard\.html"/);
  assert.match(home, />每日日誌檢查</);
  assert.match(page, /daily-log-dashboard\.css\?v=20261218-month-progress/);
  assert.match(page, /<div class="daily-date-row">[\s\S]*?<label for="viewDate">查看日期<\/label>[\s\S]*?<input id="viewDate" type="date">/);
  assert.ok(page.indexOf('class="daily-date-row"') > page.indexOf('data-view="daily"'), '查看日期應位於分頁控制項之後');
});



test('整月每日回填以表單為單位，列出每一天和短少原因', () => {
  const row = (date, formId, status, extra={}) => ({store:'台北酒泉', date, month:date.slice(0,7), formId, status, ...extra});
  const rows = [
    row('2026-12-01','opening','done'),
    row('2026-12-01','opening','done'),
    row('2026-12-01','calendar','pending'),
    row('2026-12-01','midday','unknown'),
    row('2026-12-02','closing','done',{submittedAt:'2026-12-03 00:18'}),
    row('2026-12-03','opening','done'),
    row('2026-11-30','opening','done'),
    row('2026-12-01','inventory','done')
  ];
  const model = Core.buildMonthlyDailyProgress(rows,'2026-12-02','2026-12-18');
  const store = model.stores.find(s => s.store === '台北酒泉');
  assert.equal(model.days,2);
  assert.equal(model.fullMonthExpected,124);
  assert.deepEqual([store.done,store.expected,store.short,store.pending,store.missing,store.unknown],[2,8,6,1,4,1]);
  assert.deepEqual(store.gaps.map(g => [g.date,g.count]),[['2026-12-01',3],['2026-12-02',3]]);
  assert.deepEqual(store.gaps[0].forms.map(f => [f.id,f.status]),[['calendar','pending'],['midday','unknown'],['closing','missing']]);
  assert.equal(model.totals.expected,72);
  assert.equal(model.totals.short,70);
});

test('整月回填遇缺報表不冒充未回填，未來日期不計入', () => {
  const model = Core.buildMonthlyDailyProgress([], '2026-12-31','2026-12-18');
  assert.equal(model.days,18);
  assert.equal(model.end,'2026-12-18');
  assert.equal(model.totals.expected,648);
  assert.equal(model.totals.missing,648);
  assert.equal(model.totals.pending,0);
  assert.equal(model.stores[0].gaps.length,18);
  const future = Core.buildMonthlyDailyProgress([], '2027-01-10','2026-12-18');
  assert.equal(future.days,0);
  assert.equal(future.end,'');
  assert.equal(future.totals.short,0);
  assert.equal(Core.buildMonthlyDailyProgress([], '2028-02-29','2028-03-01').fullMonthExpected,116);
});

test('月累計重新統計已補回、完整及跨月回填', () => {
  const rows = Core.FORM_DEFINITIONS.filter(f => f.cadence === 'daily').map(f => ({
    store:'台北酒泉', date:'2026-12-01', formId:f.id, status:'done', submittedAt:'2026-12-02 00:18'
  }));
  const model = Core.buildMonthlyDailyProgress(rows,'2026-12-01','2026-12-02');
  assert.equal(model.stores[0].done,4);
  assert.equal(model.stores[0].short,0);
  assert.deepEqual(model.stores[0].gaps,[]);
  assert.equal(Core.buildMonthlyDailyProgress(rows,'2026-11-30','2026-12-02').stores[0].done,0);
});

test('右側整月進度已接線並保留日期切換', () => {
  const root = path.resolve(__dirname,'..');
  const page = fs.readFileSync(path.join(root,'daily-log-dashboard.html'),'utf8');
  const controller = fs.readFileSync(path.join(root,'daily-log-dashboard.js'),'utf8');
  assert.match(page, /整月進度｜每日回填/);
  assert.doesNotMatch(page, /本週進度/);
  assert.match(controller, /Core\.buildMonthlyDailyProgress\(state\.snapshot\.rows, selectedDate, state\.snapshot\.asOfDate\)/);
  assert.match(controller, /renderMonthlyProgress\(model\.date\)/);
  assert.match(page, /data-days="-1"/);
  assert.match(page, /data-days="1"/);
});

test('月累計畫面顯示九店、短少日期及可展開明細，換日後更新', () => {
  const vm = require('node:vm');
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, { value:'', textContent:'', innerHTML:'', hidden:false, disabled:false,
      classList:{add(){},remove(){},toggle(){}}, handlers:{}, addEventListener(type,handler){this.handlers[type]=handler;} });
    return elements.get(id);
  }
  const rows = [
    {store:'台北酒泉',date:'2026-12-01',month:'2026-12',formId:'calendar',status:'pending'},
    {store:'台北酒泉',date:'2026-12-01',month:'2026-12',formId:'opening',status:'done'},
    {store:'台北酒泉',date:'2026-12-02',month:'2026-12',formId:'closing',status:'done'}
  ];
  const snapshot = {rows,asOfDate:'2026-12-02',fileName:'synthetic.xls'};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','daily-log-dashboard.js'),'utf8'), {
    window:{DailyLogCore:Core},document:{getElementById:element,querySelectorAll:()=>[]},
    localStorage:{getItem:()=>JSON.stringify(snapshot)},Intl,Date
  });
  assert.equal((element('monthProgressBars').innerHTML.match(/class="month-row"/g)||[]).length,9);
  assert.match(element('monthProgressSummary').innerHTML,/短少 70 筆/);
  assert.match(element('monthProgressBars').innerHTML,/1日×3/);
  assert.match(element('monthProgressBars').innerHTML,/行事曆（未完成）/);
  assert.match(element('monthProgressBars').innerHTML,/缺漏明細/);
  element('viewDate').value='2026-12-01';
  element('viewDate').handlers.change();
  assert.match(element('monthProgressSummary').innerHTML,/短少 35 筆/);
  assert.doesNotMatch(element('monthProgressBars').innerHTML,/2日×/);
  element('viewDate').value='2027-01-01';
  element('viewDate').handlers.change();
  assert.match(element('monthProgressSummary').textContent,/超出資料基準日/);
  assert.equal(element('monthProgressBars').innerHTML,'');
});
