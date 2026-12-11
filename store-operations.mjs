import { createSupervisorAccess, PATROL_API, SESSION_KEY } from './tradein-supervisor-auth.mjs';
import { CONTRACT, KINDS, STORES, parseReport, priorMonths, scoreTable, sourceDateFromName } from './store-operations-core.mjs';
import { REVIEW_DATE, REVIEWS } from './store-operations-reviews.mjs';

const $ = id => document.getElementById(id);
const fields = { audit: ['店點', '查核日期', '方式', '代碼', '缺失說明'],
  gs: ['店點', '進線日期', '事件類別', '認列狀態'],
  documents: ['店點', '申請／文件日期', '作業項目', '回送狀態', '件數', '判斷及查核'] };
let scoreMonths = [];
let reports = null;
let scoreStatus = '';
let reportStatus = '';
let refreshTask;
let operation;
let authenticating = false;

const taipei = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' });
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
  scoreMonths = [];
  reports = null;
  $('workspace').hidden = true;
  $('portal-logout').hidden = true;
  $('gate').hidden = false;
  $('login').querySelector('button').disabled = false;
  for (const id of ['scores', 'reviews', ...Object.keys(KINDS).map(key => key + '-table')]) $(id).replaceChildren();
  for (const id of ['workspace-message', 'score-source', 'reviews-meta', 'audit-meta', 'gs-meta', 'documents-meta', 'documents-upload-message', 'other-upload-message']) status(id, '');
  $('passcode').value = '';
  for (const id of ['upload-documents', 'upload-other']) $(id).reset();
  if (!document.hidden) status('auth-message', error?.message || '請重新完成督導驗證。');
}
const access = createSupervisorAccess({ onRevoke: blocked });
window.PortalLogout?.setWorkState(() => ({ busy: Boolean(operation) }), () => status('workspace-message', '正在更新報表，請等候讀回結果。'));

async function request(action, payload, signal, timeout = 30000) {
  const { token } = access.requireCurrent();
  const result = await fetch(PATROL_API, {
    method: 'POST', body: JSON.stringify({ action, token, ...payload }),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit',
    cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)])
  });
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
  const report = reports?.[kind];
  if (!report) return { meta: reportStatus || '本月尚無已匯入報表', rows: [] };
  if (report.confirmedZero) return { meta: '已確認 0 件 · 截至 ' + report.cutoff + ' · ' + report.source, rows: [] };
  const filtered = report.rows.filter(row => !store.value || row.store === store.value);
  const amount = filtered.reduce((total, row) => total + row.count, 0);
  const statusTotals = new Map();
  if (kind === 'documents') filtered.forEach(row => statusTotals.set(row.status, (statusTotals.get(row.status) || 0) + row.count));
  const statusSummary = [...statusTotals].sort((a, b) => a[0].localeCompare(b[0], 'zh-TW')).map(([label, count]) => label + ' ' + count).join('、');
  const prefix = filtered.length ? amount + ' 件' + (statusSummary ? '（' + statusSummary + '）' : '') : '所選範圍無明細';
  return { meta: `${prefix} · 截至 ${report.cutoff} · ${report.source}`, rows: filtered.map(row => {
    if (kind === 'audit') return [row.store, row.date, row.status, row.item, row.detail];
    if (kind === 'gs') return [row.store, row.date, row.item, row.status];
    return [row.store, row.date, row.item, row.status, row.count, row.detail];
  }) };
}

function reportModel() {
  const keys = priorMonths(month.value || month.max);
  const score = scoreTable(scoreMonths, keys, window.DepartmentScoresCore);
  const summaries = score.summaries.filter(row => !store.value || row.store === store.value || row.store === '北一二B');
  const round = value => value == null ? null : Number(value.toFixed(2));
  return {
    keys, score,
    scoreNote: scoreStatus || `北一二部店務成績原始 G 分數 · 以查閱月份前 6 個月為區間 · ${score.sources.length}/6 月有來源 · 依有效店月等權平均`,
    scores: summaries.map(row => [row.store, ...row.months.map(summary => round(summary.mean)),
      round(row.total.mean), row.total.storeMonths]),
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
  status('score-source', model.scoreNote);
  addTable($('scores'), scoreFields(model.keys), model.scores, { numeric: [1,2,3,4,5,6,7,8] });
  for (const [kind, data] of Object.entries(model.details)) {
    status(kind + '-meta', data.meta);
    addTable($(kind + '-table'), fields[kind], data.rows, { numeric: kind === 'documents' ? [4] : [] });
  }
  status('reviews-meta', `Google 地圖 · 查核日 ${REVIEW_DATE} · 星等及累計評論數是查核日快照，主題摘自可見評論樣本。`);
  const reviews = model.reviews.map(row => {
    const link = document.createElement('a');
    link.href = row.url; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '查看 Google 地圖';
    return [row.store, row.rating.toFixed(1), row.count, row.themes, link];
  });
  addTable($('reviews'), ['店點','星等','評論數','評論主題','來源'], reviews, { numeric: [1,2] });
}

function controls() {
  const saving = Boolean(operation);
  $('refresh').disabled = saving || Boolean(refreshTask);
  $('export').disabled = saving || Boolean(refreshTask) || !month.validity.valid;
  month.disabled = saving;
  for (const id of ['upload-documents', 'upload-other']) $(id).elements.namedItem('choose').disabled = saving || !reports;
}

async function refresh(loadScores = true) {
  if (!month.value || !month.validity.valid || operation || !access.current()) return;
  refreshTask?.abort();
  const controller = new AbortController();
  const { signal } = controller;
  refreshTask = controller;
  const selectedMonth = month.value;
  reports = null;
  reportStatus = '正在讀取當月報表…';
  if (loadScores) {
    scoreMonths = [];
    scoreStatus = '正在讀取北一二部店務成績…';
  }
  controls();
  draw();
  const readScores = async () => {
    if (!loadScores) return;
    try {
      const data = await request('department_scores_read', {}, signal, 75000);
      if (data.contract !== window.DepartmentScoresCore.CONTRACT || !Array.isArray(data.months)) throw new Error('部區店務成績版本未通過核對。');
      scoreMonths = data.months;
      scoreStatus = '';
    } catch (error) {
      if (!signal.aborted) scoreStatus = error.message;
    }
    if (!signal.aborted) draw();
  };
  const readReports = async () => {
    try {
      const data = await request('north12b_store_operations_read', { month: selectedMonth }, signal);
      if (data.contract !== CONTRACT || !data.reports) throw new Error('當月店務報表版本未通過核對。');
      reports = data.reports;
      reportStatus = '';
    } catch (error) {
      if (!signal.aborted) reportStatus = error.message;
    }
    if (!signal.aborted) draw();
  };
  await Promise.all([readScores(), readReports()]);
  if (refreshTask === controller) {
    refreshTask = null;
    controls();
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
  if (!file || operation || !reports || !access.current()) return;
  const passwordField = inputs.namedItem('password');
  const password = passwordField.value;
  passwordField.value = '';
  picker.value = '';
  const controller = new AbortController();
  const { signal } = controller;
  const endWrite = window.PortalLogout?.beginWrite();
  const selectedMonth = month.value;
  const previousVersion = reports[kind]?.version ?? null;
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
    const rows = parseReport(XLSX.read(bytes, { type: 'array', cellDates:true }), XLSX, kind, selectedMonth, cutoff);
    if (signal.aborted) return;
    status(messageId, `已辨識 ${rows.length} 筆九店明細，正在保存並核對讀回…`);
    const reply = await request('north12b_store_operations_write', {
      kind, month: selectedMonth, previousVersion, report: { source: file.name, cutoff, rows }
    }, signal, 60000);
    if (reply.contract !== CONTRACT || !reply.report?.version || reply.report.cutoff !== cutoff || reply.report.rows.length !== rows.length) {
      throw new Error('未取得此次保存的核對結果，請先重新讀取再重試。');
    }
    reports[kind] = reply.report;
    draw();
    status(messageId, reply.unchanged ? '已核對，這份報表與保存版本相同。' : `已更新並讀回 ${rows.length} 筆九店明細。`);
  } catch (error) {
    if (!signal.aborted) status(messageId, error.message, true);
  } finally {
    endWrite?.();
    operation = null;
    controls();
  }
}

async function exportReport() {
  const verified = access.requireCurrent();
  const selectedMonth = month.value;
  const scope = store.value || '北一二B九店';
  const model = reportModel();
  const XLSX = await window.loadWorkbookReader();
  if (access.requireCurrent().token !== verified.token) return;
  const book = XLSX.utils.book_new();
  function sheet(name, data, widths) {
    const tab = XLSX.utils.aoa_to_sheet(data);
    tab['!cols'] = widths.map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(book, tab, name);
  }
  sheet('報告總覽', [
    ['北一二B店務管理報告', selectedMonth], ['查閱範圍', scope], ['匯出日期', taipei.format(new Date())],
    ['成績口徑', model.scoreNote], ...Object.entries(model.details).map(([key, value]) => [KINDS[key], value.meta]),
    ['Google 評價查核日', REVIEW_DATE], [], ['成績月份', '原始資料來源', '保存版本'],
    ...model.score.sources.map(source => [source.month, source.sourceName, source.revision])
  ], [32, 76, 45]);
  sheet('近半年店務成績', [scoreFields(model.keys), ...model.scores], [18,12,12,12,12,12,12,15,14]);
  for (const [kind, data] of Object.entries(model.details)) sheet(KINDS[kind], [[data.meta], fields[kind], ...data.rows], [21,18,25,18,kind === 'documents' ? 10 : 62,62]);
  sheet('Google 評價', [['查核日期','店點','星等','評論數','評論主題','Google 地圖'],
    ...model.reviews.map(row => [REVIEW_DATE,row.store,row.rating,row.count,row.themes,row.url])], [15,15,9,12,65,90]);
  XLSX.writeFile(book, `北一二B店務報告_${selectedMonth}_${scope}.xlsx`);
}

$('login').addEventListener('submit', event => {
  event.preventDefault();
  const key = $('passcode').value;
  $('passcode').value = '';
  void login(key);
});
month.addEventListener('change', () => {
  for (const id of ['documents-upload-message', 'other-upload-message']) status(id, '');
  if (!month.validity.valid) {
    controls();
    return;
  }
  return refresh(Boolean(refreshTask) || !scoreMonths.length);
});
store.addEventListener('change', draw);
$('refresh').addEventListener('click', () => void refresh());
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
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('workspace').hidden) void login(); });
window.addEventListener('pageshow', event => { if (event.persisted) void login(); });
void login();
