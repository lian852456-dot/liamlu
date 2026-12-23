'use strict';
// Called by the existing homepage workflow. All data and credentials are synthetic.
const path=require('node:path');
const {STORES}=require('../../readonly-dashboard-core.js');
const OWNER='https://script.google.com/macros/s/AKfycbxVAnQy9VnKF03CwZlwCENHs-GVAwpS4yGXjhFIn-t0jAon5nKcp-pRVFBZjUBogdW6/exec';
const PAGE=process.env.TEST_BASE_URL?new URL('renewal-feedback.html',process.env.TEST_BASE_URL).href:'file://'+path.resolve(__dirname,'../../renewal-feedback.html');
module.exports=({test,expect})=>{
  async function open(page,{home='',supervisor=false,deny=false,feedbackLease=false}={}){
    const stores=STORES.map(s=>({code:s.id,name:s.short})),batches=new Map(),calls=[];let extendedUntil;
    await page.addInitScript(({owner})=>{
      const deviceId='synthetic-device-0123456789';
      localStorage.setItem('north12b_private_dashboard_device_id',deviceId);
      if(!sessionStorage.getItem('north12b_password_session_v1'))sessionStorage.setItem('north12b_password_session_v1',JSON.stringify({v:1,owner,deviceId,token:'B1_a_'+'f'.repeat(64),logoutEpoch:'',expiresAt:Date.now()+600000}));
    },{owner:OWNER});
    await page.route('**/*',async route=>{
      const req=route.request(),url=req.url();
      if(url===OWNER){
        const data=req.postDataJSON();calls.push(data);
        if(deny)return route.fulfill({json:{status:'error',code:'B_AUTH_DENIED'},headers:{'Access-Control-Allow-Origin':'*'}});
        const store=supervisor&&['','*'].includes(data.store)?'':data.store||home;
        if(!supervisor&&store!==home)return route.fulfill({json:{status:'error',code:'B_AUTH_DENIED'},headers:{'Access-Control-Allow-Origin':'*'}});
        if(data.action==='employee_renewal_feedback_save'){
          expect(store).not.toBe('');
          batches.set(store+'|'+data.day,{store,date:data.day,version:data.version+1,rows:data.rows});
        }
        const value={status:'ok',schema:'renewal-feedback/v1',day:data.day,store,home,supervisor,stores:supervisor?stores:stores.filter(s=>s.code===home),
          batches:[...batches.values()].filter(b=>(!store||b.store===store)&&b.date.slice(0,7)===data.day.slice(0,7))};
        if(feedbackLease){
          if(!extendedUntil)extendedUntil=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('north12b_password_session_v1')).expiresAt-1800000+43200000);
          value.feedbackExpiresAt=extendedUntil;
        }
        return route.fulfill({json:value,headers:{'Access-Control-Allow-Origin':'*'}});
      }
      return new URL(url).origin===new URL(PAGE).origin||url.startsWith('file:')?route.continue():route.abort();
    });
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(PAGE);
    await expect(page.locator('#feedbackStatus')).toContainText(deny?'AUTH':supervisor?'已讀取全區':'尚無回填');
    return {calls,batches,errors};
  }
  for(const store of STORES){
    test('締結率回填同仁入口：'+store.short+'僅可回填已核對門市',async({page})=>{
      const {errors}=await open(page,{home:store.id});
      await expect(page.locator('#feedbackStore option')).toHaveCount(1);
      await expect(page.locator('#feedbackStore')).toHaveValue(store.id);
      await expect(page.locator('#feedbackAdd')).toBeEnabled();
      expect(errors).toEqual([]);
    });
  }
  test('締結率回填：手機新增、雲端讀回、分析 XLSX、登出清除',async({page},info)=>{
    await page.setViewportSize({width:390,height:844});
    const {calls,errors}=await open(page,{home:'DNB10440'});
    await page.locator('#feedbackAdd').click();
    const row=page.locator('.feedback-row');
    for(const [label,value] of [['時間','12:30'],['用戶姓氏','陳S'],['末3碼','008'],['符合資格類型','特惟用戶'],['推薦內容','測試活動'],['未成交主因','月租或總費用'],['服務同仁','測試員']]){
      await row.getByLabel(label,{exact:true}).fill(value);
    }
    await row.getByLabel('舊機回收',{exact:true}).selectOption('Y');
    await page.locator('#feedbackSave').click();
    await expect(page.locator('#feedbackStatus')).toContainText('雲端已儲存 1');
    await page.locator('#feedbackLoad').click();
    await expect(page.locator('#feedbackStatus')).toContainText('已讀取 1');
    await expect(row.getByLabel('末3碼',{exact:true})).toHaveValue('008');
    const download=page.waitForEvent('download');
    await page.locator('#feedbackAnalysis').click();
    expect((await download).suggestedFilename()).toMatch(/未締結回填分析_六張犁_.*\.xlsx$/);
    expect(calls.filter(c=>c.action==='employee_renewal_feedback_save')).toHaveLength(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    const screenshot=await page.screenshot({fullPage:true});
    await info.attach('renewal-feedback-mobile-SYNTHETIC',{body:screenshot,contentType:'image/png'});
    await page.evaluate(()=>window.dispatchEvent(new Event('portal-before-logout')));
    await expect(page.locator('#renewalFeedback')).toBeHidden();
    await expect(page.locator('.feedback-row')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test('締結率回填督導：全區唯讀與九店切換',async({page},info)=>{
    const {errors}=await open(page,{supervisor:true});
    await expect(page.locator('#feedbackStore option')).toHaveCount(10);
    await expect(page.locator('#feedbackStore')).toHaveValue('*');
    await expect(page.locator('#feedbackEditor')).toBeHidden();
    for(const store of STORES){
      await page.locator('#feedbackStore').selectOption(store.id);
      await expect(page.locator('#feedbackAdd')).toBeEnabled();
    }
    await page.locator('#feedbackStore').selectOption('*');
    await expect(page.locator('#feedbackEditor')).toBeHidden();
    await info.attach('renewal-feedback-supervisor-SYNTHETIC',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
    expect(errors).toEqual([]);
  });
  test('締結率回填獨立授權：超過30分鐘、重整仍可回填',async({page})=>{
    await page.clock.install();
    const {calls,errors}=await open(page,{home:'DNB10440',feedbackLease:true});
    await expect(page.locator('#entryStatus')).toContainText('回填免重複登入至');
    const original=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('north12b_password_session_v1')));
    expect(original.feedbackExpiresAt-original.expiresAt).toBe(41400000);
    await page.clock.fastForward(31*60*1000);
    await expect(page.locator('#feedbackAdd')).toBeEnabled();
    await page.reload();
    await expect(page.locator('#feedbackAdd')).toBeEnabled();
    await expect(page.locator('#feedbackStore')).toHaveValue('DNB10440');
    await page.locator('#feedbackAdd').click();
    const row=page.locator('.feedback-row');
    for(const [label,value] of [['時間','12:30'],['用戶姓氏','陳S'],['末3碼','008'],['符合資格類型','特惟用戶'],['推薦內容','測試活動'],['未成交主因','月租或總費用'],['服務同仁','測試員']])await row.getByLabel(label,{exact:true}).fill(value);
    await row.getByLabel('舊機回收',{exact:true}).selectOption('Y');
    await page.locator('#feedbackSave').click();
    await expect(page.locator('#feedbackStatus')).toContainText('雲端已儲存 1');
    expect(calls.every(c=>['employee_renewal_feedback_read','employee_renewal_feedback_save'].includes(c.action))).toBe(true);
    expect(calls.every(c=>c.token===original.token)).toBe(true);
    const remaining=await page.evaluate(end=>end-Date.now(),original.feedbackExpiresAt);
    await page.clock.fastForward(remaining-14*60*1000);
    await expect(page.locator('#entryStatus')).toContainText('即將到期');
    await page.clock.fastForward(15*60*1000);
    await expect(page.locator('#renewalFeedback')).toBeHidden();
    expect(errors).toEqual([]);
  });
  test('締結率回填：首次雲端拒絕即禁止未核對的門市回填',async({page})=>{
    await open(page,{home:'DNB10062',deny:true});
    await expect(page.locator('#feedbackEditor')).toBeHidden();
    await expect(page.locator('#feedbackAdd')).toBeDisabled();
    await expect(page.locator('#feedbackAnalysis')).toBeDisabled();
  });
};
