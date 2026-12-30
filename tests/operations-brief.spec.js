const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const fixtures = require('./operations-fixtures.cjs');
const JSZip = require('../assets/vendor/store-presentation/jszip-3.10.1.min.js');
const XLSX = require('../assets/vendor/xlsx.full.min.js');

const templatePath = process.env.OP_TEMPLATE;
const supervisorToken = 'U1lOVEhFVElD.c2lnbmF0dXJl';
const authStorageKey = 'bei12b_patrol_session_token_v2';
const mime = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.wasm': 'application/wasm', '.gz': 'application/octet-stream',
  '.traineddata': 'application/octet-stream'
};
let server, base, largeWorkbook, encryptedGood;

test.beforeAll(async () => {
  const root = path.resolve(__dirname, '..');
  server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = path.resolve(root, '.' + pathname);
      if (path.relative(root, file).startsWith('..')) throw Error('Outside test site');
      const content = await fs.readFile(file);
      res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
      res.end(content);
    } catch {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/`;

  const workbook = XLSX.utils.book_new();
  const rows = [
    ['店點', '期別', '實績點數'],
    ['SYNTHETIC-PRIVATE-ROW', '2026-11', null],
    ['保留零值', '2026-11', 0]
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'SYNTHETIC待核');
  const zip = await JSZip.loadAsync(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  zip.file('xl/media/SYNTHETIC-padding.bin', Buffer.alloc(35 * 1024 * 1024));
  largeWorkbook = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });

  const goodSpeed = XLSX.utils.book_new();
  for (const [name, records] of Object.entries(fixtures.goodSpeedTables())) {
    XLSX.utils.book_append_sheet(goodSpeed, XLSX.utils.aoa_to_sheet(records), name);
  }
  const officeCrypto = require('../assets/vendor/officecrypto.bundle.min.js');
  global.window = globalThis;
  try {
    const bytes = XLSX.write(goodSpeed, { type: 'buffer', bookType: 'xlsx' });
    encryptedGood = Buffer.from(await officeCrypto.encrypt(bytes, {
      password: 'SYNTHETIC-FILE-ONLY', type: 'standard'
    }));
  } finally {
    delete global.window;
  }
});

test.afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
});

async function start(page, { allowed = true, destination = 'operations-brief.html', lifetime = 3600 } = {}) {
  const calls = [], unexpected = [], pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (url.startsWith(base)) return route.continue();
    unexpected.push({ url, method: route.request().method() });
    return route.abort();
  });
  await page.route('https://script.google.com/**', async route => {
    const request = route.request();
    const payload = request.method() === 'POST' ? request.postDataJSON() : null;
    calls.push(payload);
    if (payload?.action === 'ptlogout') return route.fulfill({ json: { status: 'ok' } });
    const result = allowed
      ? { status: 'ok', token: supervisorToken, expiresAt: Math.floor(Date.now() / 1000) + lifetime, sessionContract: 'patrol-session-v2' }
      : { status: 'denied', reason: 'AUTH_CREDENTIAL_INVALID' };
    return route.fulfill({ json: result });
  });
  await page.goto(base + destination);
  return { calls, unexpected, pageErrors };
}

async function login(page) {
  await page.locator('#passcode').fill('SYNTHETIC-SUPERVISOR');
  await page.locator('#verify').click();
  await expect(page.locator('#workspace')).toBeVisible();
  await expect(page.locator('#passcode')).toHaveValue('');
}

async function selectBytes(input, name, contents, mimeType = 'application/octet-stream') {
  await input.setInputFiles({ name, mimeType, buffer: Buffer.from(contents) });
}

async function readFiles(page) {
  await page.locator('#readFiles').click();
  await expect(page.locator('#status')).toContainText('已完成本機讀取', { timeout: 110000 });
  await expect(page.locator('#readFiles')).toBeEnabled({ timeout: 110000 });
}

async function captureDownload(page, id, info) {
  const downloading = page.waitForEvent('download');
  await page.locator('#' + id).click();
  await expect(page.locator('#exportStatus')).toContainText('已交給瀏覽器下載');
  const download = await downloading;
  const file = info.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  return { download, file };
}

test('direct anonymous route requires supervisor proof and denied credentials keep the workspace closed', async ({ page }) => {
  const { calls } = await start(page, { allowed: false });
  await expect(page.locator('#workspace')).toBeHidden();
  await page.locator('#passcode').fill('SYNTHETIC-DENIED');
  await page.locator('#verify').click();
  await expect(page.locator('#authStatus')).toContainText(/驗證未通過|重新登入|重新驗證/);
  await expect(page.locator('#workspace')).toBeHidden();
  expect(calls).toEqual([{ action: 'ptauth', key: 'SYNTHETIC-DENIED' }]);
  await expect(page.locator('#inventory')).toBeEmpty();
});

test('home entry, supervisor sign in, return and real logout use the existing session flow', async ({ page }) => {
  const { calls } = await start(page, { destination: 'home.html' });
  const entry = page.getByRole('link', { name: /作戰專區/ });
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page).toHaveURL(/operations-brief\.html/);
  await login(page);

  await page.getByRole('link', { name: /智慧營運中心/ }).click();
  await expect(page).toHaveURL(/home\.html/);
  await page.getByRole('link', { name: /作戰專區/ }).click();
  await expect(page.locator('#workspace')).toBeVisible();
  await expect(page.locator('#sourceFiles')).toHaveValue('');
  expect(calls.some(payload => payload?.action === 'ptauth' && payload.token === supervisorToken)).toBe(true);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#workspace [data-portal-logout]').click();
  await expect(page.locator('#authPanel')).toBeVisible();
  await expect(page.locator('#workspace')).toBeHidden();
  await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), authStorageKey)).toBe(null);
  expect(calls.some(payload => payload?.action === 'ptlogout')).toBe(true);
});

test('marketing offer importer is a prominent authenticated workspace shortcut and opens the original local-only page', async ({ page }) => {
  const { unexpected, pageErrors } = await start(page);
  const link = page.getByRole('link', { name: '開啟行銷簡報本機匯入' });
  await expect(link).toBeHidden();
  await login(page);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', 'marketing-offer-upload.html');
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const shortcut = await link.boundingBox();
    const files = await page.locator('#filesTitle').boundingBox();
    expect(shortcut.y + shortcut.height).toBeLessThanOrEqual(files.y);
  }
  await link.click();
  await expect(page).toHaveURL(/marketing-offer-upload\.html$/);
  await expect(page.getByRole('heading', { name: '行銷簡報本機匯入', exact: true })).toBeVisible();
  await expect(page.locator('#file')).toHaveAttribute('accept', '.pptx');
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', /connect-src 'none'/);
  expect(unexpected).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('staff or device state does not unlock and a denied supervisor token is cleared', async ({ page }) => {
  await page.addInitScript(({ key, token }) => {
    localStorage.setItem('north12b_staff_session', 'SYNTHETIC-STAFF');
    localStorage.setItem('password_channel_device', 'SYNTHETIC-DEVICE');
    sessionStorage.setItem(key, token);
  }, { key: authStorageKey, token: supervisorToken });
  const { calls } = await start(page, { allowed: false });
  await expect(page.locator('#workspace')).toBeHidden();
  await expect.poll(() => calls).toEqual([{ action: 'ptauth', token: supervisorToken }]);
  await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), authStorageKey)).toBe(null);
});

test('session expiration clears file selections and relocks import', async ({ page }) => {
  await start(page, { lifetime: 6 });
  await login(page);
  await selectBytes(page.locator('#sourceFiles'), 'SYNTHETIC.csv', '店點,期別\n合成,2026-11');
  await expect(page.locator('#sourceFiles')).not.toHaveValue('');
  await expect(page.locator('#authPanel')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#authStatus')).toContainText(/到期|失效/);
  await expect(page.locator('#sourceFiles')).toHaveValue('');
  await expect(page.locator('#inventory')).toBeEmpty();
});

test('35 MiB workbook previews sheet and fields without leaking company rows or sending requests', async ({ page }, info) => {
  test.setTimeout(120000);
  const { calls, unexpected, pageErrors } = await start(page);
  await login(page);
  await expect(page.locator('[data-company-source]')).toHaveCount(9);
  await expect(page.locator('#mapping')).toContainText(/尚未選|未選/);
  await selectBytes(page.locator('#sourceFiles'), 'SYNTHETIC-35MiB.xlsx', largeWorkbook);
  await expect(page.locator('#download')).toBeDisabled();
  await readFiles(page);
  const inventory = page.locator('#inventory');
  await expect(inventory).toContainText('SYNTHETIC-35MiB.xlsx');
  await expect(inventory).toContainText('SYNTHETIC待核');
  await expect(inventory).not.toContainText('SYNTHETIC-PRIVATE-ROW');
  await expect(page.locator('#download')).toBeDisabled();
  expect(calls.every(payload => payload?.action === 'ptauth')).toBe(true);
  expect(JSON.stringify(calls)).not.toContain('SYNTHETIC-35MiB');
  expect(unexpected).toEqual([]);
  expect(pageErrors).toEqual([]);

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('#readFiles')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`SYNTHETIC-ui-${width}.png`), fullPage: true });
  }

  await page.locator('#clear').click();
  await expect(page.locator('#sourceFiles')).toHaveValue('');
  await expect(inventory).not.toContainText('SYNTHETIC待核');
  await expect(page.locator('#mapping')).toContainText(/尚未選|未選/);
});

test('empty input, oversized file, wrong template and older PowerPoint explain how to recover', async ({ page }, info) => {
  await start(page);
  await login(page);
  await expect(page.locator('#status')).toContainText(/選|檔/);
  const large = info.outputPath('SYNTHETIC-too-large.xlsx');
  await fs.writeFile(large, Buffer.alloc(51 * 1024 * 1024));
  await page.locator('#sourceFiles').setInputFiles(large);
  await readFiles(page);
  await expect(page.locator('#inventory')).toContainText('單檔上限50 MiB');
  await expect(page.locator('#download')).toBeDisabled();

  await page.locator('#sourceFiles').setInputFiles([]);
  await selectBytes(page.locator('#templateFile'), 'wrong.pptx', 'not a package');
  const oleHeader = [208, 207, 17, 224, 161, 177, 26, 225];
  await selectBytes(page.locator('#marketingSource'), 'SYNTHETIC-legacy.ppt', oleHeader);
  await readFiles(page);
  await expect(page.locator('main')).toContainText(/原始.*15頁|範本.*不符|無法讀取.*範本/);
  await expect(page.locator('#inventory')).toContainText(/舊版.*PPT|舊式.*PPT/);
  await expect(page.locator('#inventory')).toContainText('另存');
  await expect(page.locator('#download')).toBeDisabled();
});

test('large marketing deck retains page provenance and flags an unrecognizable picture separately', async ({ page }, info) => {
  test.setTimeout(120000);
  const { unexpected, pageErrors } = await start(page);
  await login(page);
  await page.locator('#meeting').fill('2026-11');
  const largeDeck = await fixtures.marketingZip(JSZip, 64 * 1024 * 1024);
  const deckPath = info.outputPath('SYNTHETIC-64MiB-marketing.pptx');
  await fs.writeFile(deckPath, await largeDeck.generateAsync({type: 'nodebuffer', compression: 'STORE'}));
  await page.locator('#marketingSource').setInputFiles(deckPath);
  await readFiles(page);
  const inventory = page.locator('#inventory');
  await expect(inventory).toContainText('SYNTHETIC-64MiB-marketing.pptx');
  await expect(inventory).toContainText(/64[.0-9]* MiB/);
  await expect(inventory).toContainText(/第\s*1\s*頁/);
  await expect(inventory).toContainText(/第\s*2\s*頁/);
  await expect(inventory).toContainText('2026年8月');
  await expect(inventory).toContainText(/未辨識|無法辨識|無法讀取|需補件|需補資料|未取得|不完整/);
  await expect(inventory).not.toContainText('STALE-HIDDEN');
  expect(unexpected).toEqual([]);
  expect(pageErrors).toEqual([]);
  await expect(page.locator('#download')).toBeDisabled();

  const card = inventory.locator('.source-card');
  await card.getByLabel('來源期間／政策生效版本').fill('2026-11-01 至 2026-11-30');
  await card.getByLabel('涵蓋範圍').selectOption('全公司／全通路');
  const partialPage = card.locator('.page-review').nth(1);
  await partialPage.locator('summary').first().click();
  const adopt = partialPage.getByRole('button', { name: '核對並採用本頁' });
  await adopt.click();
  await expect(partialPage.locator('p.status')).toContainText(/補註.*整理/);
  await partialPage.getByLabel('人工補註／校正文案').fill('主推方案：合成補註促案；活動價：999 元');
  await partialPage.getByRole('button', { name: '整理本頁補註' }).click();
  await expect(partialPage).toContainText('合成補註促案');
  await adopt.click();
  await expect(partialPage).toContainText('本頁重點已採用');
  await expect(page.locator('#mapping').getByRole('row', { name: /行銷簡報/ })).toContainText('待補');
});

test('standalone page is recognized locally, and changing the file removes its old findings', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { unexpected, pageErrors } = await start(page);
  await login(page);
  const image = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1350, height: 300 });
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    context.font = '48px Arial';
    context.fillText('Eligibility: new customers', 32, 95);
    context.fillText('Price $999 until 2026-11-30', 32, 175);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await selectBytes(page.locator('#marketingSource'), 'SYNTHETIC-page-3.png', Buffer.from(image, 'base64'), 'image/png');
  await readFiles(page);
  const inventory = page.locator('#inventory');
  await expect(inventory).toContainText('SYNTHETIC-page-3.png');
  await expect(inventory).toContainText(/OCR|文字辨識/);
  await expect(inventory).toContainText(/new customers/i);
  expect(unexpected).toEqual([]);
  expect(pageErrors).toEqual([]);

  await selectBytes(page.locator('#marketingSource'), 'SYNTHETIC-replacement.ppt', [208, 207, 17, 224, 161, 177, 26, 225]);
  await expect(inventory).not.toContainText(/new customers/i);
  await expect(page.locator('#download')).toBeDisabled();
  await readFiles(page);
  await expect(inventory).toContainText('SYNTHETIC-replacement.ppt');
  await expect(inventory).not.toContainText('SYNTHETIC-page-3.png');
});

test('encrypted workbook wrong password is actionable, correct password returns only aggregates', async ({ page }) => {
  test.setTimeout(120000);
  const { calls, unexpected } = await start(page);
  await login(page);
  await selectBytes(page.locator('#categorySource4'), 'SYNTHETIC-encrypted-good.xlsx', encryptedGood);
  await readFiles(page);
  const inventory = page.locator('#inventory');
  await expect(inventory).toContainText(/加密|開啟密碼/);
  await expect(inventory).not.toContainText('0店');
  await page.locator('.source-menu > summary').click();
  await page.locator('#goodSpeedPassword').fill('SYNTHETIC-WRONG');
  await readFiles(page);
  await expect(page.locator('main')).toContainText(/解密失敗|核對開啟密碼/);
  await expect(page.locator('#goodSpeedPassword')).toHaveValue('');

  await page.locator('#goodSpeedPassword').fill('SYNTHETIC-FILE-ONLY');
  await readFiles(page);
  await expect(inventory).toContainText(/好速|BB/);
  await expect(inventory).toContainText(/90\.0+%/);
  await expect(inventory).not.toContainText(/PRIVATE-|SYNTHETIC-order|SYNTHETIC-FILE-ONLY/);
  await expect(page.locator('#goodSpeedPassword')).toHaveValue('');
  expect(JSON.stringify(calls)).not.toContain('SYNTHETIC-FILE-ONLY');
  expect(await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])))
    .not.toContain('SYNTHETIC-FILE-ONLY');
  expect(unexpected).toEqual([]);
});

test('chapter preview preserves zero and missing values separately and refuses an incorrect source cutoff', async ({ page }, info) => {
  await start(page);
  await login(page);
  await page.locator('#meeting').fill('2026-11');
  const workbook = XLSX.utils.book_new();
  const rows = [
    ['督導區', '資料起日', '資料截止日', '期別', '手機保險件數', '手機銷售數', '穿戴保險件數', '穿戴銷售數'],
    ['北一二B', '2026-11-01', '2026-11-23', '本期', 0, 4, null, 0],
    ['北一二B', '2026-10-01', '2026-10-23', '比較期', 2, 4, 0, 0]
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), '合成保險報表');
  const bytes = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  await selectBytes(page.locator('#categorySource2'), 'SYNTHETIC-insurance.xlsx', bytes);
  const mapping = page.locator('#mapping').getByRole('row', { name: /保險/ });
  await expect(mapping).toContainText('已選檔，等待讀取');
  await readFiles(page);
  await expect(mapping).toContainText(/待補|待核對/);
  await page.locator('#inventory .source-panel > summary').click();
  const source = page.locator('#inventory .source-card');
  const table = source.getByRole('table');
  const current = table.getByRole('row', { name: /本期/ });
  await expect(current.getByRole('cell', { name: '0／4', exact: true })).toBeVisible();
  await expect(current.getByRole('cell', { name: '缺資料／0', exact: true })).toBeVisible();
  const period = source.getByLabel('來源期間／政策生效版本');
  await period.fill('2026-11-01 至 2026-11-22');
  await source.getByLabel('可納入報告的核對重點').fill('合成手機搭售為 0／4，穿戴件數保留缺值。');
  await source.getByRole('button', { name: '加入本期重點' }).click();
  await expect(source).toContainText(/原表截止日.*2026-11-23/);

  const { file } = await captureDownload(page, 'audit', info);
  const audit = JSON.parse(await fs.readFile(file, 'utf8'));
  expect(audit.sections['新復原者／保險'].facts).toHaveLength(0);
  expect(audit.status).toBe('DRAFT_UNMAPPED');
});

test('original template creates an editable 16-slide pending draft without historical company body', async ({ page }, info) => {
  test.skip(!templatePath, 'Optional private original template. Never committed.');
  test.setTimeout(120000);
  const { calls, unexpected } = await start(page);
  await login(page);
  await page.locator('#meeting').fill('2026-11');
  await page.locator('#templateFile').setInputFiles(templatePath);
  await selectBytes(page.locator('#sourceFiles'), 'SYNTHETIC.csv', '店點,期別\nSYNTHETIC,2026-11');
  await readFiles(page);
  await page.locator('#highlights').fill('合成測試行動摘要');
  await page.locator('#acknowledge').check();
  const { file, download } = await captureDownload(page, 'download', info);
  expect(download.suggestedFilename()).toMatch(/2026-11.*待核草稿\.pptx$/);
  const output = await JSZip.loadAsync(await fs.readFile(file));
  const original = await JSZip.loadAsync(await fs.readFile(templatePath));
  const slideNames = Object.keys(output.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name));
  expect(slideNames).toHaveLength(16);
  for (const name of slideNames) {
    expect(await output.file(name).async('string')).toContain('待核草稿');
  }
  const summary = await output.file('ppt/slides/slide15.xml').async('string');
  expect(summary).toContain('合成測試行動摘要');
  expect(summary).toMatch(/<a:t[ >]/);
  const outputMedia = Object.keys(output.files).filter(name => /^ppt\/media\//.test(name) && !output.files[name].dir);
  const originalMedia = Object.keys(original.files).filter(name => /^ppt\/media\//.test(name) && !original.files[name].dir);
  expect(outputMedia.length).toBeLessThan(originalMedia.length);
  expect(output.file('EncryptionInfo')).toBe(null);
  expect(calls.filter(payload => payload?.key)).toEqual([{ action: 'ptauth', key: 'SYNTHETIC-SUPERVISOR' }]);
  expect(calls.filter(payload => payload?.token).length).toBeGreaterThanOrEqual(2);
  expect(unexpected).toEqual([]);
});

test('reviewed marketing facts and source page match the export, then period change resets approval', async ({ page }, info) => {
  await start(page);
  await login(page);
  await page.locator('#meeting').fill('2026-11');

  const zip = await fixtures.marketingZip(JSZip);
  zip.file('ppt/presentation.xml', '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="256" r:id="first"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>');
  zip.file('ppt/slides/slide2.xml', '<p:sld xmlns:p="p" xmlns:a="a"><p:cSld><p:spTree><p:sp><a:t>主推方案：合成測試優惠</a:t></p:sp><p:sp><a:t>活動期間：2026-11-01 至 2026-11-30</a:t></p:sp><p:sp><a:t>門市執行：核對資格</a:t></p:sp></p:spTree></p:cSld></p:sld>');
  await selectBytes(page.locator('#marketingSource'), 'SYNTHETIC-marketing-review.pptx', await zip.generateAsync({ type: 'nodebuffer' }));
  const mapping = page.locator('#mapping').getByRole('row', { name: /行銷簡報/ });
  await expect(mapping).toContainText('已選檔，等待讀取');
  await readFiles(page);
  await expect(mapping).toContainText('已讀取，等待核對');
  const sourceCard = page.locator('#inventory .source-card');
  const period = sourceCard.getByLabel('來源期間／政策生效版本');
  await period.fill('2026-11-01 至 2026-11-30');
  await sourceCard.getByLabel('涵蓋範圍').selectOption('全公司／全通路');
  const reviewedPage = sourceCard.locator('.page-review');
  await expect(reviewedPage).toContainText('來源明確記載');
  await expect(reviewedPage).toContainText('分析建議');
  await reviewedPage.getByRole('button', { name: '核對並採用本頁' }).click();
  await page.locator('#marketingComplete').check();
  await expect(mapping).toContainText('已完成來源核對');

  const exported = await captureDownload(page, 'audit', info);
  const audit = JSON.parse(await fs.readFile(exported.file, 'utf8'));
  const adopted = audit.sections['行銷簡報'];
  const evidenceFile = audit.sourceFiles.find(file => file.name === 'SYNTHETIC-marketing-review.pptx');
  expect(adopted.status).toBe('verified');
  expect(adopted.facts.some(item => item.text.includes('合成測試優惠') &&
    /第\s*1\s*頁/.test(item.locator) && item.sourceSha256 === evidenceFile.sha256)).toBe(true);
  expect(adopted.recommendations.length).toBeGreaterThan(0);
  expect(audit.status).toBe('DRAFT_UNMAPPED');

  await period.fill('2026-12-01 至 2026-12-31');
  await expect(mapping).toContainText('等待核對');
  await expect(sourceCard).not.toContainText('已採用');
  await expect(page.locator('#marketingComplete')).not.toBeChecked();
  await reviewedPage.getByRole('button', { name: '核對並採用本頁' }).click();
  await expect(reviewedPage).toContainText(/本次會議相關.*期間/);
  const updated = await captureDownload(page, 'audit', info);
  const after = JSON.parse(await fs.readFile(updated.file, 'utf8'));
  expect(after.sections['行銷簡報'].facts).toHaveLength(0);
});

test('logout during export authorization prevents late download', async ({ page }) => {
  test.skip(!templatePath, 'Optional private original template. Never committed.');
  await start(page);
  await login(page);
  await page.locator('#templateFile').setInputFiles(templatePath);
  await selectBytes(page.locator('#sourceFiles'), 'SYNTHETIC.csv', '店點,期別\nSYNTHETIC,2026-11');
  await readFiles(page);
  await page.locator('#acknowledge').check();

  let release, seen;
  const gate = new Promise(resolve => { release = resolve; });
  const requested = new Promise(resolve => { seen = resolve; });
  await page.unroute('https://script.google.com/**');
  await page.route('https://script.google.com/**', async route => {
    seen();
    await gate;
    return route.fulfill({
      json: { status: 'ok', token: supervisorToken, expiresAt: Math.floor(Date.now() / 1000) + 3600, sessionContract: 'patrol-session-v2' }
    }).catch(() => {});
  });
  const downloads = [];
  page.on('download', download => downloads.push(download));
  await page.locator('#download').click();
  await requested;
  await page.evaluate(() => window.dispatchEvent(new Event('portal-before-logout')));
  release();
  await expect(page.locator('#workspace')).toBeHidden();
  await expect(page.locator('#sourceFiles')).toHaveValue('');
  await page.waitForLoadState('networkidle');
  expect(downloads).toHaveLength(0);
});

test('optional genuine November marketing page files are read through local OCR and remain unreviewed', async ({ page }) => {
  const directory = process.env.OP_MARKETING_IMAGE_DIR;
  test.skip(!directory, 'Optional private November source images. Never committed.');
  test.setTimeout(120000);
  const { calls, unexpected, pageErrors } = await start(page);
  await login(page);
  await page.locator('#meeting').fill('2026-11');
  const names = ['image(20261028-101810).png', 'image(20261028-101812).png', 'image(20261028-101816).png'];
  await page.locator('#marketingSource').setInputFiles(names.map(name => path.join(directory, name)));
  await readFiles(page);
  const preview = await page.locator('#inventory').textContent();
  // Only boolean results are printed, including when a private fixture test fails.
  expect(names.every(name => preview.includes(name))).toBe(true);
  expect(/新\s*復\s*原\s*者|REDMI|moto\s*edge\s*70|Android/i.test(preview)).toBe(true);
  await expect(page.locator('#download')).toBeDisabled();
  expect(calls.every(payload => payload?.action === 'ptauth')).toBe(true);
  expect(unexpected).toEqual([]);
  expect(pageErrors).toEqual([]);
});


test('local marketing offer import succeeds with a full legacy storage quota, preserves old data and does not send source bytes', async ({page})=>{
  const session=await start(page,{destination:'marketing-offer-upload.html'});
  const legacy=await page.evaluate(()=>{
    const P=window.MarketingPublic;
    const old={schema:P.SCHEMA,month:'2026-10',start:'2026-10-01',end:'2026-10-31',offers:[],cards:[{id:'old',section:'mobile',title:'合成舊月',headline:'舊方案',lines:['舊月優惠']}]};
    P.store(localStorage,old);const before=localStorage.getItem(P.KEY);
    // Fill the actual Chromium Web Storage quota without overwriting any existing key.
    let lo=0,hi=8*1024*1024;while(lo<hi){const mid=Math.ceil((lo+hi)/2);try{localStorage.setItem('SYNTHETIC-quota-fill','x'.repeat(mid));lo=mid;}catch(e){if(e.name!=='QuotaExceededError')throw e;hi=mid-1;}}
    localStorage.setItem('SYNTHETIC-quota-fill','x'.repeat(lo));
    let quota=false;try{localStorage.setItem(P.KEY,before+' '.repeat(4096));}catch(e){quota=e.name==='QuotaExceededError';}
    if(!quota)throw Error('Synthetic quota was not exhausted');
    return {before,length:lo};
  });
  const zip=await fixtures.marketingZip(JSZip);
  const cell=text=>'<a:tc><a:txBody><a:p><a:r><a:t>'+text+'</a:t></a:r></a:p></a:txBody></a:tc>';
  const row=values=>'<a:tr>'+values.map(cell).join('')+'</a:tr>';
  zip.file('ppt/slides/slide2.xml','<p:sld xmlns:p="p" xmlns:a="a"><p:cSld><p:spTree><p:sp><a:p><a:r><a:t>5G指定專案購機享折價促案</a:t></a:r></a:p><a:p><a:r><a:t>活動期間 2026/11/01~2026/11/30</a:t></a:r></a:p></p:sp><p:graphicFrame><a:tbl>'+row(['品牌','機型','5G 999折價金額'])+row(['SYNTHETIC','測試機款','$200'])+'</a:tbl></p:graphicFrame></p:spTree></p:cSld></p:sld>');
  await selectBytes(page.locator('#file'),'synthetic-marketing.pptx',await zip.generateAsync({type:'nodebuffer'}));
  await expect(page.locator('#status')).toContainText('已讀取');
  await expect(page.locator('#count')).toContainText('1 筆');
  await expect(page.locator('#reviewList')).toBeVisible();
  await expect(page.locator('#export')).toBeDisabled();
  await page.locator('#all').click();
  await page.locator('#verify').check();
  const downloadPromise=page.waitForEvent('download');
  await page.locator('#export').click();
  const download=await downloadPromise;
  const content=JSON.parse(await fs.readFile(await download.path(),'utf8'));
  expect(content.schema).toBe('marketing-reviewed/v1');
  expect(content.offers[0].amount).toBe(200);
  expect(content.offers[0].type).toBe('purchase');
  expect(JSON.stringify(content)).not.toContain('synthetic-marketing.pptx');
  await page.locator('#apply').click();await expect(page.locator('#result')).toContainText('已更新並讀回 '+content.month);
  await page.reload();await expect(page.locator('#stored')).toContainText(content.month);await expect(page.locator('#stored')).toContainText('2026-10');
  const readback=await page.evaluate(async()=>{const L=window.MarketingLocalStore,P=window.MarketingPublic;const data=await L.refresh();const keys=await new Promise((res,rej)=>{const req=indexedDB.open(L.DB);req.onerror=()=>rej(req.error);req.onsuccess=()=>{const db=req.result,r=db.transaction(L.TABLE).objectStore(L.TABLE).getAllKeys();r.onsuccess=()=>{db.close();res(r.result);};r.onerror=()=>{db.close();rej(r.error);};};});return {data,keys,legacy:localStorage.getItem(P.KEY),fill:localStorage.getItem('SYNTHETIC-quota-fill').length};});
  expect(readback.data.find(c=>c.month===content.month)).toEqual(content);expect(readback.keys).toEqual(expect.arrayContaining(['2026-10',content.month]));expect(readback.legacy).toBe(legacy.before);expect(readback.fill).toBe(legacy.length);
  expect(session.unexpected).toEqual([]);
  expect(session.calls).toEqual([]);
  expect(session.pageErrors).toEqual([]);
});

test('reviewed marketing package updates the local zone and produces a customer DM without network calls', async ({page})=>{
  const {calls,unexpected,pageErrors}=await start(page,{destination:'marketing-zone.html'});
  const date=await page.evaluate(()=>window.MarketingPublic.today()),month=date.slice(0,7);
  const first=month+'-01',last=month+'-'+new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate();
  const pkg={schema:'marketing-reviewed/v1',month,start:first,end:last,offers:[],cards:[{id:'c1',section:'mobile',title:'合成門號方案',headline:'合成月租',lines:['合成優惠內容']}],secret:'SYNTHETIC-NOT-EXPORTED'};
  const second=await page.context().newPage();await second.goto(base+'marketing-zone.html');await expect(second.locator('#period')).toContainText('尚未載入');
  await page.locator('.hub-import details summary').click();
  await selectBytes(page.locator('#import'),'synthetic-reviewed.json',Buffer.from(JSON.stringify(pkg)),'application/json');
  await expect(page.locator('#accept')).toBeDisabled();
  await page.locator('#confirm').check();await page.locator('#accept').click();
  await page.locator('#tabs [data-key="mobile"]').click();
  await expect(page.locator('#cards')).toContainText('合成門號方案');
  const persisted=await page.evaluate(()=>JSON.stringify(window.MarketingLocalStore.readAll()));
  expect(persisted).toContain('合成門號方案');expect(persisted).not.toContain('SYNTHETIC-NOT-EXPORTED');
  await second.locator('#tabs [data-key="mobile"]').click();await expect(second.locator('#cards')).toContainText('合成門號方案');await second.close();
  const download=page.waitForEvent('download',{timeout:12000});await page.locator('#selectedDm').click();
  expect((await download).suggestedFilename()).toMatch(/DM\.png$/);
  await page.reload();await page.locator('#tabs [data-key="mobile"]').click();await expect(page.locator('#cards')).toContainText('合成門號方案');
  expect(calls).toEqual([]);expect(unexpected).toEqual([]);expect(pageErrors).toEqual([]);
});

test('compare plans in one table, keep same-rent variants and export selected columns',async({page})=>{
 const {pageErrors,unexpected}=await start(page,{destination:'marketing-zone.html'});
 await page.evaluate(()=>{
  const P=window.MarketingPublic,start=P.today(),month=start.slice(0,7);
  const card=(id,section,title)=>({id,section,title,headline:'$888／月',lines:['合約：24個月','上網：'+id]});
  P.store(localStorage,{schema:P.SCHEMA,start,end:start,month,offers:[],cards:[
   card('a','mobile','影音多｜5G 888S'),card('b','mobile','mo幣多 888S'),card('c','broadband','一般好速成雙｜4G 888'),card('d','broadband','一般好速成雙｜5G 888'),card('e','broadband','全光速成雙｜5G 888'),card('f','insurance','測試機款')]});
 });
 await page.reload();await page.locator('#tabs [data-key="media"]').click();await expect(page.locator('#cards table')).toHaveCount(1);
 await expect(page.locator('#cards')).not.toContainText('mo幣多');
 await page.locator('[data-key="broadband"]').click();
 await expect(page.locator('#cards thead th')).toHaveCount(3);
 await expect(page.locator('.commonNotes').first()).toContainText('24個月');
 await page.setViewportSize({width:390,height:844});
 expect(await page.locator('#cards').evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
 await page.locator('#cards input').first().check();
 const download=page.waitForEvent('download');await page.locator('#selectedDm').click();
 const bytes=await fs.readFile(await (await download).path());expect(bytes.slice(1,4).toString()).toBe('PNG');
 await page.locator('[data-key="全光速成雙"]').click();await expect(page.locator('#cards thead th')).toHaveCount(2);
 await page.locator('[data-key="insurance"]').click();await expect(page.locator('#cards tbody')).toContainText('測試機款');
 expect(unexpected).toEqual([]);expect(pageErrors).toEqual([]);
});

test('好速同頁對照、影音圖示、跨表匯出與同仁圖分離',async({page})=>{
 const {pageErrors}=await start(page,{destination:'marketing-zone.html'});
 await page.evaluate(()=>{
  const P=window.MarketingPublic,start=P.today();
  const titles=['全光速成雙｜5G A','全光速加掛｜B','加掛影音雙享組｜C','加掛自由選 Mac｜D','Mac 選購價','加掛自由選｜E','【測試】A','加掛300Mbps自由選｜F','【測試】B','網路守護家'];
  P.store(localStorage,{schema:P.SCHEMA,start,end:start,month:start.slice(0,7),offers:[],cards:titles.map((title,i)=>({section:'broadband',id:'demo'+i,title,headline:'測試',lines:[i===8?'300Mbps自由選':'服務']}))});
 });
 await page.reload();await page.click('[data-key=broadband]');
 const buttons=page.locator('#projects button');await expect(buttons).toHaveCount(5);
 for(const [i,n] of [2,3,2,2,1].entries()){
  await buttons.nth(i).click();await expect(page.locator('#cards table')).toHaveCount(n);
  if(i===1){
   await page.locator('.stream img').evaluate(img=>img.decode());
   await expect(page.locator('.stream')).toContainText('HBO Max');
   await page.locator('#cards input').first().check();await page.locator('#cards input').last().check();
   const wait=page.waitForEvent('download');await page.click('#selectedDm');expect((await wait).suggestedFilename()).toContain('影音雙享組＋Mac');
  }
 }
 await expect(page.locator('#staffGuide')).toBeVisible();await expect(page.locator('#cards img')).toHaveCount(0);
 expect(pageErrors).toEqual([]);
});


test('行銷首頁六張圖卡一致、獨立 MyVideo TV、手機版及未生效月份可預覽',async({page})=>{
 const {pageErrors,unexpected}=await start(page,{destination:'marketing-zone.html'});
 const tiles=page.locator('#tabs .hub-tile');
 await expect(tiles).toHaveCount(6);
 await expect(page.locator('#myvideo-tv-202701')).toBeHidden();
 await expect(page.locator('#catalog')).toBeHidden();
 for(const size of [{width:1440,height:900},{width:390,height:844}]){
  await page.setViewportSize(size);
  const boxes=await tiles.evaluateAll(els=>els.map(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height})));
  for(const b of boxes){expect(Math.abs(b.w-boxes[0].w)).toBeLessThan(2);expect(Math.abs(b.h-boxes[0].h)).toBeLessThan(2);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:test.info().outputPath('marketing-hub-'+size.width+'.png'),fullPage:true});
 }
 await page.locator('#tabs [data-key="myvideo"]').click();
 await expect(page.locator('#myvideo-tv-202701')).toBeVisible();
 await expect(page.locator('#catalog')).toBeHidden();
 await expect(page.locator('#mv-download')).toBeVisible();
 await expect(page.locator('#mv-channel-download')).toBeVisible();
 await page.locator('#mv-channel-dm img').evaluate(img=>img.decode());
 const download=page.waitForEvent('download');await page.locator('#mv-channel-download').click();
 expect((await download).suggestedFilename()).toMatch(/\.png$/);
 await page.locator('#backHub').click();await expect(page.locator('#myvideo-tv-202701')).toBeHidden();
 await page.evaluate(async()=>{
   const [y,m]=MarketingPublic.today().split('-').map(Number),month=new Date(Date.UTC(y,m,1)).toISOString().slice(0,7),end=new Date(Date.UTC(y,m+1,0)).toISOString().slice(0,10);
   await MarketingLocalStore.save({schema:MarketingPublic.SCHEMA,month,start:month+'-01',end,offers:[],cards:[{id:'fake',section:'mobile',title:'mo幣多｜合成方案',headline:'合成資費',lines:['合成資料']} ]});
 });
 await expect(page.locator('#monthTitle')).toContainText('尚未生效');
 await page.locator('#tabs [data-key="mobile"]').click();
 await expect(page.locator('#selectedDm')).toContainText('預覽 DM');
 await expect(page.locator('#selectedDm')).toBeEnabled();
 await page.locator('#tabs [data-key="media"]').click();
 await expect(page.locator('#cards')).toContainText('未列此分類');
 await expect(page.locator('#selectedDm')).toBeDisabled();
 expect(pageErrors).toEqual([]);expect(unexpected).toEqual([]);
});
