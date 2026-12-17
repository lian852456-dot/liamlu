(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(
    node?require('./offline-html.js'):root.OfflineHtml,
    node?require('./kpi-battle-controller.js'):root.KpiBattleController,
    node?require('./readonly-report-layout.js'):root.ReadonlyReportLayout,
    node?require('./awards-battle-controller.js'):root.AwardsBattleController
  );
  if(node)module.exports=api;
  if(root)root.BattleHtmlExport=api;
})(globalThis,function(H,K,L,A){
  'use strict';
  const e=H.escape,n=K.formatNumber,pct=K.formatPercent,money=K.formatMoney;
  const kpiCss = `
    * { box-sizing: border-box; }
    :root { color-scheme: light; --ink: #202939; --muted: #516074; --line: #d8e0e9; --accent: #b5410c; --soft: #fff5eb; }
    body { margin: 0; background: #fff; color: var(--ink); font: 16px/1.5 "Microsoft YaHei", "Microsoft JhengHei", "Noto Sans TC", system-ui, sans-serif; }
    main { max-width: 1440px; margin: auto; padding: 24px 20px 48px; }
    h1, h2, p, dl, dd { margin: 0; }
    h1 { font-size: clamp(27px, 4vw, 40px); line-height: 1.2; }
    h2 { font-size: 22px; }
    .report-header { display: flex; align-items: end; justify-content: space-between; flex-wrap: wrap; gap: 12px; border-top: 5px solid #ef6925; padding-top: 20px; }
    .cutoff { color: var(--accent); font-size: 18px; font-weight: 700; }
    .cutoff small { display: block; color: var(--muted); font-size: 13px; }
    .report-notice { margin-top: 8px; }
    .summary { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-top: 20px; }
    .summary > div { border: 1px solid var(--line); border-radius: 10px; padding: 12px 16px; }
    .summary > div:first-child { background: var(--soft); border-color: #ebc8ae; }
    .summary dt { color: var(--muted); font-weight: 700; font-size: 14px; }
    .summary dd { font-size: clamp(21px, 3vw, 30px); font-weight: 800; line-height: 1.22; margin-top: 4px; }
    nav { display: flex; flex-wrap: wrap; gap: 8px 22px; padding: 12px 0; margin-top: 10px; border-bottom: 1px solid var(--line); }
    nav a { color: var(--accent); font-weight: 700; text-underline-offset: 4px; }
    section { margin-top: 24px; }
    .section-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 4px 16px; margin-bottom: 8px; }
    .note, .sub { color: var(--muted); font-size: 13px; }
    .sub { display: block; font-weight: 500; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .scroll { overflow: auto; border: 1px solid var(--line); border-radius: 10px; }
    table { width: 100%; border-spacing: 0; font-variant-numeric: tabular-nums; }
    .detail-table { min-width: 690px; }
    .detail-table .name { min-width: 140px; }
    td, th { padding: 9px 12px; text-align: right; border-bottom: 1px solid #e6ebf0; }
    thead th { background: #edf1f6; color: #34445a; font-size: 14px; white-space: nowrap; }
    td { white-space: nowrap; }
    th:first-child { text-align: left; }
    tbody tr:nth-child(even) { background: #f7f9fc; }
    tbody tr:last-child > * { border-bottom: 0; }
    tr.district { background: var(--soft); font-weight: 700; }
    .name { font-weight: 700; overflow-wrap: anywhere; }
    .good, .bad, .watch, .rate { font-weight: 700; }
    .good { color: #17623d; }
    .bad { color: #aa2b24; }
    .watch { color: #8c490a; }
    .missing { color: var(--muted); }
    .pace { display: block; width: 100%; max-width: 132px; min-width: 36px; height: 4px; margin: 3px 0 0 auto; background: #e3e9ef; border-radius: 4px; }
    .pace span { display: block; height: 100%; background: currentColor; border-radius: inherit; }
    .filters { display: flex; flex-wrap: wrap; align-items: end; gap: 8px 16px; margin: 10px 0; }
    label { display: grid; gap: 3px; color: #34445a; font-weight: 700; font-size: 14px; }
    select, input { min-width: 0; max-width: 100%; padding: 7px 9px; border: 1px solid #8997a9; border-radius: 6px; background: #fff; color: var(--ink); font: inherit; }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .rule { margin-top: 8px; }
    details { margin-top: 12px; }
    summary { cursor: pointer; font-weight: 700; padding: 10px 12px; background: #edf1f6; border-radius: 8px; }
    details .scroll, details dl { margin-top: 8px; }
    .metadata { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(165px, 100%), 1fr)); gap: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 8px; }
    .metadata dt { color: var(--muted); font-size: 13px; }
    .metadata dd { font-weight: 700; overflow-wrap: anywhere; }
    .empty { padding: 12px 0; }
    [hidden] { display: none !important; }
    .compact-summary { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; margin:12px 0; }
    .summary-card { padding:10px; border:1px solid #f1d7c6; border-radius:10px; background:#fffaf6; }
    .sc-label,.sc-val { font-weight:800; } .sc-val { font-size:30px; } .sc-sub { font-size:13px; background:#f1efed; border-radius:5px; padding:2px 4px; }
    .compact-section-heading { display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px; }
    .rank-top,.rank-bottom { display:inline-flex; align-items:center; gap:4px; font-size:12px; border-radius:20px; padding:2px 6px; color:#166534; background:#dcfce7; }
    .rank-bottom { color:#b91c1c; background:#fee2e2; } .rank-icon { width:14px; height:14px; }
    .table-wrap { overflow:auto; border:1px solid var(--line); border-radius:7px; }
    .compact-matrix { min-width:1136px; table-layout:fixed; }
    .compact-matrix th,.compact-matrix td { padding:4px 5px; text-align:center; border-right:1px solid #e2e8f0; font-size:15px; font-weight:750; }
    .compact-matrix th:first-child { width:160px; text-align:left; }
    .compact-matrix thead th { background:#f36500; color:#fff; }
    .compact-matrix .kpi-aq-visitors-heading { width:92px; }
    .compact-matrix .kpi-conversion-heading { width:116px; background:#9a4100; }
    .compact-matrix .compact-district { background:#fff3e9; }
    .compact-matrix small { display:block; font-size:11px; font-weight:500; }
    .kpi-battle-note { color:var(--muted); font-size:13px; margin-block:6px; }
    .warn { color:#925500; } .kpi-attention { background:#fff4da; }
    .insurance-met { color:#166534; background:#edf8f0; } .insurance-low { color:#b91c1c; background:#fff0ee; }
    @media screen and (min-width: 1160px) {
      .overview { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr); gap: 18px; }
      .overview td, .overview th { padding-inline: 8px; }
      .core-table tbody tr { height: 50px; }
    }
    @media (max-width: 700px) {
      main { padding: 16px 12px 32px; }
      .report-header { align-items: start; }
      .cutoff small { display: inline; margin-right: 5px; }
      .summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .compact-summary { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .compact-matrix th:first-child { position:sticky; left:0; }
      .compact-matrix tbody th:first-child { background:#fff; }
      .summary > div:first-child { grid-column: 1 / -1; }
      .summary > div { padding: 9px 12px; }
      h2 { font-size: 19px; }
      td, th { padding: 7px 8px; }
      .store-table, .core-table { font-size: 14px; }
      .store-table td, .store-table th, .core-table td, .core-table th { padding: 7px 4px; }
      .store-table thead th, .core-table thead th { font-size: 12px; white-space: normal; }
      .store-table .sub { font-size: 11px; }
    }
    @media print {
      main { max-width: none; padding: 0; }
      nav, .filters { display: none; }
      .scroll { overflow: visible; }
      table { font-size: 10pt; }
      td, th, thead th { white-space: normal; padding: 4px; }
      tr, .summary { break-inside: avoid; }
      h2, summary { break-after: avoid; }
    }
  `;
  const kpiScript = `
    const store = document.getElementById('detail-store');
    const group = document.getElementById('detail-group');
    const detailRows = Array.from(document.querySelectorAll('#store-details tbody tr'));
    function showStore() {
      let count = 0;
      for (const row of detailRows) {
        row.hidden = row.dataset.store !== store.value || (group.value && row.dataset.group !== group.value);
        if (!row.hidden) count++;
      }
      document.getElementById('no-metrics').hidden = count > 0;
    }
    store.addEventListener('change', showStore);
    group.addEventListener('change', showStore);

    const peopleStore = document.getElementById('people-store');
    const search = document.getElementById('search');
    const people = Array.from(document.querySelectorAll('#people-summary tbody tr'));
    const metricRows = Array.from(document.querySelectorAll('#people-metrics tbody tr'));
    function showPeople() {
      const query = search.value.trim().toLocaleLowerCase();
      const visible = new Set();
      for (const row of people) {
        row.hidden = (peopleStore.value && row.dataset.store !== peopleStore.value) ||
          !row.querySelector('th').textContent.toLocaleLowerCase().includes(query);
        if (!row.hidden) visible.add(row.dataset.person);
      }
      for (const row of metricRows) row.hidden = !visible.has(row.dataset.person);
      document.getElementById('people-count').textContent = '顯示 ' + visible.size + '／' + people.length + ' 人';
      document.getElementById('no-people').hidden = visible.size > 0;
      document.getElementById('no-person-metrics').hidden = metricRows.some(row => !row.hidden);
    }
    peopleStore.addEventListener('change', showPeople);
    search.addEventListener('input', showPeople);
    showStore();
    showPeople();
  `;

  const numeric = val => (typeof val === 'number' || (typeof val === 'string' && val.trim() !== '')) && Number.isFinite(Number(val));
  const quantity = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat('zh-TW', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 2 });
  const num = val => numeric(val) ? quantity.format(Number(val)) : '—';
  const rate = val => numeric(val) ? percent.format(Number(val)) : '—';
  const sum = val => numeric(val) ? money(val) : '—';
  const sub = text => `<small class="sub">${e(text)}</small>`;
  const storeName = row => K.displayStoreName(row.store) || '—';
  const byRate = key => (a, b) => (numeric(b[key]) ? Number(b[key]) : -Infinity) - (numeric(a[key]) ? Number(a[key]) : -Infinity);
  const signed = (val, unit = '') => `${Number(val) > 0 ? '+' : ''}${num(val)}${unit ? ' '+unit : ''}`;
  const change = (val, unit, factor = 1) => numeric(val) ? sub(signed(Number(val) * factor, unit)) : '';
  const rankChange = val => numeric(val) ? sub(Number(val) === 0 ? '持平' : `${Number(val) > 0 ? '升' : '降'} ${num(Math.abs(Number(val)))} 名`) : '';
  const tone = (val, threshold) => !numeric(val) ? 'missing' : Number(val) >= threshold ? 'good' : Number(val) >= threshold * .8 ? 'watch' : 'bad';
  const rateCell = (val, threshold = 1) => `<span class="rate ${tone(val, threshold)}">${rate(val)}</span>`;
  const coreMetrics = [
    ['A999', 'AQ V+D 999 (含)以上'], ['A1399', 'AQ V+D 1399 (含)以上'], ['好速', '好速案銷售點數'],
    ['RT', 'RT上線點數'], ['R999', 'RT V+D 999 (含)以上'], ['R1399', 'RT V+D 1399 (含)以上'],
  ];
  const targetNotes = {
    missing: '月目標未提供', 'invalid-target': '月目標無效', 'invalid-month': '來源月份／天數待確認',
    'not-applicable': '不適用', 'no-target': '來源月目標為 0', partial: '部分合計',
  };
  function dailyTarget(target) {
    if (!target) return '—';
    const coverage = target.total ? `${num(target.known)}／${num(target.total)} 店${target.noTarget ? `，${num(target.noTarget)} 店月目標為 0` : ''}` : '';
    const detail = [targetNotes[target.status], coverage].filter(Boolean).join('｜');
    return num(target.value) + (numeric(target.value) ? ` ${e(target.unit)}` : '') + (detail ? sub(detail) : '');
  }
  function kpiTable(label, headers, rows, className = '') {
    return `<div class="scroll" tabindex="0" role="region" aria-label="${e(label)}"><table class="${className}">
      <thead><tr>${headers.map(h => `<th scope="col">${e(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }
  function kpiRow(name, cells, attributes = '') {
    return `<tr${attributes}><th scope="row" class="name">${name}</th>${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`;
  }
  function buildKpi(data, {overview='',store='',group=''} = {}) {
    if (!data?.aggregate || !Array.isArray(data.stores) || !data.stores.length || !Array.isArray(data.personal)) throw Error('KPI 來源尚未核對');
    const district = { ...data.aggregate, store: '北一二B整體' };
    const stores = [district, ...(overview ? data.stores : [...data.stores].sort(byRate('overall_kpi')))];
    const selectedStore = Math.max(0, stores.findIndex(row => row.store === store));
    const people = [...data.personal].sort(byRate('overall_rate'));
    const known = data.stores.filter(row => numeric(row.overall_kpi));
    const below = known.filter(row => Number(row.overall_kpi) < 1).length;
    const cards = [
      ['全區 KPI 達成率', rateCell(district.overall_kpi) + change(district.overall_kpi_dod, '百分點', 100)],
      ['公司排名', num(district.company_rank) + rankChange(district.company_rank_dod)],
      ['附掛得分', num(district.addon_score) + change(district.addon_score_dod, '分')],
      ['保險搭售率', rateCell(district.insurance_attach_rate, .5)],
      ['KPI 未達 100%', known.length ? `${below}／${known.length} 店${known.length < data.stores.length ? sub(`${data.stores.length - known.length} 店缺值`) : ''}` : '—'],
    ];
    const storeRows = stores.map((row, index) => {
      const progress = numeric(row.overall_kpi) ? `<span class="pace ${tone(row.overall_kpi, 1)}" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, Number(row.overall_kpi) * 100))}%"></span></span>` : '';
      return kpiRow(e(storeName(row)), [
        rateCell(row.overall_kpi) + progress + change(row.overall_kpi_dod, '百分點', 100),
        num(row.company_rank) + rankChange(row.company_rank_dod),
        num(row.addon_score) + change(row.addon_score_dod, '分'), rateCell(row.insurance_attach_rate, .5),
      ], index === 0 ? ' class="district"' : '');
    });
    const coreRows = stores.map((row, index) => kpiRow(e(storeName(row)),
      coreMetrics.map(([, key]) => rateCell(row.metrics?.[key]?.rate)), index === 0 ? ' class="district"' : ''));
    const keys = [...(data.metric_keys || []), ...stores.flatMap(row => Object.keys(row.metrics || {}))];
    const groups = K.kpiBattleDetailGroups(keys).filter(group => group.keys.length || (overview && group.id === 'addon'));
    const detailRows = stores.flatMap((row, index) => groups.flatMap(group => {
      const attrs = ` data-store="${index}" data-group="${group.id}"${index !== selectedStore ? ' hidden' : ''}`;
      const rows = group.keys.map(key => {
      const metric = row.metrics?.[key];
      return kpiRow(e(key), [num(metric?.target), num(metric?.actual), rateCell(metric?.rate), dailyTarget(row.daily_targets?.[key]),
        num(metric?.daily_gap), rate(metric?.dod)], attrs);
      });
      if(overview && group.id === 'addon') rows.push(
        kpiRow('附掛得分',['—',num(row.addon_score),'—','—','—','—'],attrs),
        kpiRow('保險搭售率',['—',rate(row.insurance_attach_rate),'—','—','—','—'],attrs));
      return rows;
    }));
    const storeOptions = stores.map((row, index) => `<option value="${index}">${e(storeName(row))}</option>`);
    const storeIndex = new Map(stores.slice(1).map((row, index) => [storeName(row), index + 1]));
    const otherStores = [...new Set(people.map(storeName))].filter(name => !storeIndex.has(name));
    const peopleOptions = [...storeOptions.slice(1), ...otherStores.map((name, index) => {
      const id = stores.length + index;
      storeIndex.set(name, id);
      return `<option value="${id}">${e(name)}</option>`;
    })].join('');
    const personLabel = row => e(row.name || '—') + sub(storeName(row));
    const peopleRows = people.map((row, index) => kpiRow(personLabel(row), [
      e(row.role || row.category || '—'), rateCell(row.overall_rate) + change(row.overall_rate_dod, '百分點', 100),
      num(row.rank) + rankChange(row.rank_dod), rateCell(row.insurance_attach_rate, .5),
      sum(row.phone_award_actual), sum(row.phone_award_projected), num(row.phone_award_rank),
      e(row.phone_award_eligible === 'Y' ? '可領獎' : row.phone_award_eligible === 'N' ? '未達資格' : row.phone_award_eligible ?? '—'),
    ], ` data-person="${index}" data-store="${storeIndex.get(storeName(row))}"`));
    const personMetrics = people.flatMap((row, index) => Object.entries(row.metrics || {}).map(([key, metric]) => kpiRow(personLabel(row), [
      e(key), num(metric?.target), num(metric?.actual), rateCell(metric?.rate), num(metric?.daily_gap), rate(metric?.dod),
    ], ` data-person="${index}"`)));
    const dayCount = data.target_month?.days;
    const basis = dayCount ? `${e(data.target_month.month)} 全月 ${num(dayCount)} 天` : '來源月份全月天數';
    const cutoff = data.data_as_of_date || data.source_as_of_date || '—';
    const exportedAt = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
    const metadata = [['戰報日期', data.report_date], ['發布日期', data.report_run_date || data.report_date], ['資料截止日', cutoff],
      ['來源檔', data.source_file], ['統計區間', data.source_date_range], ['匯出時間（台北）', exportedAt]];
    const html = `<main>
      <header class="report-header"><h1>北一二B KPI 戰情</h1><p class="cutoff"><small>資料截止日</small>${e(cutoff)}</p></header>
      <p class="note report-notice">離線唯讀，內容以匯出當下為準。請妥善保管含個績的檔案。</p>
      <nav aria-label="報表章節"><a href="#stores">門市總覽</a>${overview?'':'<a href="#core">核心指標</a>'}<a href="#store-details">門市明細</a><a href="#personal">個人績效</a><a href="#source">資料與口徑</a></nav>
      ${overview || `<dl class="summary" aria-label="全區摘要">${cards.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
      <div class="overview">
        <section id="stores"><div class="section-head"><h2>門市 KPI 總覽</h2></div>
          ${kpiTable('門市 KPI 總覽', ['門市', 'KPI 達成率', '公司排名', '附掛得分', '保險搭售'], storeRows, 'store-table')}
          <p class="note rule">依 KPI 達成率排序。百分點與名次變動均比較前一報表日。</p>
        </section>
        <section id="core"><div class="section-head"><h2>核心指標比較</h2></div>
          ${kpiTable('核心指標比較', ['門市', ...coreMetrics.map(([label]) => label)], coreRows, 'core-table')}
          <p class="note rule">顯示各項目在報表截止日的進度達成率。</p>
        </section>
      </div>`}
      <section id="store-details"><div class="section-head"><h2>門市 KPI 明細</h2></div>
        <div class="filters"><label>門市<select id="detail-store">${storeOptions.map((option,index)=>index===selectedStore?option.replace('<option ','<option selected '):option).join('')}</select></label>
        <label>項目分類<select id="detail-group"><option value="">全部項目</option>${groups.map(entry => `<option value="${entry.id}"${entry.id===group?' selected':''}>${entry.label}</option>`).join('')}</select></label></div>
        ${kpiTable('門市 KPI 明細', ['項目', '月目標', '月累計實績', '進度達成率', '日目標（不打折）', '進度差', '較前日變動'], detailRows, 'detail-table')}
        <p class="note empty" id="no-metrics" role="status" hidden>目前篩選範圍沒有項目。</p>
        <p class="note rule">日目標以月目標除以${basis}後向上取整。全區先逐店進位後加總，目標缺漏時標示部分合計。件數、點數與金額沿用原報表單位。</p>
      </section>
      <section id="personal"><div class="section-head"><h2>個人績效</h2><p class="note" id="people-count" role="status"></p></div>
        <div class="filters"><label>門市<select id="people-store"><option value="">全部門市</option>${peopleOptions}</select></label>
        <label>搜尋姓名或門市<input id="search" type="search" placeholder="輸入報表顯示的姓名或門市"></label></div>
        <div id="people-summary">${kpiTable('個人績效', ['姓名／門市', '職類', 'KPI 達成率', 'KPI 排名', '保險搭售', '台獎實際', '台獎推估', '台獎排名', '領獎資格'], peopleRows)}</div>
        <p class="note empty" id="no-people" role="status" hidden>找不到符合條件的同仁。</p>
        <details id="people-metrics"><summary>展開個人 KPI 指標明細</summary>
          ${kpiTable('個人 KPI 指標明細', ['姓名／門市', '項目', '月目標', '月累計實績', '進度達成率', '進度差', '較前日變動'], personMetrics)}
          <p class="note empty" id="no-person-metrics" role="status" hidden>目前篩選範圍沒有個人指標。</p>
        </details>
      </section>
      <section id="source"><div class="section-head"><h2>資料與口徑</h2></div>
        <dl class="metadata">${metadata.map(([label, value]) => `<div><dt>${label}</dt><dd>${e(value || '—')}</dd></div>`).join('')}</dl>
        <p class="note rule">達成率沿用原報表。KPI 達標門檻為 100%，保險搭售率為 50%。進度差以累計實績減去依截止日換算的應達進度。— 表示缺值、無效值或不適用。</p>
        ${data.supplement_status ? `<p class="note rule">${e(data.supplement_status)}</p>` : ''}
      </section>
    </main>`;
    return H.create({ title: '北一二B KPI 戰情', css: kpiCss, body: html, script: kpiScript });
  }
  const missing='尚未有資料';
  const cell=(text,note='',tone='')=>({text,note,tone});
  const reportRate=v=>cell(pct(v),'',numeric(v)?(Number(v)>=1?'good':'behind'):'');
  const eligibility=v=>v==='Y'?cell('可領獎','','good'):v==='N'?cell('未達資格','','bad'):cell(v||missing);
  const reportChange=(v,unit)=>numeric(v)?(Number(v)>0?'+':'')+n(v)+unit:'';
  const rateChange=v=>numeric(v)?reportChange(Number(v)*100,' 個百分點'):'';
  function table(headers,rows,textColumns=[]) {
    if(!rows.length)return '<p class="note">此區沒有資料。</p>';
    return '<div class="scroll"><table role="table"><thead role="rowgroup"><tr role="row">'+headers.map((h,i)=>
      '<th scope="col" role="columnheader"'+(textColumns.includes(i)?' class="text-col"':'')+'>'+e(h)+'</th>').join('')+
      '</tr></thead><tbody role="rowgroup">'+rows.map(row=>'<tr role="row">'+row.map((v,i)=>{
        const {text,note,tone}=typeof v==='object'&&v!==null?v:cell(v);
        return '<td role="cell" data-label="'+e(headers[i])+'"'+(textColumns.includes(i)?' class="text-col text-wide"':'')+'>'+
          (tone?'<span class="'+e(tone)+'">'+e(text)+'</span>':e(text))+(note?'<small>'+e(note)+'</small>':'')+'</td>';
      }).join('')+'</tr>').join('')+'</tbody></table></div>';
  }

  const tiles=items=>'<dl class="metrics">'+items.map(([label,value,tone])=>
    '<div class="metric"><dt>'+e(label)+'</dt><dd><strong'+(tone?' class="'+e(tone)+'"':'')+'>'+e(value)+'</strong></dd></div>'
  ).join('')+'</dl>';
  const section=(id,title,body)=>'<section id="'+id+'"><h2>'+e(title)+'</h2>'+body+'</section>';
  const detail=(title,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+e(title)+'</summary>'+body+'</details>';
  const paragraph=text=>'<p class="note">'+e(text)+'</p>';
  function reportDocument(title,data,links,body,lead,note,metadata=[],scope='北一二B'){
    return L.create({title,scope,cutoff:data.data_as_of_date||data.source_as_of_date||'未提供',
      period:data.source_date_range||'未提供',metadata:[
        ...metadata,
        ['來源檔',data.source_file||'未提供'],
        ['戰報日期',data.report_date||'未提供'],
        ['發布日期',data.report_run_date||data.report_date||'未提供']
      ],links,body,lead,note});
  }

  function metrics(rows) {
    return table(['店點／人員','指標','實績','目標','達成率','日均差異','較前日'],rows.flatMap(row=>
      Object.entries(row.metrics||{}).map(([key,m])=>[
        row.name?row.name+'｜'+storeName(row):storeName(row),key,n(m?.actual),n(m?.target),reportRate(m?.rate),n(m?.daily_gap),rateChange(m?.dod)||'—'
      ])),[1]);
  }

  function orderedPeople(people) {
    return [...people].sort(byRate('overall_rate'));
  }
  function personalSections(people) {
    const stores=[...new Set(people.map(r=>r.store))];
    const performance=table(['姓名','店點','職類','總達成率','KPI 排名','保險搭售率'],people.map(r=>[
      r.name,storeName(r),r.role||r.category||'—',
      cell(pct(r.overall_rate),rateChange(r.overall_rate_dod),reportRate(r.overall_rate).tone),
      cell(n(r.rank),r.rank==null&&r.district_rank!=null?'區內第 '+r.district_rank+' 名（非公司排名）':reportChange(r.rank_dod,' 名')),pct(r.insurance_attach_rate)
    ]));
    const awards=table(['姓名','店點','實際獎金','推估獎金','台獎排名','領獎資格'],people.map(r=>[
      r.name,storeName(r),money(r.phone_award_actual),money(r.phone_award_projected),n(r.phone_award_rank),eligibility(r.phone_award_eligible)
    ]));
    const details=stores.map(store=>detail(store,metrics(people.filter(r=>r.store===store)),stores.length===1)).join('');
    return section('performance','個績排名',performance)+section('personal-awards','個人台獎',awards)+
      section('personal-metrics','個人全部 KPI 指標',details||paragraph('此範圍沒有個人明細。'));
  }
  const personalLinks=[['performance','個績排名'],['personal-awards','個人台獎'],['personal-metrics','個人 KPI 明細']];
  const kpiNote=data=>data.supplement_status||'缺項沿用來源的尚未有資料狀態。';

  function buildPersonal(data,{store='all',role='all'}={}){
    if(!Array.isArray(data?.personal))throw Error('個績來源尚未核對');
    const people=orderedPeople(K.kpiBattleDistrictPersonalRanks(data.personal).filter(r=>(store==='all'||r.store===store)&&(role==='all'||r.category===role)));
    const filters=[['店點範圍',store==='all'?'全部店點':storeName({store})],['職類篩選',role==='all'?'全部職類':role]];
    const scope=['北一二B',store==='all'?'':filters[0][1],role==='all'?'':role].filter(Boolean).join(' ｜ ');
    const ranked=people.filter(r=>numeric(r.rank)).length;
    return reportDocument('個績排名',data,personalLinks,personalSections(people),
      tiles([['匯出人數',people.length+' 人'],['已有 KPI 排名',ranked+' 人']]),
      '姓名沿用來源遮罩。'+kpiNote(data),filters,scope);
  }

  function buildAwards(data,{store,basis='actual',rankingType='stores'}={}){
    if(!data?.supervisor||!data.overall||!Array.isArray(data.stores)||!data.stores.length)throw Error('台獎來源尚未核對');
    const units=[data.overall,...data.stores];
    const selected=units.find(row=>row.store===store)||units[0];
    const unitName=row=>row===data.overall&&!row.store?'北一二B整體':storeName(row);
    const award=r=>[money(r.actual_total),money(r.projected),n(r.rank),eligibility(r.award)];
    const [actual,projected,rank,status]=award(data.supervisor);
    const eligible=data.stores.filter(r=>r.award?.award==='Y').length;
    const eligibleKnown=data.stores.every(r=>['Y','N'].includes(r.award?.award));
    const lead=tiles([['督導區實際獎金',actual],['督導區推估獎金',projected],['督導區排名',rank],['是否領獎',status.text,status.tone],
      ['有領獎店',n(eligibleKnown?eligible:null),'good'],['未領獎店',n(eligibleKnown?data.stores.length-eligible:null),'bad']]);
    const storeAward=section('store-awards','區／店獎金',
      paragraph('重點機款 '+n(data.phone_items)+' 項｜店點及整體 '+n(data.store_rows)+' 列｜有領獎店 '+n(eligibleKnown?eligible:null)+
        '｜未領獎店 '+n(eligibleKnown?data.stores.length-eligible:null))+
      table(['店點','實際獎金','推估獎金','排名','領獎資格'],units.map(r=>[unitName(r),...award(r.award||{})])));
    const priorityLists=new Map(units.map(r=>[r,A.novemberPriorities(data,r)]));
    const difference=m=>{
      const diff=A.awardDifference(m);
      return Number.isFinite(diff)?cell((diff>0?'+':'')+n(diff),'',diff<0?'bad':'good'):cell(missing);
    };
    const gapText=value=>value===null?'待確認':value===0?'已達標':n(value)+' 台';
    const priorities=units.map((r,i)=>{
      const threshold=i===0?'80%':'50%';
      const rows=A.awardGaps(r);
      const gaps=rows.filter(row=>row.first!==0||row.full!==0);
      const waiting=rows.filter(row=>row.first===null||row.full===null).length;
      const priority=priorityLists.get(r);
      return detail(unitName(r),
        (priority?.length?'<div class="award-priority-grid">'+priority.map((item,index)=>
          '<article class="award-priority-card"><small>順位 '+(index+1)+'</small><br>'+A.priorityText(item)+'</article>'
        ).join('')+'</div>':paragraph(priority?'目前沒有符合優先順位的機款':'當月優先清單或規則尚待核對'))+
        '<h3>未達標機款</h3>'+paragraph(threshold+' 門檻未達 '+rows.filter(row=>row.first>0).length+' 款｜100% 門檻未達 '+
          rows.filter(row=>row.full>0).length+' 款'+(waiting?'｜待確認 '+waiting+' 款':''))+
        (gaps.length?table(['機款','實際台數',threshold+' 門檻','距 '+threshold+' 還差','距 100% 還差'],gaps.map(row=>[
          row.item.display_name,n(row.actual),n(row.firstGoal),gapText(row.first),cell(gapText(row.full),'門檻 '+n(row.goal))
        ]),[0]):paragraph('所有機款已達 100% 門檻。')),r===selected);
    }).join('');
    const storePriorities=section('store-priorities','九店優先順位',table(['門市','第一順位','第二順位','第三順位'],data.stores.map(r=>[
      storeName(r),...[0,1,2].map(i=>{
        const item=priorityLists.get(r)?.[i];
        return item?cell(item.display_name,[item.next_label,numeric(item.units_needed)?'差 '+n(item.units_needed)+' 台':'',
          numeric(item.incremental_award)?'預估 +'+money(item.incremental_award):'預估待確認'].filter(Boolean).join(' · ')):cell('—');
      })
    ]),[1,2,3]));
    const rankingTable=(rows,people)=>table(['區內名次',people?'同仁':'門市','獎金','追平前一名還差'],rows.map(row=>[
      n(row.rank),people?cell(row.name,storeName(row)):storeName(row),money(row.amount),row.rank===1?'目前領先':money(row.gap)
    ]),[1]);
    const rankings=section('award-ranking','區內獎金排名',[
      ['actual','實際獎金'],['projected','推估獎金']
    ].map(([key,label])=>{
      const people=data.viewer?.rankings?.[key];
      const masked=Array.isArray(people)&&people.length&&people.every(row=>/^[^\s*＊○][*＊○]{1,3}[^\s*＊○]?$/.test(row.name||''));
      return detail(label,detail('門市排名',rankingTable(A.awardRankRows(data.stores,key),false),rankingType!=='people'||!masked)+
        (masked?detail('同仁排名',rankingTable(people,true),rankingType==='people'):''),basis===key);
    }).join(''));
    const models=units.map((r,i)=>{
      if(!Array.isArray(r.items))throw Error('台獎機款明細尚未核對');
      const district=i===0;
      return detail(unitName(r)+'｜'+(district?'督導 80%／100%':'店長 50%／100%'),
        table(['機款','實際','目標','達成率','差異','門檻目標',district?'80% 獎金':'50% 獎金','100% 獎金'],r.items.map(m=>[
          m.display_name,n(m.actual),n(m.target),reportRate(m.rate),difference(m),n(m.threshold_target),
          money(district?m.district_reward_80:m.store_reward_50),money(district?m.district_reward_100:m.store_reward_100)
        ])),r===selected);
    }).join('');
    const links=[['priorities','優先追蹤機款'],['store-priorities','九店優先順位'],['award-ranking','區內獎金排名'],['store-awards','區／店獎金'],['models','全部機款']];
    const body=section('priorities','優先追蹤機款',priorities)+storePriorities+rankings+storeAward+section('models','全部機款明細',models);
    return reportDocument('台獎戰情',data,links,body,lead);
  }
  return Object.freeze({buildKpi,buildPersonal,buildAwards});
});
