const {test,expect}=require('@playwright/test'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path'),crypto=require('node:crypto');
const redesigned=['awards','personal','focus-tasks','op-series'];
const inventory=require('../html-export-inventory.json'),{fixture}=require('./helpers/readonly-dashboard-fixture.cjs'),D=require('./helpers/department-readonly-synthetic.cjs'),X=require('../assets/vendor/xlsx.full.min.js'),{source}=require('./helpers/renewal-detail-workbook.cjs'),{createRuntime,parsed,OPERATOR}=require('./helpers/tradein-synthetic-runtime.cjs');
let server,base;const results=[];
test.beforeAll(async()=>{const root=path.resolve(__dirname,'..');server=http.createServer(async(req,res)=>{try{const f=path.resolve(root,'.'+new URL(req.url,'http://local').pathname);if(path.relative(root,f).startsWith('..'))throw Error();const b=await fs.readFile(f);res.writeHead(200,{'Content-Type':({'.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2'}[path.extname(f)]||'text/html')+';charset=utf-8'});res.end(b);}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;});
test.afterAll(async()=>{await fs.writeFile(path.join(test.info().project.outputDir,'html-download-coverage.json'),JSON.stringify(results,null,2));await new Promise(r=>server.close(r));});
async function route(page,handler){await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin===base)return r.continue();if(u.hostname!=='script.google.com')return r.abort();let p;try{p=JSON.parse(r.request().postData());}catch{p=JSON.parse(new URLSearchParams(r.request().postData()).get('payload'));}if(!p)p=Object.fromEntries(u.searchParams);const data=handler(p);if(u.searchParams.get('transport')==='iframe'){const m=JSON.stringify({type:'north12b-gas-response-v1',requestId:u.searchParams.get('requestId'),body:data}).replace(/</g,'\\u003c');return r.fulfill({contentType:'text/html;charset=utf-8',body:'<meta charset="utf-8"><script>top.postMessage('+m+',"*")</script>'});}return r.fulfill({json:data});});}
async function openDownloadedOffline(browser,bytes,kind,info,website){
 const html=bytes.toString('utf8');expect(Buffer.from(html).equals(bytes)).toBe(true);expect(html.startsWith('<!doctype html>\n')).toBe(true);expect(html).toContain('north12-single-html/v1');
 const context=await browser.newContext({offline:true,viewport:{width:390,height:900}}),page=await context.newPage(),network=[],errors=[];page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});page.on('pageerror',e=>errors.push(e.message));
 // Load the actual downloaded bytes into a fresh browser while it is already
 // offline. No document URL, server, cached assets or blocked reference file is used.
 await page.setContent(html,{waitUntil:'load'});await expect(page.locator('h1').first()).toBeVisible();
 await expect(page.locator('script[src],link[href],iframe,form,input[type=file],input[type=password]')).toHaveCount(0);
 if(kind==='kpi'){
  await expect(page.locator('#stores')).toContainText('區內TOP3');
  await expect(page.locator('#stores')).toContainText('AQ 來客數');
  await expect(page.locator('#stores')).toContainText('締結率');
  if(website?.matrix){
   expect(await page.locator('#stores table tr').allTextContents()).toEqual(website.matrix);
   await expect(page.locator('#stores [data-conversion-version]')).toContainText('版本 1');
   await expect(page.locator('#detail-group')).toHaveValue('addon');
   await expect(page.locator('#store-details tbody tr:visible').filter({hasText:'附掛得分'})).toHaveCount(1);
  }
  await page.locator('#search').fill('找不到的合成值');
  await expect(page.locator('#personal tbody tr:visible')).toHaveCount(0);
  await page.locator('#search').fill('');
 }
 if(redesigned.includes(kind)){
  const search=page.locator('#search');
  const visibleRows=page.locator('section tbody tr:visible');
  await search.fill('找不到的合成值');
  await expect(visibleRows).toHaveCount(0);
  await expect(page.locator('#search-status')).toHaveText('沒有符合的資料');
  await search.fill('');
  expect(await visibleRows.count()).toBeGreaterThan(0);
  const mobileLayout=await visibleRows.first().evaluate(row=>({
   type:getComputedStyle(row).display,label:getComputedStyle(row.cells[1],'::before').content,
   fits:[...document.querySelectorAll('.scroll')].every(el=>el.scrollWidth<=el.clientWidth)
  }));
  expect(mobileLayout).toMatchObject({type:'grid',fits:true});
  expect(mobileLayout.label).not.toBe('none');
  if(kind==='awards'){
   await expect(page.locator('#priorities > details[open] h3')).toHaveText('未達標機款');
   await expect(page.locator('#store-priorities tbody tr')).toHaveCount(9);
   if(website?.awardBasis)await expect(page.locator('#award-ranking > details[open] > summary')).toHaveText('推估獎金');
   const group=page.locator('#models details:not([open])',{hasText:'店長'}).first();
   await expect(group).not.toHaveAttribute('open','');
   const label=await group.locator('summary').textContent();
   await group.locator('summary').click();
   await expect(page.locator('#models details[open]',{hasText:label}).locator('tbody tr').first()).toBeVisible();
  }
  if(kind==='personal'){
   await expect(page.locator('#performance tbody tr')).toHaveCount(1);
   await expect(page.locator('#personal-awards tbody tr')).toHaveCount(1);
  }
  if(kind==='focus-tasks'){
   expect(await page.locator('#staff thead th').allTextContents()).toEqual(website.headers);
   await expect(page.locator('#inventory details[open] summary')).toHaveText(website.family);
   await expect(page.locator('#staff')).toContainText('表現篩選為「落後」，共 1／2 位');
   await expect(page.locator('#staff')).toContainText('個人表未列此門市同仁');
   await expect(page.locator('#staff')).not.toContainText('測＊一');
   await expect(page.locator('#staff')).toContainText('測＊二');
  }
  if(kind==='op-series'){
   expect(await page.locator('#store-progress th').allTextContents()).toEqual(website.headers);
   await expect(page.locator('#structure details[open] details[open] summary')).toHaveText('商品');
   await expect(page.locator('#store-progress tbody tr')).toHaveCount(1);
   await expect(page.locator('#store-progress')).toContainText('差 3 件');
   await expect(page.locator('#structure')).not.toContainText('合成另一商品');
   await search.fill('合成商品');
   await expect(page.locator('#structure tbody tr:visible')).toHaveCount(1);
   await search.fill('');
  }
  await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0);});
  await page.setViewportSize({width:1440,height:960});
  await expect(visibleRows.first()).toHaveCSS('display','table-row');
  expect(await page.locator('.scroll').evaluateAll(tables=>tables.every(table=>table.scrollWidth<=table.clientWidth))).toBe(true);
  await page.screenshot({path:info.outputPath('offline-desktop.png')});
  await page.setViewportSize({width:390,height:900});
 }
 if(kind==='store'){await page.locator('[data-tab=traffic]').click();await page.locator('#store').selectOption({index:1});}
 if(kind==='officer'){
  await expect(page.locator('#region')).toHaveValue(website.region);
  await expect(page.locator('#store')).toHaveValue(website.store);
  await expect(page.locator('#channel')).toHaveValue('aq');
  await expect(page.locator('#source')).toHaveAttribute('open','');
  expect(await page.locator('#overview').textContent()).toBe(website.overview);
  await page.locator('[data-tab=insights]').click();await expect(page.locator('#content')).toContainText('Tier A～F');
 }
 if(kind==='department'){await page.locator('[data-tab=gold]').click();await expect(page.locator('#peopleBody')).toContainText('測＊員');}
 if(kind==='patrol'){await page.locator('#query').fill('合成缺失');await expect(page.locator('#visible')).toContainText('1');}
 if(kind==='tradein'){await expect(page.locator('main')).toContainText('合成高價機');await expect(page.locator('main')).toContainText('1,000 元');await page.locator('#query').fill('不存在');await expect(page.locator('#count')).toContainText('顯示 0');await page.locator('#query').fill('');}
 if(kind.startsWith('query-')){await expect(page.locator('#queryStatus')).toContainText('唯讀快照');const sourceKind=kind.slice(6);await page.locator('#'+sourceKind+'Tab').click();await page.locator('#'+sourceKind+'Search').fill('不存在的合成機款');await expect(page.locator('#'+sourceKind+'Results')).toContainText('沒有符合');await page.locator('#'+sourceKind+'Search').fill('');}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(network).toEqual([]);expect(errors).toEqual([]);await page.screenshot({path:info.outputPath('offline-open.png'),fullPage:false});await context.close();
 return {offlineBeforeLoad:true,externalRequests:0,pageErrors:0,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
}
const book=()=>({name:'SYNTHETIC-full-renewal.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(X.write(source(),{bookType:'xlsx',type:'buffer'}))});
async function passwordBattle(page,f){
 const expiresAt=Date.now()+1800000,token='B1_a_'+'a'.repeat(64);
 await route(page,p=>{
  if(p.action==='employee_login')return {status:'ok',token,expiresAt,battleViewAvailable:true,trustSource:'password-bound'};
  if(p.action==='employee_dashboard_read')return {
   status:'ok',expiresAt,battleExpiresAt:expiresAt-1800000+86400000,trustSource:'password-bound',phoneEligible:false,...f
  };
  return {status:'ok',enabled:true,passwordAvailable:true};
 });
 await page.goto(base+'/kpi-battle.html');
 await page.locator('[data-b-employee]').fill('SYNTH01');
 await page.locator('[data-b-password]').fill('SYNTH_PASSWORD');
 await page.locator('[data-b-submit]').click();
 await expect(page.locator('#dashboard-b-access')).toHaveAttribute('data-state','active');
}
async function battle(page,entry){
 const f=fixture();
 f.privateResult.snapshot.conversionStatus={status:'verified',revision:1};
 const compact=entry.page.startsWith('kpi-battle');
 if(compact){
  await passwordBattle(page,f);
  if(entry.kind!=='kpi')await page.locator('[data-b-module='+entry.kind+']').click();
 }else{
  await route(page,p=>p.action==='private_access'?f.privateResult:p.action==='kpicalc_access'?f.kpiResult:{status:'error',message:'synthetic unrelated read'});
  await page.goto(base+'/'+entry.page);
  if(entry.page.startsWith('index'))await page.getByRole('button',{name:/KPI戰情/}).click();
  await page.locator('[data-b-a]').click();
  const area=entry.page.startsWith('awards')?'awardsBattleContent':'kpiBattleContent';
  await page.locator('#'+area+' #privateEmployeeId').fill('SYNTH01');
  await page.locator('#'+area+' [data-private-dashboard-action=login]').click();
  if(entry.kind==='personal')await page.locator('#kpiBattlePersonalBtn').click();
  if(entry.kind==='awards'&&entry.page.startsWith('index'))await page.getByRole('button',{name:/台獎戰情/}).click();
 }
 if(entry.kind==='personal')await page.locator('#kpiBattlePersonalStore').selectOption({index:1});
 await expect(page.locator(entry.control)).toBeEnabled();
}
async function focusTasks(page,entry){
 await passwordBattle(page,fixture());
 await page.locator('[data-b-module=focus-tasks]').click();
 const frame=page.frameLocator('#panel-focus-tasks iframe');
 await expect(frame.locator('#file')).toBeEnabled();
 const {workbook}=require('./helpers/focus-tasks-workbook.cjs');
 const stores=['酒泉','永吉','復興南','杭州南','萬大','通化','大稻埕','三創','六張犁'];
 await frame.locator('#file').setInputFiles({name:'SYNTHETIC-focus.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:workbook(stores,3)});
 await expect(frame.locator('#status')).toContainText('SYNTHETIC-focus.xlsx');
 await frame.getByRole('slider').press('Home');
 return frame.locator(entry.control);
}
async function opSeries(page,entry){
 await page.addInitScript(()=>{
  const first={name:'酒泉',code:'A',qty:[2,0,0,0],total:2,target:5,rate:.6,idle:2};
  const second={name:'永吉',code:'B',qty:[0,1,0,0],total:1,target:0,rate:null,idle:0};
  localStorage.setItem('north12b.op-series.v1',JSON.stringify({
   date:'2026-11-03',area:{...first,qty:[2,1,0,0],total:3,rate:.9},stores:[first,second],
   people:[{store:'A',name:'測＊一'},{store:'B',name:'測＊二'}],sales:[
    {store:'A',category:0,product:'合成商品',tariff:'999',person:0,qty:2},
    {store:'B',category:1,product:'合成另一商品',tariff:'1399',person:1,qty:1}
   ]
  }));
 });
 await page.goto(base+'/'+entry.page);
 await page.locator('#store').selectOption('A');
 return page.locator(entry.control);
}
async function readonly(page){
 const f=fixture(),expiresAt=Date.now()+1800000;await page.addInitScript(({expiresAt})=>{localStorage.setItem('north12b_private_dashboard_device_id','SYNTHETIC_DEVICE_123456');sessionStorage.setItem('north12b_password_session_v1',JSON.stringify({v:1,owner:'https://script.google.com/macros/s/AKfycbxVAnQy9VnKF03CwZlwCENHs-GVAwpS4yGXjhFIn-t0jAon5nKcp-pRVFBZjUBogdW6/exec',deviceId:'SYNTHETIC_DEVICE_123456',token:'B1_a_'+'a'.repeat(64),logoutEpoch:'',expiresAt}));},{expiresAt});
 await route(page,()=>({...f,status:'ok',trustSource:'password-bound',phoneEligible:false,expiresAt}));await page.goto(base+'/readonly-dashboard.html');await expect(page.locator('#store-export')).toBeEnabled();
}
async function department(page){
 const f=D.input(),token=Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.synthetic';
 await route(page,p=>({status:'ok',...(p.action==='ptauth'?{token,expiresAt:Math.floor(Date.now()/1000)+3600}:p.action==='department_ops_read'?f.gold:p.action==='department_scores_read'?f.scores:{})}));await page.goto(base+'/department-ops.html');await page.locator('#passcode').fill('SYNTHETIC');await page.locator('#authForm button').click();await expect(page.locator('#goldDashboard')).toBeVisible();await page.locator('.department-export > summary').click();
}
async function patrol(page){
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Zp0AAAAASUVORK5CYII=';
 const snapshot={status:'ok',contract:'patrol-inspection-export-v1',month:'2026-11',stores:['萬大'],rows:[{checkId:'synthetic-check',date:'2026-11-04',store:'萬大',inspector:'合成督導',item:104,result:'abnormal',note:'合成缺失',media:[{id:'SYNTHETIC_PHOTO',name:'合成照片',mimeType:'image/png'}]}],revision:'synthetic-r1',readAt:'2026-11-05T00:00:00Z',demo:true};
 await route(page,p=>p.action==='pthealth'?{status:'ok',configured:true,contract:'patrol-auth-v3',sessionContract:'patrol-session-v2'}:p.action==='ptauth'?{status:'ok',token:'synthetic-token',expiresIn:1800,sessionContract:'patrol-session-v2'}:p.action==='half_export_snapshot'?snapshot:p.action==='half_export_photo'?{status:'ok',contract:snapshot.contract,mimeType:'image/png',dataUrl:png}:{status:'ok',rows:[],stores:[],schedule:null});
 await page.goto(base+'/patrol.html');await page.locator('#patrolPasscode').fill('SYNTHETIC');await page.getByRole('button',{name:'驗證並進入'}).click();await expect(page.locator('#patrolAuthGate')).toBeHidden();await page.locator('[data-view=half]').click();await page.locator('#halfExportMonth').fill('2026-11');
}
async function tradein(page){
 const r=createRuntime(),s=parsed();r.configure(s);const a={employeeId:OPERATOR,adminSecret:r.secret},p=r.a.tradeinPerformancePreview({source:s,...a}),v=r.a.tradeinPerformancePublish({source:s,...p,...a});r.a.tradeinPerformancePublicPublish({...a,month:s.month,sourceHash:s.source_sha256,expectedActiveHash:v.snapshotHash});await page.clock.install({time:new Date('2026-10-09T14:00:00Z')});await route(page,p=>r.dispatch(p));await page.goto(base+'/tradein-progress.html');await expect(page.locator('#downloadReminderHtml')).toBeEnabled();await page.locator('#reminderPriceSource > summary').click();
 const raw={sources:[{file:'SYNTHETIC.xlsx',sheet:'價格設定',date:'2026-11-01',validThrough:'2026-11-14',sha256:'a'.repeat(64)}],devices:[1000,900,800].map((price,i)=>({id:'s'+i,brand:'合成品牌',category:'手機',model:i?'合成機款'+i:'合成高價機',capacity:'128G',sourceFile:'SYNTHETIC.xlsx',variants:[{rawModel:'合成規格',items:[{vendor:'dianzi',grade:'A',price,row:i+2,part:'SYNTH-PART-'+i}]}]}))};
 await page.locator('#reminderPriceDate').fill('2026-11-05');await page.locator('#reminderPriceDate').dispatchEvent('change');await page.locator('#reminderPriceFile').setInputFiles({name:'SYNTHETIC-price.html',mimeType:'text/html',buffer:Buffer.from('<script type="application/json" id="DATA">'+JSON.stringify({recycle:raw})+'</script>')});await expect(page.locator('#reminderPriceStatus')).toContainText('已載入');await expect(page.locator('#reminderText')).toHaveValue(/合成高價機 128G｜1,000 元/);
}
for(const entry of inventory.entries)test(entry.id+' downloads its real HTML and opens in a fresh offline browser',async({page,browser},info)=>{
 let control=page.locator(entry.control);
 let website;
 if(['kpi','awards','personal'].includes(entry.kind))await battle(page,entry);
 else if(entry.kind==='focus-tasks')control=await focusTasks(page,entry);
 else if(entry.kind==='op-series')control=await opSeries(page,entry);
 else if(entry.id==='store-readonly'){await readonly(page);}
 else if(entry.id==='officer-renewal'){await page.goto(base+'/north12-officer.html');await page.locator('#files').setInputFiles(book());await expect(page.locator('#export')).toBeEnabled();}
 else if(entry.kind==='department')await department(page);
 else if(entry.kind==='patrol')await patrol(page);
 else if(entry.kind.startsWith('query-')){const F=require('./threec-search-fixture.cjs');await route(page,p=>F[p.kind]());await page.goto(base+'/'+entry.page);await expect(page.locator(entry.control)).toBeEnabled();}
 else await tradein(page);
 if(entry.id==='battle-kpi'){
  await page.locator('#kpiBattleStoreSelect').selectOption({index:1});
  await page.locator('#kpiBattleMetricGroup').selectOption('addon');
  website={matrix:await page.locator('.compact-matrix tr').allTextContents()};
 }
 if(entry.id==='battle-awards'){
  await page.locator('#awardsStoreSelect').selectOption({index:1});
  await page.locator('#awardsRankingBasis').selectOption('projected');
  website={awardBasis:'projected'};
 }
 if(entry.kind==='focus-tasks'){
  const frame=page.frameLocator('#panel-focus-tasks iframe');
  await frame.locator('#family').locator('..').locator('..').locator('summary').click();
  await frame.locator('#family').selectOption({index:1});
  website={headers:await frame.locator('#personHead th').allTextContents(),family:await frame.locator('#family option:checked').textContent()};
 }
 if(entry.kind==='op-series'){
  await page.getByRole('button',{name:'商品',exact:true}).click();
  website={headers:await page.locator('#storeHead th').allTextContents()};
 }
 if(entry.kind==='officer'){
  await page.locator('#store').selectOption({index:1});
  await page.locator('#channel').selectOption('aq');
  await page.locator('#source summary').click();
  website={region:(await page.locator('#store option:checked').textContent()).split('／')[0],store:await page.locator('#store').inputValue(),overview:await page.locator('#overview').textContent()};
 }
 const pending=page.waitForEvent('download');await control.click();const download=await pending;expect(download.suggestedFilename()).toMatch(/\.html$/);const bytes=await fs.readFile(await download.path());await download.saveAs(info.outputPath(entry.id+'.html'));const checks=await openDownloadedOffline(browser,bytes,entry.kind,info,website);if(entry.kind==='tradein'){await page.locator('#reminderPriceDate').fill('2026-11-15');await page.locator('#reminderPriceDate').dispatchEvent('change');await expect(page.locator('#reminderText')).not.toHaveValue(/1,000 元/);await expect(page.locator('#reminderText')).toHaveValue(/無有效且完整/);const wait=page.waitForEvent('download');await page.locator(entry.control).click();const expired=await wait;expect(await fs.readFile(await expired.path(),'utf8')).not.toContain('1,000 元');}results.push({...entry,...checks,bytes:bytes.length,downloadedFilename:download.suggestedFilename(),status:'passed'});
});
