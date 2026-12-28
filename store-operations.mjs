import { createSupervisorAccess, PATROL_API, SESSION_KEY } from './tradein-supervisor-auth.mjs?v=20261211-store-return';
import { CONTRACT, KINDS, STORES, documentRowKey, parseReport, prepareDocumentRows, scoreTable, sourceDateFromName } from './store-operations-core.mjs?v=20261211-tracking';
import { REVIEW_DATE, REVIEWS } from './store-operations-reviews.mjs';
import { makeStoreOperationsDeck, startPresentationDownload, writeStoreOperationsPptx } from './store-operations-pptx.mjs?v=20261212-office';

const $ = id => document.getElementById(id);
const fields = { audit: ['店點', '查核日期', '方式', '代碼', '缺失說明'],
  gs: ['店點', '進線日期', '事件類別', '認列狀態'],
  documents: ['店點', '申請／文件日期', '作業項目', '回送狀態', '件數', '判斷及查核', '回送狀況'] };
let scoreMonths = null;
let scoreReadAt = '';
let scoreStatus = '';
const monthReports = new Map();
const monthStatus = new Map();
const documentDrafts = new Map();
let refreshTask;
let operation;
let authenticating = false;
let exporting = false;

const taipei = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' });
const readClock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const month = $('month');
const store = $('store');
month.value = taipei.format(new Date()).slice(0, 7);
month.max = month.value;
STORES.forEach(name => store.add(new Option(name, name)));

function status(id, copy, error = false) {
  $(id).textContent = copy;
  $(id).classList.toggle('error', error);
}

function blocked(error) {
  refreshTask?.abort();
  refreshTask = null;
  operation?.abort();
  scoreMonths = null;
  scoreReadAt = '';
  scoreStatus = '';
  monthReports.clear();
  monthStatus.clear();
  documentDrafts.clear();
  $('workspace').hidden = true;
  $('portal-logout').hidden = true;
  $('gate').hidden = false;
  $('login').querySelector('button').disabled = false;
  for (const id of ['scores', 'reviews', ...Object.keys(KINDS).map(key => key + '-table')]) $(id).replaceChildren();
  for (const id of ['workspace-message', 'score-source', 'score-version-status', 'reviews-meta', 'audit-meta', 'gs-meta', 'documents-meta', 'documents-upload-message', 'other-upload-message', 'document-progress-message']) status(id, '');
  $('passcode').value = '';
  for (const id of ['upload-documents', 'upload-other']) $(id).reset();
  status('auth-message', error?.message || '請重新完成督導驗證。');
}
const access = createSupervisorAccess({ onRevoke: blocked, retainOnReturn: true });
window.PortalLogout?.setWorkState(() => ({ busy: Boolean(operation) }), () => status('workspace-message', '正在更新報表，請等候讀回結果。'));

async function request(action, payload, signal, timeout = 30000) {
  const { token } = access.requireCurrent();
  const result = await fetch(PATROL_API, {
    method: 'POST', body: JSON.stringify({ action, token, ...payload }),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit',
    cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)])
  });
  if (result.status === 401 || result.status === 403) access.clear();
  if (!result.ok) throw new Error(`資料服務 HTTP ${result.status}`);
  const reply = await result.json();
  if (signal.aborted || access.requireCurrent().token !== token) throw new DOMException('已取消讀取。', 'AbortError');
  if (reply.status !== 'ok') {
    if (reply.message === 'unauthorized' || /^AUTH_/.test(reply.reason || '')) access.clear();
    if (/unknown patrol action/i.test(reply.message || '')) throw new Error('店務報表服務尚未上線。');
    throw new Error(reply.message || '讀取正式資料失敗。');
  }
  return reply;
}

function reportData(kind) {
  const saved = monthReports.get(month.value);
  const report = saved?.reports[kind];
  const reportStatus = monthStatus.get(month.value) || (!saved && refreshTask ? '正在讀取當月報表…' : '');
  const suffix = [saved && '讀取 ' + saved.readAt, reportStatus].filter(Boolean).join(' · ');
  const withStatus = message => [message, suffix].filter(Boolean).join(' · ');
  if (!report) return { meta: withStatus(saved ? '本月尚無已匯入報表' : ''), rows: [] };
  if (report.confirmedZero) return { meta: withStatus('已確認 0 件 · 截至 ' + report.cutoff + ' · ' + report.source), rows: [] };
  const filtered = report.rows.map((row, index) => ({ row, index }))
    .filter(({ row }) => !store.value || row.store === store.value);
  const amount = filtered.reduce((total, { row }) => total + row.count, 0);
  const statusTotals = new Map();
  if (kind === 'documents') filtered.forEach(({ row }) => statusTotals.set(row.status, (statusTotals.get(row.status) || 0) + row.count));
  const statusSummary = [...statusTotals].sort((a, b) => a[0].localeCompare(b[0], 'zh-TW')).map(([label, count]) => label + ' ' + count).join('、');
  const prefix = filtered.length ? amount + ' 件' + (statusSummary ? '（' + statusSummary + '）' : '') : '所選範圍無明細';
  const drafts = documentDrafts.get(month.value);
  const notes = new Map(report.progress?.entries.map(({key, note}) => [key, note]));
  const rowKeys = kind === 'documents' ? filtered.map(({ index }) => documentRowKey(report, index)) : [];
  return {
    meta: withStatus(prefix + ' · 截至 ' + report.cutoff + ' · ' + report.source),
    rowKeys,
    draftsIncluded: rowKeys.some(key => drafts?.has(key)),
    rows: filtered.map(({ row }, i) => {
      if (kind === 'audit') return [row.store, row.date, row.status, row.item, row.detail];
      if (kind === 'gs') return [row.store, row.date, row.item, row.status];
      const key = rowKeys[i];
      return [row.store, row.date, row.item, row.status, row.count, row.detail, drafts?.get(key) ?? notes.get(key) ?? ''];
    })
  };
}

function reportModel() {
  const score = scoreTable(scoreMonths ?? [], month.value || month.max, window.DepartmentScoresCore);
  const { keys } = score;
  const summaries = score.summaries.filter(row => !store.value || row.store === store.value || row.store === '北一二B');
  const round = value => value == null ? null : Number(value.toFixed(2));
  const periodNote = keys.length
    ? '北一二部店務成績原始 G 分數 · ' + keys[0] + ' 至 ' + keys.at(-1) +
      ' · ' + score.sources.length + '/6 月有來源 · 依有效店月等權平均'
    : scoreMonths && '截至查閱月份尚無已發布的店務成績';
  return {
    keys, score,
    scoreNote: [periodNote, scoreReadAt && '讀取 ' + scoreReadAt, scoreStatus].filter(Boolean).join(' · '),
    scores: keys.length ? summaries.map(row => [row.store, ...row.months.map(summary => round(summary.mean)),
      round(row.total.mean), row.total.storeMonths]) : [],
    details: Object.fromEntries(Object.keys(KINDS).map(kind => [kind, reportData(kind)])),
    reviews: REVIEWS.filter(row => !store.value || row.store === store.value)
  };
}

function addTable(host, columns, rows, { numeric = [], leading = true } = {}) {
  host.replaceChildren();
  if (!rows.length) return;
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  columns.forEach((title, index) => {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = title;
    if (numeric.includes(index)) cell.className = 'number';
    header.append(cell);
  });
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    if (values[0] === '北一二B') row.className = 'area';
    values.forEach((value, index) => {
      const cell = document.createElement(index === 0 && leading ? 'th' : 'td');
      if (cell.tagName === 'TH') cell.scope = 'row';
      if (numeric.includes(index)) cell.className = 'number';
      if (value instanceof HTMLElement) cell.append(value);
      else cell.textContent = value ?? '—';
      row.append(cell);
    });
  }
  host.append(table);
}

const scoreFields = keys => ['店點', ...keys, '期間均分', '有效店月'];

function draw() {
  if ($('workspace').hidden) return;
  const model = reportModel();
  const saved = monthReports.get(month.value);
  const editable = Boolean(saved?.canTrackDocuments && saved.reports.documents);
  $('document-progress-controls').hidden = !editable;
  status('score-source', model.scoreNote);
  status('score-version-status',scoreMonths?'最近月份保存狀態：'+window.DepartmentScoreVersion.recentSourceVersions(scoreMonths,month.max).map(v=>v.monthKey+' '+v.label).join(' ｜ ')+'。未上傳不計0分。':'');
  addTable($('scores'), scoreFields(model.keys), model.scores, { numeric: [1,2,3,4,5,6,7,8] });
  for (const [kind, data] of Object.entries(model.details)) {
    status(kind + '-meta', data.meta);
    const rows = kind === 'documents' && editable
      ? data.rows.map((row, index) => [...row.slice(0, -1), progressInput(row, data.rowKeys[index], index)])
      : data.rows;
    addTable($(kind + '-table'), fields[kind], rows, { numeric: kind === 'documents' ? [4] : [] });
  }
  status('reviews-meta', `Google 地圖 · 查核日 ${REVIEW_DATE} · 星等及累計評論數是查核日快照，主題摘自可見評論樣本。`);
  const reviews = model.reviews.map(row => {
    const link = document.createElement('a');
    link.href = row.url; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '查看 Google 地圖';
    return [row.store, row.rating.toFixed(1), row.count, row.themes, link];
  });
  addTable($('reviews'), ['店點','星等','評論數','評論主題','來源'], reviews, { numeric: [1,2] });
  progressControls();
}

function progressInput(row, key, index) {
  const input = document.createElement('input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.maxLength = 140;
  input.className = 'document-progress';
  input.value = row.at(-1);
  input.placeholder = '填寫回送狀況';
  input.setAttribute('aria-label', row[0] + ' ' + row[1] + ' ' + row[2] + ' 第 ' + (index + 1) + ' 筆回送狀況');
  input.disabled = Boolean(operation || refreshTask);
  input.addEventListener('input', () => {
    const saved = monthReports.get(month.value).reports.documents;
    const original = saved.progress?.entries.find(entry => entry.key === key)?.note ?? '';
    if (!documentDrafts.has(month.value)) documentDrafts.set(month.value, new Map());
    const drafts = documentDrafts.get(month.value);
    if (input.value === original) drafts.delete(key);
    else drafts.set(key, input.value);
    progressControls();
  });
  return input;
}

function documentChanges(selectedMonth, saved) {
  if (!saved?.reports.documents) return [];
  const report = saved.reports.documents;
  const drafts = documentDrafts.get(selectedMonth);
  return report.rows.flatMap((_, index) => {
    const key = documentRowKey(report, index);
    return drafts?.has(key) ? [{ key, note: drafts.get(key) }] : [];
  });
}

function progressControls() {
  const saved = monthReports.get(month.value);
  const pending = documentChanges(month.value, saved).length;
  $('save-document-progress').disabled = Boolean(operation || refreshTask || !saved?.canTrackDocuments || !pending);
  $('document-progress-pending').textContent = pending ? pending + ' 筆待儲存' : '';
  $('upload-documents').elements.namedItem('choose').disabled = Boolean(operation || refreshTask || !saved || pending);
}

async function saveDocumentProgress() {
  if (operation || refreshTask || !access.current()) return;
  const selectedMonth = month.value;
  const saved = monthReports.get(selectedMonth);
  const changes = documentChanges(selectedMonth, saved);
  if (!saved?.canTrackDocuments || !changes.length) return;
  const report = saved.reports.documents;
  const controller = new AbortController();
  const endWrite = window.PortalLogout?.beginWrite();
  operation = controller;
  controls();
  draw();
  status('document-progress-message', '正在儲存回送狀況…');
  try {
    const reply = await request('north12b_store_operations_write', {
      month: selectedMonth, kind: 'document_progress', changes,
      documentVersion: report.caseKeyVersion || report.version,
      progressVersion: report.progress?.version ?? null
    }, controller.signal, 60000);
    const progress = reply.progress;
    if (reply.contract !== CONTRACT || !progress?.version || !Array.isArray(progress.entries)) {
      throw new Error('儲存後的回送狀況版本未通過核對。');
    }
    const readback = new Map(progress.entries.map(({key, note}) => [key, note]));
    if (changes.some(({key, note}) => (readback.get(key) ?? '') !== note.trim())) {
      throw new Error('儲存後的回送狀況與輸入不符。');
    }
    report.progress = progress;
    const drafts = documentDrafts.get(selectedMonth);
    changes.forEach(({key}) => drafts.delete(key));
    if (!drafts.size) documentDrafts.delete(selectedMonth);
    status('document-progress-message', '已儲存並讀回 ' + changes.length + ' 筆回送狀況。');
  } catch (error) {
    if (!controller.signal.aborted) status('document-progress-message', error.message, true);
  } finally {
    endWrite?.();
    operation = undefined;
    controls();
    draw();
  }
}

function controls() {
  const saving = Boolean(operation);
  $('refresh').disabled = saving || Boolean(refreshTask);
  $('export').disabled = saving || exporting || Boolean(refreshTask) || !month.validity.valid;
  month.disabled = saving;
  $('upload-other').elements.namedItem('choose').disabled = saving || Boolean(refreshTask) || !monthReports.has(month.value);
  document.querySelectorAll('.document-progress').forEach(input => { input.disabled = saving || Boolean(refreshTask); });
  progressControls();
}

async function refresh(force = false) {
  if (!month.value || !month.validity.valid || operation || !access.current()) return;
  const selectedMonth = month.value;
  const loadScores = force || scoreMonths === null;
  const loadReports = force || !monthReports.has(selectedMonth);
  if (refreshTask || (!loadScores && !loadReports)) {
    controls();
    draw();
    return;
  }
  const controller = new AbortController();
  const { signal } = controller;
  refreshTask = controller;
  if (loadScores) scoreStatus = scoreMonths ? '正在更新成績…' : '正在讀取北一二部店務成績…';
  if (loadReports) monthStatus.set(selectedMonth, monthReports.has(selectedMonth) ? '正在更新報表…' : '正在讀取當月報表…');
  controls();
  draw();
  const readScores = async () => {
    if (!loadScores) return;
    try {
      const data = await request('department_scores_read', {}, signal, 75000);
      if (data.contract !== window.DepartmentScoresCore.CONTRACT || !Array.isArray(data.months)) throw new Error('部區店務成績版本未通過核對。');
      scoreMonths = data.months;
      scoreReadAt = readClock.format(new Date());
      scoreStatus = '';
    } catch (error) {
      if (!signal.aborted) scoreStatus = (scoreMonths ? '更新失敗，保留前次成績。' : '') + error.message;
    }
    if (!signal.aborted) draw();
  };
  const readReports = async () => {
    if (!loadReports) return;
    try {
      const data = await request('north12b_store_operations_read', { month: selectedMonth }, signal);
      if (data.contract !== CONTRACT || !data.reports) throw new Error('當月店務報表版本未通過核對。');
      monthReports.set(selectedMonth, { reports: data.reports, readAt: readClock.format(new Date()), canTrackDocuments: data.documentProgress === true });
      monthStatus.delete(selectedMonth);
    } catch (error) {
      if (!signal.aborted) monthStatus.set(selectedMonth, (monthReports.has(selectedMonth) ? '更新失敗，保留前次報表。' : '') + error.message);
    }
    if (!signal.aborted) draw();
  };
  await Promise.all([readScores(), readReports()]);
  if (refreshTask === controller) {
    refreshTask = null;
    controls();
    if (selectedMonth !== month.value) void refresh();
    else draw();
  }
}

async function login(key) {
  if (authenticating || key === undefined && !sessionStorage.getItem(SESSION_KEY)) return;
  authenticating = true;
  $('login').querySelector('button').disabled = true;
  status('auth-message', '正在驗證督導權限…');
  try {
    await access.verify({ key });
    $('gate').hidden = true;
    $('workspace').hidden = false;
    $('portal-logout').hidden = false;
    status('auth-message', '');
    await refresh();
  } catch (error) {
    if (!document.hidden) status('auth-message', error.message, true);
  } finally {
    authenticating = false;
    $('login').querySelector('button').disabled = false;
  }
}

async function upload(form, kind, messageId) {
  const inputs = form.elements;
  const picker = inputs.namedItem('file');
  const file = picker.files?.[0];
  const selectedMonth = month.value;
  const saved = monthReports.get(selectedMonth);
  if (!file || operation || refreshTask || !saved || !access.current()) return;
  const passwordField = inputs.namedItem('password');
  const password = passwordField.value;
  passwordField.value = '';
  picker.value = '';
  const controller = new AbortController();
  const { signal } = controller;
  const endWrite = window.PortalLogout?.beginWrite();
  const previousVersion = saved.reports[kind]?.version ?? null;
  operation = controller;
  controls();
  status(messageId, '正在核對 Excel…');
  try {
    if (file.size > 20 * 1024 * 1024 || !/\.xlsx?$/i.test(file.name)) throw new Error('請選擇 20 MB 以內的 XLSX 或 XLS 原檔。');
    const cutoff = inputs.namedItem('cutoff').value || sourceDateFromName(file.name, selectedMonth);
    if (!cutoff || cutoff.slice(0,7) !== selectedMonth || cutoff > taipei.format(new Date())) throw new Error('請填寫所選月份內的實際資料截止日。');
    const [XLSX, crypto, original] = await Promise.all([window.loadWorkbookReader(), window.loadWorkbookCrypto(), file.arrayBuffer()]);
    let bytes = original;
    if (crypto.isEncrypted(original)) {
      if (!password) throw new Error('這份 Excel 有開啟密碼，請輸入後重新選檔。');
      try { bytes = await crypto.decrypt(original, { password }); }
      catch { throw new Error('無法解開 Excel，請確認開啟密碼或使用未加密副本。'); }
    }
    const parsed = parseReport(XLSX.read(bytes, { type: 'array', cellDates:true }), XLSX, kind, selectedMonth, cutoff);
    const { rows, caseKeys } = kind === 'documents' ? await prepareDocumentRows(parsed) : { rows: parsed };
    if (signal.aborted) return;
    status(messageId, `已辨識 ${rows.length} 筆九店明細，正在保存並核對讀回…`);
    const reply = await request('north12b_store_operations_write', {
      kind, month: selectedMonth, previousVersion, caseKeys, report: { source: file.name, cutoff, rows }
    }, signal, 60000);
    if (reply.contract !== CONTRACT || !reply.report?.version || reply.report.cutoff !== cutoff || reply.report.rows.length !== rows.length) {
      throw new Error('未取得此次保存的核對結果，請先重新讀取再重試。');
    }
    saved.reports[kind] = reply.report;
    status(messageId, reply.unchanged ? '已核對，這份報表與保存版本相同。' : `已更新並讀回 ${rows.length} 筆九店明細。`);
  } catch (error) {
    if (!signal.aborted) status(messageId, error.message, true);
  } finally {
    endWrite?.();
    operation = null;
    controls();
    draw();
  }
}

async function exportReport() {
  const verified = access.requireCurrent();
  const selectedMonth = month.value;
  const scope = store.value || '北一二B九店';
  const model = reportModel();
  exporting = true;
  controls();
  status('workspace-message', '正在產生 PowerPoint…');
  try {
    const Pptx = await window.DepartmentStorePresentationBrowser.loadVendor();
    if (access.requireCurrent().token !== verified.token) return;
    const deck = await makeStoreOperationsDeck(Pptx, {
      title: '北一二B店務管理報告', scope, month: selectedMonth,
      score: { headers: scoreFields(model.keys), rows: model.scores, metadata: model.scoreNote },
      details: Object.entries(model.details).map(([kind, data]) => ({
        kind, title: KINDS[kind], headers: fields[kind], rows: data.rows,
        metadata: data.meta + (data.draftsIncluded ? ' · 含畫面尚未儲存的回送狀況' : '')
      })),
      reviews: model.reviews, reviewDate: REVIEW_DATE
    });
    const blob = await writeStoreOperationsPptx(deck);
    if (access.requireCurrent().token !== verified.token) return;
    startPresentationDownload(blob, '北一二B店務報告_' + selectedMonth + '_' + scope + '.pptx');
    status('workspace-message', 'PowerPoint 已下載。');
  } finally {
    exporting = false;
    controls();
  }
}

$('login').addEventListener('submit', event => {
  event.preventDefault();
  const key = $('passcode').value;
  $('passcode').value = '';
  void login(key);
});
month.addEventListener('change', () => {
  for (const id of ['documents-upload-message', 'other-upload-message', 'document-progress-message']) status(id, '');
  if (!month.validity.valid) {
    controls();
    return;
  }
  return refresh();
});
store.addEventListener('change', draw);
$('save-document-progress').addEventListener('click', () => void saveDocumentProgress());
$('refresh').addEventListener('click', () => void refresh(true));
$('export').addEventListener('click', () => void exportReport().catch(error => status('workspace-message', error.message, true)));
for (const id of ['upload-documents', 'upload-other']) {
  const form = $(id);
  const input = form.elements.namedItem('file');
  form.addEventListener('submit', event => event.preventDefault());
  form.elements.namedItem('choose').addEventListener('click', () => {
    if (form.reportValidity()) input.click();
  });
  input.addEventListener('change', () => void upload(form, id === 'upload-documents' ? 'documents' : form.elements.namedItem('kind').value,
    id === 'upload-documents' ? 'documents-upload-message' : 'other-upload-message'));
}
void login();
