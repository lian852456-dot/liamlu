const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../phone-stock-core.js');

test('只有庫存檔仍呈現最新快照，未提供的銷售與去化率不當成零', () => {
  const report = Core.buildReport([], [
    {store:'台北三創', model:'iPhone 18 Pro', quantity:99, date:'2026-10-02'},
    {store:'台北三創', model:'iPhone 18 Pro', quantity:3, date:'2026-10-03'},
    {store:'台北酒泉', model:'Pixel 11', quantity:2, date:'2026-10-03'},
    {store:'台北三創', model:'iPhone 18 Pro', quantity:100, date:'2026-10-05'}
  ], '2026-10-04');
  assert.equal(report.salesAvailable, false);
  assert.equal(report.stockDate, '2026-10-03');
  assert.equal(report.totalStock, 5);
  assert.equal(report.totalSales, null);
  assert.equal(report.totalRate, null);
  assert.deepEqual(report.salesDates, []);
  for (const row of [...report.storeSummary, ...report.modelSummary, ...Object.values(report.storeModels).flat()]) {
    assert.equal(row.sales, null);
    assert.equal(row.rate, null);
  }
  assert.equal(report.storeModels['台北三創'][0].stock, 3);
});

test('無日期庫存可單獨呈現；補上零銷售報表後才計算零去化率', () => {
  const stock = [{store:'台北三創', model:'iPhone 18 Pro', quantity:3, date:''}];
  const onlyStock = Core.buildReport(null, stock, '2026-10-04');
  assert.equal(onlyStock.totalStock, 3);
  assert.equal(onlyStock.totalRate, null);
  const withSales = Core.buildReport([{store:'台北三創', model:'iPhone 18 Pro', quantity:0, date:'2026-10-04'}], stock, '2026-10-04');
  assert.equal(withSales.salesAvailable, true);
  assert.equal(withSales.totalSales, 0);
  assert.equal(withSales.totalRate, 0);
  assert.equal(withSales.storeModels['台北三創'][0].rate, 0);
});

test('完整銷售報表日期與庫存快照可計算去化率', () => {
  const sales = Core.parseMatrix([
    ['店點', '機型', '銷售日期', '銷售數'],
    ['台灣大哥大數位生活台北三創直營', 'iPhone 18 Pro', '2026/09/18', 2],
    ['台北三創', 'iPhone 18 Pro', '2026/09/20', 1],
    ['台北酒泉', 'Pixel 11', '2026/09/17', 9]
  ], 'sales', '2026-09-20');
  const stock = Core.parseMatrix([
    ['店點名稱', '商品型號', '庫存日期', '可售庫存'],
    ['台北三創', 'iPhone 18 Pro', '2026/09/20', 3],
    ['台北三創', 'iPhone 18 Pro', '2026/09/19', 99],
    ['台北酒泉', 'Pixel 11', '2026/09/20', 7]
  ], 'stock', '2026-09-20');
  assert.deepEqual(sales.errors, []);
  assert.deepEqual(stock.errors, []);
  const report = Core.buildReport(sales.rows, stock.rows, '2026-09-20');
  assert.equal(report.startDate, '2026-09-18');
  assert.equal(report.stockDate, '2026-09-20');
  assert.equal(report.salesStartDate, '2026-09-17');
  assert.equal(report.salesEndDate, '2026-09-20');
  assert.equal(report.totalSales, 12);
  assert.equal(report.totalStock, 10);
  assert.equal(report.totalRate, 12 / 22);
  assert.deepEqual(report.salesDates, ['2026-09-17', '2026-09-18', '2026-09-20']);
  assert.deepEqual(report.storeSummary.find(row => row.store === '台北三創'), { store:'台北三創', sales:3, stock:3, salesByDate:{ '2026-09-17':0, '2026-09-18':2, '2026-09-20':1 }, rate:.5 });
  assert.deepEqual(report.modelSummary.find(row => row.model === 'iPhone 18 Pro').salesByDate, { '2026-09-17':0, '2026-09-18':2, '2026-09-20':1 });
});

test('近三日分欄銷售可隨截止日辨識，非北一二B店點不混入', () => {
  const result = Core.parseMatrix([
    ['門市', '機型', '9/18', '9/19', '9/20'],
    ['三創', 'Galaxy S26', 1, 2, 3],
    ['台中公益', 'Galaxy S26', 50, 50, 50]
  ], 'sales', '2026-09-20');
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 3);
  assert.deepEqual(result.rows.map(row => row.date), ['2026-09-18', '2026-09-19', '2026-09-20']);
  assert.match(result.warnings.join('\n'), /非北一二B店點/);
});

test('SAR26_4 銷貨與 INVRC101 庫存格式可辨識民國日期、數量與退貨', () => {
  const sales = Core.parseMatrix([
    ['序號', '區域', '店點名稱', '品名', '數量', '銷貨日期'],
    [1, '北一二B', '台灣大哥大數位生活台北三創', 'APPLE iPhone 18 Pro_256G-(黑)(5G)', 1, 1150920],
    [2, '北一二B', '台北杭州南', 'APPLE iPhone 18 Pro Max_256G-(勃根地紅)(5G)', -1, 1150920]
  ], 'sales', '2026-09-20');
  const stock = Core.parseMatrix([
    ['營業點代碼', '區域名稱', '門市名稱', '日期', '料號', '品名', '數量', '庫存合計'],
    ['DNB10307', '北一二B', '台灣大哥大數位生活台北三創', 1150920, 'H01001118340100', 'APPLE iPhone 18 Pro_256G-(黑)(5G)', 1, 4],
    ['DNB10146', '北一二B', '台北杭州南', 1150920, 'H0100111838E900', 'APPLE iPhone 18 Pro Max_256G-(勃根地紅)(5G)', 2, 2]
  ], 'stock', '2026-09-20');
  assert.deepEqual(sales.errors, []);
  assert.deepEqual(stock.errors, []);
  assert.deepEqual(sales.rows.map(row => row.date), ['2026-09-20', '2026-09-20']);
  assert.equal(sales.rows[1].quantity, -1, '退貨應扣回近三日銷售');
  const report = Core.buildReport(sales.rows, stock.rows, '2026-09-20');
  assert.equal(report.totalSales, 0);
  assert.equal(report.totalStock, 6);
  assert.equal(report.stockDate, '2026-09-20');
});

test('SAR26_4CSV 明細欄位左移時，仍以實際料號、數量與銷貨日期解析', () => {
  const sales = Core.parseMatrix([
    ['序號', '公司別', '區域', '店點代碼', '店點名稱', '銷貨單號', '組合料號', '料號', '品名', '活動名稱', '組合項目代碼', '組合促銷名稱', '促銷代碼', '專案名稱', 'SubId', '數量', '銷售金額', '抵用券折抵', '優惠折抵', '優惠折扣', '銷售淨額', '銷貨日期'],
    [1, 'TWM', '北一二B', 'DNB10307', '台灣大哥大數位生活台北三創', 'S35', 'H010', 'APPLE iPhone 18 Pro_256G-(黑)(5G)', 'AD766', '5G手機案', '72979312', 1, 31300, 0, 3500, 0, 27800, 1150920],
    [2, 'TWM', '北一二B', 'DNB10146', '台北杭州南', 'S36', 'H011', 'APPLE iPhone 18 Pro Max_256G-(銀)(5G)', 'AE264', '5G手機案', '72979566', -1, -49900, 0, 0, 0, -49900, 1150919]
  ], 'sales', '2026-09-20');
  assert.deepEqual(sales.errors, []);
  assert.deepEqual(sales.rows.map(row => row.model), ['APPLE iPhone 18 Pro_256G-(黑)(5G)', 'APPLE iPhone 18 Pro Max_256G-(銀)(5G)']);
  assert.deepEqual(sales.rows.map(row => row.quantity), [1, -1]);
  assert.deepEqual(sales.rows.map(row => row.date), ['2026-09-20', '2026-09-19']);
});

test('SAR26_4CSV 原始明細欄位正常對齊時，優先依表頭解析', () => {
  const sales = Core.parseMatrix([
    ['序號', '公司別', '區域', '店點代碼', '店點名稱', '銷貨單號', '組合料號', '料號', '品名', '活動名稱', '組合項目代碼', '組合促銷名稱', '促銷代碼', '專案名稱', 'SubId', '數量', '銷售金額', '抵用券折抵', '優惠折抵', '優惠折扣', '銷售淨額', '銷貨日期'],
    [1, 'TWM', '北一二B', 'DNB10307', '台灣大哥大數位生活台北三創', 'S35', 'H010', 'H01001118340100', 'APPLE iPhone 18 Pro_256G-(黑)(5G)', 'AD766', '72979312', '組合促銷', '促銷碼', '專案', 'SubId', 1, '31,300', 0, 3500, 0, '27,800', 1150920, '12:23:15', '', '', '15263-蔡後琪', '', '', 'SCMS0001', '']
  ], 'sales', '2026-09-20');
  assert.deepEqual(sales.errors, []);
  assert.deepEqual(sales.rows, [{ store:'台北三創', model:'APPLE iPhone 18 Pro_256G-(黑)(5G)', quantity:1, date:'2026-09-20' }]);
});

test('SAR26_4CSV 依報表區間保留早期日期並排除錯位產生的日期', () => {
  const sales = Core.parseMatrix([
    ['區間：', '115/09/18-115/09/22'],
    ['序號', '公司別', '區域', '店點代碼', '店點名稱', '銷貨單號', '組合料號', '料號', '品名', '活動名稱', '組合項目代碼', '組合促銷名稱', '促銷代碼', '專案名稱', 'SubId', '數量', '銷售金額', '抵用券折抵', '優惠折抵', '優惠折扣', '銷售淨額', '銷貨日期'],
    [1, 'TWM', '北一二B', 'DNB10307', '台灣大哥大數位生活台北三創', 'S35', 'H010', 'APPLE iPhone 18 Pro_256G-(黑)(5G)', 'AD766', '5G手機案', '72979312', 1, 31300, 0, 3500, 0, 27800, 1150918],
    [2, 'TWM', '北一二B', 'DNB10307', '台灣大哥大數位生活台北三創', 'S36', 'H010', 'APPLE iPhone 18 Pro_256G-(銀)(5G)', 'AD766', '5G手機案', '72979312', 1, 31300, 0, 3500, 0, 27800, 1150921]
  ], 'sales', '2026-09-22');
  assert.deepEqual(sales.errors, []);
  assert.deepEqual(sales.rows.map(row => row.date), ['2026-09-18', '2026-09-21']);
});

test('督導入口包含手機本機雙檔工具，日誌檢查不再位於同仁大廳', () => {
  const root = path.resolve(__dirname, '..');
  const home = fs.readFileSync(path.join(root, 'home.html'), 'utf8');
  const supervisor = home.slice(home.indexOf('aria-label="督導專區"'), home.indexOf('</nav>', home.indexOf('aria-label="督導專區"')));
  const staff = home.slice(home.indexOf('aria-label="同仁大廳"'), home.indexOf('</nav>', home.indexOf('aria-label="同仁大廳"')));
  assert.match(supervisor, /href="product-stock-dashboard\.html"[\s\S]*商品庫存與去化/);
  assert.match(fs.readFileSync(path.join(root,"product-stock-dashboard.html"),"utf8"),/href="phone-stock-dashboard\.html"/);
  const quick = home.match(/<nav class="quick-grid" aria-label="常用入口">([\s\S]*?)<\/nav>/)[1];
  assert.doesNotMatch(supervisor, /daily-log-dashboard\.html/);
  assert.match(quick, /href="daily-log-dashboard\.html"[\s\S]*每日日誌檢查/);
  assert.doesNotMatch(staff, /daily-log-dashboard\.html/);
});

test('庫存檔本機解析，只有明確按同步鍵才發布庫存快照', () => {
  const root = path.resolve(__dirname, '..');
  const page = fs.readFileSync(path.join(root, 'phone-stock-dashboard.html'), 'utf8');
  const controller = fs.readFileSync(path.join(root, 'phone-stock-dashboard.js'), 'utf8');
  assert.match(page, /src="workbook-reader\.js/);
  assert.doesNotMatch(page, /<script[^>]+src="assets\/vendor\/xlsx/);
  assert.match(fs.readFileSync(path.join(root, 'workbook-reader.js'), 'utf8'), /assets\/vendor\/xlsx\.full\.min\.js/);
  assert.match(page, /id="salesFile" type="file"/);
  assert.match(page, /id="stockFile" type="file"/);
  assert.match(page, /id="modelQuery" type="search"/);
  assert.match(page, /id="minSales" type="number"/);
  assert.match(page, /id="minStock" type="number"/);
  assert.match(page, /option value="">— 各店庫存明細 —/);
  assert.match(page, /id="storeTableHead"/);
  assert.match(page, /id="modelTableHead"/);
  assert.match(page, /銷售 ÷（銷售＋庫存）/);
  assert.match(page, /id="publishStock" type="button" disabled/);
  assert.match(controller, /action:'phone_stock_publish'/);
  assert.match(controller, /rows = \[\.\.\.grouped\]/);
  assert.doesNotMatch(controller, /sales:.*quantity|saleRows:.*state\.sales/);
  assert.match(controller, /MAX_FILE_BYTES = 20 \* 1024 \* 1024/);
  assert.match(controller, /new TextDecoder\('big5'\)/);
  assert.match(controller, /type:'string'/);
  assert.match(controller, /minimumValue\('minSales'\)/);
  assert.match(controller, /modelRowsForScope\(selected\)/);
  assert.match(controller, /showStore:true/);
  assert.match(controller, /salesHeaderCells\(report\)/);
});
