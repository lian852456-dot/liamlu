export const STORES = ['酒泉', '永吉', '復興南', '杭州南', '萬大', '通化', '大稻埕', '三創', '六張犁'];
const CODES = ['DNB10062', 'DNB10082', 'DNB10094', 'DNB10146', 'DNB10168', 'DNB10174', 'DNB10284', 'DNB10307', 'DNB10440'];
export const KINDS = { audit: '服務查核缺失', documents: '文件回送', gs: 'GS' };
export const CONTRACT = 'north12b-store-operations/v1';
const ZONE = '北一二B';

const clean = value => String(value ?? '').normalize('NFKC').trim();
const heading = value => clean(value).replace(/\s|[()（）:_：]/g, '');

export function normalizeStore(name, code = name) {
  const label = clean(name).replace(/\s+/g, '').replace(/臺/g, '台')
    .replace(/^台灣大哥大/, '').replace(/^數位生活/, '').replace(/^台北/, '')
    .replace(/(?:直營服務中心|服務中心|門市|店)$/, '');
  const found = STORES.find(store => store === label || store.replace(/[南犁]$/, '') === label)
    || (label === '大稻' ? '大稻埕' : undefined);
  const codeStore = STORES[CODES.indexOf(clean(code).toUpperCase())];
  if (found && codeStore && found !== codeStore) throw new Error('原檔的店名與門市代碼不一致，請先核對。');
  return found || codeStore;
}

export function dateKey(value) {
  if (value instanceof Date && Number.isFinite(+value)) {
    return [value.getFullYear(), value.getMonth() + 1, value.getDate()].map(v => String(v).padStart(2, '0')).join('-');
  }
  const match = clean(value).match(/^(\d{2,4})\s*[\/.年-]\s*(\d{1,2})\s*[\/.月-]\s*(\d{1,2})(?=日|\D|$)/);
  if (!match) return '';
  const parts = match.slice(1).map(Number);
  if (parts[0] < 1900) parts[0] += 1911;
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (date.getUTCFullYear() !== parts[0] || date.getUTCMonth() + 1 !== parts[1] || date.getUTCDate() !== parts[2]) return '';
  return date.toISOString().slice(0, 10);
}

export function sourceDateFromName(name, month) {
  const date = clean(name).match(/(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})(?=\D|$)/);
  if (date) return dateKey(date.slice(1).join('-'));
  const short = clean(name).match(/(?:^|\D)(\d{2})(\d{2})(?=\s*\.(?:xlsx|xls)$)/i);
  if (!short) return '';
  return dateKey(month.slice(0, 4) + '-' + short.slice(1).join('-'));
}

export function scoreTable(months, throughMonth, Core) {
  const published = months.filter(({ month }) => month.monthKey <= throughMonth &&
    month.available !== false && month.records.some(record => record.region === ZONE));
  const keys = Core.periodMonths(published.map(item => item.month), 'half').map(month => month.monthKey);
  const scope = published.filter(item => keys.includes(item.month.monthKey))
    .sort((a, b) => a.month.monthKey.localeCompare(b.month.monthKey));
  const rows = scope.flatMap(item => item.month.records
    .filter(record => record.region === ZONE)
    .map(record => ({ ...record, store: normalizeStore(record.store), month: item.month.monthKey }))
    .filter(record => record.store));
  const summaries = [ZONE, ...STORES].map(store => {
    const group = store === ZONE ? rows : rows.filter(row => row.store === store);
    return { store, months: keys.map(month => Core.summarize(group.filter(row => row.month === month))), total: Core.summarize(group) };
  });
  return { keys, rows, summaries, sources: scope.map(item => ({ month: item.month.monthKey, ...item.active })) };
}

const headers = {
  store: ['服務中心', '店點名稱', '營業點名稱', '營業店點名稱', '營業據點', '門市名稱', '店名', '門市', '店點', '門市店點'],
  code: ['營業點代碼', '營業店點代碼', '店點代碼', '門市代碼'],
  zone: ['督導區', '組織別', '區域', '區組', '督導組'],
  auditDate: ['門市受查日期', '受查日期', '查核日期'],
  auditMode: ['查核方式', '查核類型'],
  auditItem: ['缺失項目編碼', '缺失項目代碼', '缺失代碼', '缺失編碼'],
  auditDetail: ['缺失原因說明', '缺失原因', '缺失說明', '查核缺失'],
  gsDate: ['進線日期', '進線時間', '案件日期'],
  gsItem: ['事件描述', '客訴類別', '事件類別'],
  gsStatus: ['督導確認疏失', '認列狀態', '認列結果'],
  docReturn: ['回送日'],
  docReference: ['申請序號/單號', '申請序號', '申請單號', '案件編號'],
  docApplication: ['申請日', '申辦日'],
  docSystem: ['系統狀態'],
  docDecision: ['判斷'],
  docAudit: ['目前查核狀態'],
  docDate: ['回送日期', '應回日期', '收件日期', '結案日期', '交易日期', '申辦日期', '實際回送日期', '資料日期', '日期', '簽收日期', '應回送日'],
  docItem: ['文件類型', '文件種類', '文件項目', '文件名稱', '缺失類型', '案件類型', '作業項目', '作業別', '作業類別', '資料類型', '文件回送種類'],
  docStatus: ['回送狀態', '文件狀態', '處理狀態', '回送結果', '核對結果', '簽收狀態', '狀態', '回送情形', '缺失類別'],
  docCount: ['件數', '筆數', '計數', '缺失數', '缺失件數', '筆數合計']
};

function indices(row) {
  const labels = row.map(heading);
  return Object.fromEntries(Object.entries(headers).map(([key, aliases]) => [
    key, aliases.map(alias => labels.findIndex(label => label === alias || (key === 'gsStatus' && label.startsWith(alias)))).find(index => index >= 0) ?? -1
  ]));
}

const validHeader = (map, kind) => (map.store >= 0 || map.code >= 0) &&
  (kind === 'audit' ? map.auditDate >= 0 && map.auditDetail >= 0 :
    kind === 'gs' ? map.gsDate >= 0 && map.gsItem >= 0 : map.docStatus >= 0 || isReturnReport(map));

const isReturnReport = map => map.docSystem >= 0 && map.docDecision >= 0 && map.docReturn >= 0 && map.docApplication >= 0;

const documentStates = [
  [/不需回送|免回送|不適用|排除|免列/, '不適用'],
  [/逾期|超時/, '逾期'],
  [/未回送|尚未回|待回送|未收件|未繳|應繳|缺件|未提供|未寄/, '待回送'],
  [/退件|退回|補件|異常|有缺失|不合格|待改善/, '待改善'],
  [/待驗收|待確認|待查|處理中/, '待確認'],
  [/已回|已收|已簽|完成|結案|合格|已寄|無缺失|已繳/, '已回送']
];

function redact(value, limit) {
  return clean(value)
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '〔已隱去〕')
    .replace(/\b[A-Z][12]\d{8}\b/gi, '〔已隱去〕')
    .replace(/\d(?:[- ()]?\d){6,}/g, '〔已隱去〕')
    .slice(0, limit);
}

export function parseReport(workbook, XLSX, kind, month, cutoff) {
  if (!KINDS[kind]) throw new Error('無法辨識報表類型。');
  const sheets = workbook.SheetNames.filter(name => {
    if (kind === 'gs') return /^GS(?:\b|\s|客訴)|客訴/.test(clean(name));
    if (kind === 'audit') return /遠端|密客|秘客|服務查核/.test(name);
    return /回送|明細|工作表|sheet|清單/i.test(name);
  });
  const candidates = sheets.length ? sheets : workbook.SheetNames.length === 1 ? workbook.SheetNames : [];
  let matched = 0;
  let inScope = 0;
  const rows = [];
  const outsideMonths = new Set();
  for (const sheet of candidates) {
    const data = XLSX.utils.sheet_to_json(workbook.Sheets[sheet], { header: 1, defval: '', blankrows: true });
    let map = null;
    for (const row of data) {
      const next = indices(row);
      if (validHeader(next, kind)) {
        map = next;
        matched++;
        continue;
      }
      if (!map) continue;
      const get = column => row[map[column]];
      const region = clean(get('zone'));
      if (/^北一二[A-D]$/.test(region) && region !== ZONE) continue;
      if (!get('store') && !get('code')) continue;
      const returnReport = kind === 'documents' && isReturnReport(map);
      const rawDate = get({ audit: 'auditDate', gs: 'gsDate', documents: returnReport ? 'docApplication' : 'docDate' }[kind]);
      const date = dateKey(rawDate) || (kind === 'documents' ? cutoff : '');
      if (date && kind !== 'documents' && !date.startsWith(month)) {
        if (normalizeStore(get('store') || get('code'))) outsideMonths.add(date.slice(0, 7));
        continue;
      }
      const store = normalizeStore(get('store'), get('code'));
      if (!store) continue;
      inScope++;
      if (!date) continue;
      if (kind === 'audit') {
        const item = redact(get('auditItem'), 40);
        const detail = redact(get('auditDetail'), 220);
        if (detail) rows.push({ store, date, item, detail, status: redact(get('auditMode'), 26), count: 1 });
      } else if (kind === 'gs') {
        const item = redact(get('gsItem'), 80);
        const decision = clean(get('gsStatus'));
        const status = /不認列|平反/.test(decision) ? '不認列' : /^認列/.test(decision) ? '認列' : '待認列';
        if (item) rows.push({ store, date, item, detail: '', status, count: 1 });
      } else {
        const raw = clean(get(returnReport ? 'docSystem' : 'docStatus'));
        if (!returnReport && !raw) continue;
        const item = redact(get('docItem'), 80) || '文件回送';
        const returned = returnReport ? dateKey(get('docReturn')) : '';
        const status = returnReport && !returned ? '未填回送日' :
          returnReport && ['待點收', '待查核', '轉問題件'].includes(raw) ? raw :
          documentStates.find(([pattern]) => pattern.test(raw))?.[1] || (returned && !raw ? '已回送' : '');
        if (!status) throw new Error('文件回送原檔有未辨識的回送狀態，請確認欄位。');
        const count = Number(clean(get('docCount')) || '1');
        if (!Number.isSafeInteger(count) || count < 0 || count > 100000) throw new Error('文件回送原檔的件數格式不正確。');
        const detail = returnReport ? [
          returned && '回送 ' + returned,
          get('docDecision') && redact(get('docDecision'), 45),
          get('docAudit') && '查核 ' + redact(get('docAudit'), 26)
        ].filter(Boolean).join(' · ') : '';
        rows.push({ store, date, item, detail, status, count, sourceCase: clean(get('docReference')) });
      }
    }
  }
  if (!matched) throw new Error('找不到報表必要欄位，請選擇原始工作簿。');
  if (!rows.length) {
    const months = [...outsideMonths].sort().join('、');
    throw new Error(months ? `這份原檔有 ${months} 的資料，沒有 ${month} 明細。` : inScope ? '九店有資料列，但沒有可用明細，請核對原欄位。' : '原檔沒有符合北一二B九店的資料列。');
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || STORES.indexOf(a.store) - STORES.indexOf(b.store));
}

export async function prepareDocumentRows(rows) {
  const identities = rows.map(row => row.sourceCase
    ? JSON.stringify(['north12b-document', row.store, row.date, row.item, row.sourceCase])
    : null);
  const counts = new Map();
  identities.forEach(key => counts.set(key, (counts.get(key) || 0) + 1));
  const encoder = new TextEncoder();
  const caseKeys = await Promise.all(identities.map(async key => {
    if (!key || counts.get(key) !== 1) return null;
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(key));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }));
  return { rows: rows.map(({ sourceCase, ...row }) => row), caseKeys };
}

export function documentRowKey(report, index) {
  return report.caseKeys?.[index] || report.version + ':' + index;
}
