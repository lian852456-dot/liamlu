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
  await page.getByRole('button',{name:'每日報表',exact:true}).click();await page.getByRole('button',{name:'2026-12-30',exact:true}).click();await expect(page.locator('#period')).toHaveValue('single');
  await page.locator('#store').selectOption('');await page.getByRole('button',{name:'九店總覽',exact:true}).click();await expect(page.locator('#kRate')).toHaveText('—');await expect(page.locator('#reportTable')).toContainText('台北復興南');
  for(const id of ['csvExport','excelExport','pngExport','briefExport','saveSnapshot']){const promise=page.waitForEvent('download');await page.locator('#'+id).click();const d=await promise;expect(d.suggestedFilename()).toMatch(/北一二B_Apple/);}
  await page.locator('#importPanel').evaluate(e=>e.open=false);
  await page.screenshot({path:testInfo.outputPath('apple-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:testInfo.outputPath('apple-mobile.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await page.reload();await expect(page.locator('#kRate')).toHaveText('—');expect(errors).toEqual([]);
});
