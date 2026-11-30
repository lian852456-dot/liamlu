(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./offline-html.js'):root.OfflineHtml,node?require('./kpi-battle-controller.js'):root.KpiBattleController);
  if(node)module.exports=api;
  if(root)root.BattleHtmlExport=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(H,K){
  'use strict';
  const e=H.escape,n=K.formatNumber,pct=K.formatPercent,money=K.formatMoney;
  const value=v=>v==null||v===''?'尚未有資料':n(v);
  const table=(headers,rows)=>'<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th>'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+e(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const source=d=>table(['戰報日期','發布日期','資料截止','來源檔','統計區間'],[[d.report_date||'未提供',d.report_run_date||d.report_date||'未提供',d.data_as_of_date||d.source_as_of_date||'未提供',d.source_file||'未提供',d.source_date_range||'未提供']]);
  const css='*{box-sizing:border-box}body{margin:0;background:#f5f6f8;color:#182333;font:16px/1.65 system-ui,"Microsoft JhengHei",sans-serif}main{max-width:1440px;margin:auto;padding:24px}h1{border-left:5px solid #ff6900;padding-left:16px}section,details{background:white;padding:20px;border:1px solid #dce3ea;border-radius:12px;margin:20px 0}h2{margin-top:0}.scroll{overflow:auto}table{border-collapse:collapse;width:100%}td,th{text-align:left;vertical-align:top;padding:10px;border-bottom:1px solid #dce3ea;white-space:nowrap}input{font:inherit;padding:8px;max-width:100%}[hidden]{display:none!important}@media(max-width:600px){main{padding:12px}section{padding:12px}}@media print{label,input{display:none}main{max-width:none;padding:0}.scroll{overflow:visible}table{font-size:10px}td,th{white-space:normal;padding:5px}}';
  function document(title,data,body){
    return H.create({title,css,body:'<main><h1>'+e(title)+'</h1><p>已授權資料的離線唯讀快照｜匯出 '+e(new Date().toISOString())+'。不會自動更新；持有此檔即可查看，請妥善保管。</p>'+source(data)+'<label>搜尋店點／人員／機款 <input id="search" type="search"></label>'+body+'</main>',script:'const q=document.getElementById("search"),rows=[...document.querySelectorAll("section tbody tr")];q.addEventListener("input",()=>{for(const r of rows)r.hidden=!r.textContent.toLocaleLowerCase().includes(q.value.toLocaleLowerCase());});'});
  }
  const kpiCss = `
    * { box-sizing: border-box; }
    :root { color-scheme: light; --ink: #202939; --muted: #516074; --line: #d8e0e9; --accent: #b5410c; --soft: #fff5eb; }
    body { margin: 0; background: #fff; color: var(--ink); font: 16px/1.5 "Microsoft YaHei", "Microsoft JhengHei", "Noto Sans TC", system-ui, sans-serif; }
    main { max-width: 1280px; margin: auto; padding: 32px 32px 48px; }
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
  function buildKpi(data) {
    if (!data?.aggregate || !Array.isArray(data.stores) || !data.stores.length || !Array.isArray(data.personal)) throw Error('KPI 來源尚未核對');
    const district = { ...data.aggregate, store: '北一二B整體' };
    const stores = [district, ...[...data.stores].sort(byRate('overall_kpi'))];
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
    const groups = K.kpiBattleDetailGroups(keys).filter(group => group.keys.length);
    const detailRows = stores.flatMap((row, index) => groups.flatMap(group => group.keys.map(key => {
      const metric = row.metrics?.[key];
      return kpiRow(e(key), [num(metric?.target), num(metric?.actual), rateCell(metric?.rate), dailyTarget(row.daily_targets?.[key]),
        num(metric?.daily_gap), rate(metric?.dod)], ` data-store="${index}" data-group="${group.id}"${index ? ' hidden' : ''}`);
    })));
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
      <dl class="summary" aria-label="全區摘要">${cards.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
      <nav aria-label="報表章節"><a href="#stores">門市總覽</a><a href="#core">核心指標</a><a href="#store-details">門市明細</a><a href="#personal">個人績效</a><a href="#source">資料與口徑</a></nav>
      <div class="overview">
        <section id="stores"><div class="section-head"><h2>門市 KPI 總覽</h2></div>
          ${kpiTable('門市 KPI 總覽', ['門市', 'KPI 達成率', '公司排名', '附掛得分', '保險搭售'], storeRows, 'store-table')}
          <p class="note rule">依 KPI 達成率排序。百分點與名次變動均比較前一報表日。</p>
        </section>
        <section id="core"><div class="section-head"><h2>核心指標比較</h2></div>
          ${kpiTable('核心指標比較', ['門市', ...coreMetrics.map(([label]) => label)], coreRows, 'core-table')}
          <p class="note rule">顯示各項目在報表截止日的進度達成率。</p>
        </section>
      </div>
      <section id="store-details"><div class="section-head"><h2>門市 KPI 明細</h2></div>
        <div class="filters"><label>門市<select id="detail-store">${storeOptions.join('')}</select></label>
        <label>項目分類<select id="detail-group"><option value="">全部項目</option>${groups.map(group => `<option value="${group.id}">${group.label}</option>`).join('')}</select></label></div>
        ${kpiTable('門市 KPI 明細', ['項目', '月目標', '月累計實績', '進度達成率', '日目標（不打折）', '進度差', '較前日變動'], detailRows)}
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
  function buildAwards(data){
    if(!data?.supervisor||!data.overall||!Array.isArray(data.stores)||!data.stores.length)throw Error('台獎來源尚未核對');
    const units=[data.overall,...data.stores];
    const award=r=>[money(r.actual_total),money(r.projected),value(r.rank),r.award??'尚未有資料'];
    const eligibleKnown=data.stores.every(r=>r.award&&['Y','N'].includes(r.award.award)),eligible=data.stores.filter(r=>r.award?.award==='Y').length;
    let body='<section><h2>台獎摘要</h2>'+table(['重點機款','店點及整體列數','有領獎店','未領獎店'],[[value(data.phone_items),value(data.store_rows),eligibleKnown?value(eligible):'尚未有資料',eligibleKnown?value(data.stores.length-eligible):'尚未有資料']])+'</section><section><h2>督導區台獎</h2>'+table(['實際獎金','推估獎金','排名','領獎資格'],[award(data.supervisor)])+'</section><section><h2>區／店獎金</h2>'+table(['店點','實際獎金','推估獎金','排名','領獎資格'],units.map(r=>[r.store,...award(r.award||{})]))+'</section>';
    for(const [i,r] of units.entries()){
      if(!Array.isArray(r.items))throw Error('台獎機款明細尚未核對');
      const district=i===0;
      body+='<section><h2>'+e(r.store)+'｜'+(district?'督導80%／100%':'店長50%／100%')+'</h2>'+table(['機款','實際','目標','達成率','差異','門檻目標',district?'80%獎金':'50%獎金','100%獎金'],r.items.map(m=>[m.display_name,value(m.actual),value(m.target),pct(m.rate),value(m.difference??m.gap),value(m.threshold_target),money(district?m.district_reward_80:m.store_reward_50),money(district?m.district_reward_100:m.store_reward_100)]))+'<h3>原前三優先機款</h3>'+table(['機款','實際','目標','達成率','差異','增加獎金','下一獎階'],(r.priorities||[]).map(m=>[m.display_name,value(m.actual),value(m.target),pct(m.rate),value(m.difference??m.gap),money(m.incremental_award),m.next_label||'—']))+'</section>';
    }
    return document('台獎｜北一二B',data,body);
  }
  return Object.freeze({buildKpi,buildAwards});
});
