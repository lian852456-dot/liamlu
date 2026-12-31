'use strict';
const {test,expect}=require('@playwright/test');
const path=require('node:path');
const url=process.env.TEST_BASE_URL?new URL('product-stock-dashboard.html',process.env.TEST_BASE_URL).href:'file://'+path.resolve(__dirname,'../product-stock-dashboard.html');
const model='APPLE iPhone 18 Pro_512G-(勃根地紅)(5G)';
const synthSales='門市,品名,銷售日期,銷售數,銷售類型,申裝狀態\n台北酒泉,'+model+',2026/12/30,2,RT,\n台北酒泉,'+model+',2026/12/30,1,NP,申請中\n台北永吉,'+model+',2026/12/30,0,RT,\n';
const synthStock='門市,品名,庫存日期,庫存合計,現貨,在途,保留\n台北酒泉,'+model+',2026/12/31,8,5,2,1\n台北永吉,'+model+',2026/12/31,6,6,0,0\n';
test('Apple dashboard: synthetic import, proof, dates, tabs, downloads and mobile',async({page},testInfo)=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Never allow live service calls during the synthetic test.
  if(process.env.TEST_BASE_URL)await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(url).origin?route.continue():route.abort());
  await page.goto(url);await expect(page.locator('#kRate')).toHaveText('—');
  await expect(page.locator('[data-tab=daily]')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#importPanel')).not.toHaveAttribute('open','');await page.locator('#importPanel summary').click();
  await page.locator('#salesFile').setInputFiles({name:'synthetic-sales.csv',mimeType:'text/csv',buffer:Buffer.from(synthSales)});
  await expect(page.locator('#versionRows')).toContainText('synthetic-sales.csv');
  await page.locator('#stockFile').setInputFiles({name:'synthetic-stock.csv',mimeType:'text/csv',buffer:Buffer.from(synthStock)});
  await expect(page.locator('#versionRows')).toContainText('synthetic-stock.csv');
  await page.locator('#period').selectOption('single');await page.locator('#store').selectOption('台北酒泉');
  await expect(page.locator('#kRate')).toHaveText('—');
  for(const box of await page.locator('[data-action=complete]').all())await box.check();
  await expect(page.locator('#kRate')).toHaveText('20.00%');await expect(page.locator('#kStock')).toHaveText('8');await expect(page.locator('#dataStatus')).toContainText('跨日');
  await page.getByRole('button',{name:'規格庫存',exact:true}).click();await expect(page.locator('#reportTable')).toContainText('勃根地紅');
  await page.getByRole('button',{name:'銷售明細',exact:true}).click();await expect(page.locator('#reportTable')).toContainText('待確認 NP');
  await page.locator('#store').selectOption('台北永吉');await page.getByRole('button',{name:'庫存異常',exact:true}).click();await expect(page.locator('#reportTable')).toContainText('高庫存未售');
  await page.getByRole('button',{name:'每日報表',exact:true}).click();await page.getByRole('button',{name:'2026-12-30',exact:true}).click();await expect(page.locator('#period')).toHaveValue('single');await expect(page.locator('#scopeHeading')).toContainText('2026-12-30');await expect(page.locator('[data-tab=daily]')).toHaveAttribute('aria-pressed','true');
  await page.locator('#store').selectOption('');await page.getByRole('button',{name:'九店總覽',exact:true}).click();await expect(page.locator('#kRate')).toHaveText('—');await expect(page.locator('#reportTable')).toContainText('台北復興南');
  for(const id of ['csvExport','excelExport','pngExport','briefExport','saveSnapshot']){const promise=page.waitForEvent('download');await page.locator('#'+id).click();const d=await promise;expect(d.suggestedFilename()).toMatch(/北一二B_Apple/);}
  await page.locator('#importPanel').evaluate(e=>e.open=false);
  await page.screenshot({path:testInfo.outputPath('apple-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:testInfo.outputPath('apple-mobile.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await page.reload();await expect(page.locator('#kRate')).toHaveText('—');expect(errors).toEqual([]);
});

test('Apple dashboard: official-header warehouse CSV and sales channel columns',async({page})=>{
  const mock='APPLE iPhone 15 Pro_128G-(紫色)(5G)';
  if(process.env.TEST_BASE_URL)await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(url).origin?route.continue():route.abort());
  await page.goto(url);await page.locator('#importPanel summary').click();
  const sales=['業務分區,SIM_Bc_Nm,統計日期,料號,商品名稱,資料來源註記,筆數','北一二B,台北酒泉,2025/03/03,FICT-A1,'+mock+',NP已申請,2'].join('\n');
  const stock=['庫存明細表','門市名稱,區域名稱,日期,料號,品名,顏色,倉別,數量,庫存合計','台北酒泉,北一二B,1140304,FICT-A1,'+mock+',其他色,新品倉,3.0,3','台北酒泉,北一二B,1140304,FICT-A1,'+mock+',其他色,在途倉,1,1',',,,,,合計:,,,4'].join('\n');
  await page.locator('#salesFile').setInputFiles({name:'synthetic-official-sales.csv',mimeType:'text/csv',buffer:Buffer.from(sales)});
  await expect(page.locator('#versionRows')).toContainText('全機款銷售明細');
  await page.locator('#stockFile').setInputFiles({name:'synthetic-official-stock.csv',mimeType:'text/csv',buffer:Buffer.from(stock)});
  await expect(page.locator('#versionRows')).toContainText('INVRC 分倉格式');
  await page.locator('#period').selectOption('single');await page.locator('#store').selectOption('台北酒泉');
  for(const box of await page.locator('[data-action=complete]').all())await box.check();
  await expect(page.locator('#kSales')).toHaveText('2');await expect(page.locator('#kStock')).toHaveText('4');await expect(page.locator('#kRate')).toHaveText('33.33%');
  await page.getByRole('button',{name:'銷售明細',exact:true}).click();await expect(page.locator('#reportTable')).toContainText('紫色');await expect(page.locator('#reportTable')).not.toContainText('其他色');
  await page.locator('#store').selectOption('');await expect(page.locator('#kRate')).toHaveText('—');
});


test('Apple dashboard: date browser keeps range, selected-day drilldown, history exports',async({page},testInfo)=>{
  if(process.env.TEST_BASE_URL)await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(url).origin?route.continue():route.abort());
  await page.goto(url);
  await expect(page.locator('#dailyHistory')).toBeVisible();
  await expect(page.locator('#historyList')).toContainText('尚無採用報表');
  await page.locator('#importPanel summary').click();
  const sales='門市,品名,銷售日期,銷售數,銷售類型,申裝狀態\n台北酒泉,'+model+',2026/12/29,1,AQ,\n台北酒泉,'+model+',2026/12/30,2,RT,\n';
  const stock='門市,品名,庫存日期,庫存合計,現貨,在途,保留\n台北酒泉,'+model+',2026/12/30,8,6,1,1\n';
  await page.locator('#salesFile').setInputFiles({name:'history-sales.csv',mimeType:'text/csv',buffer:Buffer.from(sales)});
  await expect(page.locator('#versionRows')).toContainText('history-sales.csv');
  await page.locator('#stockFile').setInputFiles({name:'history-stock.csv',mimeType:'text/csv',buffer:Buffer.from(stock)});
  await expect(page.locator('#versionRows')).toContainText('history-stock.csv');
  for(const box of await page.locator('[data-action=complete]').all())await box.check();
  await page.locator('#store').selectOption('台北酒泉');
  await page.locator('#period').selectOption('custom');await page.locator('#startDate').fill('2026-12-29');await page.locator('#endDate').fill('2026-12-30');
  await page.locator('#importPanel summary').click();
  await expect(page.locator('#historyList .history-day')).toHaveCount(2);
  await expect(page.locator('#scopeHeading')).toContainText('2026-12-30');
  await expect(page.locator('#kSales')).toHaveText('2');
  await page.getByRole('button',{name:'2026-12-29',exact:true}).click();
  await expect(page.locator('#scopeHeading')).toContainText('2026-12-29');
  await expect(page.locator('#period')).toHaveValue('custom');await expect(page.locator('#startDate')).toHaveValue('2026-12-29');await expect(page.locator('#endDate')).toHaveValue('2026-12-30');
  await expect(page.locator('#kSales')).toHaveText('1');await expect(page.locator('#kStock')).toHaveText('8');await expect(page.locator('#kRate')).toHaveText('11.11%');await expect(page.locator('#scopeBadge')).toContainText('跨日');
  await expect(page.locator('#historyList [aria-current=date]')).toHaveAttribute('data-day','2026-12-29');
  await page.getByRole('button',{name:'機型／規格',exact:true}).click();await expect(page.locator('#reportTable')).toContainText('勃根地紅');await expect(page.locator('#reportTable')).toContainText('11.11%');
  for(const id of ['historyCsv','historyExcel']){const promise=page.waitForEvent('download');await page.locator('#'+id).click();expect((await promise).suggestedFilename()).toContain('歷日報表');}
  await page.getByRole('button',{name:'九店總覽',exact:true}).click();await expect(page.locator('#dailyHistory')).toBeHidden();await expect(page.locator('#kSales')).toHaveText('3');
  await page.getByRole('button',{name:'每日報表',exact:true}).click();await expect(page.locator('#scopeHeading')).toContainText('2026-12-29');
  await page.locator('#advancedPanel summary').click();await page.locator('#basis').selectOption('same');
  await expect(page.locator('#kStock')).toHaveText('—');await expect(page.locator('#kRate')).toHaveText('—');
  await page.locator('#advancedPanel summary').click();await page.getByRole('button',{name:'2026-12-30',exact:true}).click();
  await expect(page.locator('#kStock')).toHaveText('8');
  await page.screenshot({path:testInfo.outputPath('apple-daily-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:testInfo.outputPath('apple-daily-mobile.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await page.reload();await expect(page.locator('#historyList')).toContainText('尚無採用報表');await expect(page.locator('#kSales')).toHaveText('—');
});
