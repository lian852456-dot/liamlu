(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./offline-html.js'):root.OfflineHtml);
  if(node)module.exports=api;
  else root.ReadonlyReportLayout=api;
})(globalThis,function(H){
  'use strict';
  const e=H.escape;
  const css=`
    :root{color-scheme:light;--ink:#172635;--muted:#495b6c;--line:#dae2ea;--tint:#f1f5f8;--accent:#9e370e;--orange:#e65e20;
      font:16px/1.55 "Microsoft YaHei","Microsoft JhengHei","Noto Sans CJK TC",system-ui,sans-serif;color:var(--ink);background:#fff;font-variant-numeric:tabular-nums}
    *{box-sizing:border-box}body{margin:0}[hidden]{display:none!important}
    main{max-width:1320px;margin:auto;padding:clamp(14px,3.5vw,44px)}
    h1,h2,h3,p,dl,dd{margin:0}h1,h2,h3,summary{font-weight:750;line-height:1.3}
    h1{font-size:clamp(2rem,5vw,3rem);letter-spacing:-.035em}h2{font-size:1.35rem}h3{font-size:1.05rem}
    p{color:var(--muted);overflow-wrap:anywhere}h2+p,h3+p,p+p{margin-top:8px}
    .report-header{border-top:5px solid var(--orange);padding:20px 0 16px;border-bottom:1px solid var(--line)}
    .eyeline{color:var(--accent);font-size:.92rem;font-weight:700;margin-bottom:6px}
    .report-meta,.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,155px),1fr));gap:10px;margin-top:16px}
    .report-meta{grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))}
    .report-source{margin-bottom:0}.report-source .report-meta{margin-top:10px}
    .report-meta div,.metric{min-width:0;padding:10px 13px;border-radius:9px;background:var(--tint)}
    dt,.metric small{color:var(--muted);font-size:.88rem;font-weight:650}dd{font-weight:750;overflow-wrap:anywhere}
    .metric{background:white;border:1px solid var(--line);border-top:3px solid var(--orange)}
    .metric small,.metric strong{display:block}.metric strong{font-size:clamp(1.28rem,2.7vw,1.85rem);line-height:1.2;margin:4px 0;overflow-wrap:anywhere}
    .metric>span{margin-top:4px}
    .award-priority-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:10px;margin-bottom:14px}
    .award-priority-card{padding:10px 13px;border:1px solid #ead5c6;border-radius:9px;background:#fff8f2;overflow-wrap:anywhere}
    .award-estimate{color:#166534;font-weight:750}
    nav{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
    nav a{border:1px solid var(--line);border-radius:7px;padding:6px 10px;color:#234b65;text-decoration:none;font-weight:700}
    nav a:hover{background:var(--tint);text-decoration:underline}a:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid #8d3a16;outline-offset:3px}
    .search{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-top:16px}
    .search label{font-weight:700}.search input{font:inherit;padding:7px 10px;max-width:100%;width:270px;border:1px solid #9baebd;border-radius:7px}
    .search p,.report-footer,.note{font-size:.9rem}
    main>section{margin-top:24px;padding-top:16px;border-top:1px solid var(--line);scroll-margin-top:10px}
    main>section:first-of-type{border-top:0;margin-top:12px}
    details{margin:10px 0;padding:10px 13px;border:1px solid var(--line);border-radius:9px}
    details details{background:#fff}summary{cursor:pointer;color:#234b65}details[open]>summary{margin-bottom:9px}
    .scroll{margin:10px 0;overflow:auto;border:1px solid var(--line);border-radius:9px}
    table{width:100%;border-collapse:collapse;font-size:.94rem}
    td,th{padding:8px 10px;text-align:right;vertical-align:middle;border-bottom:1px solid #e4ebf0;overflow-wrap:anywhere}
    th{background:#eaf0f5;color:#253e51;font-size:.89rem}td:first-child,th:first-child,.text-col{text-align:left}
    td:first-child{font-weight:750}tbody tr:nth-child(even){background:#f7f9fb}tr:last-child td{border-bottom:0}
    td small{display:block;color:var(--muted);font-size:.81rem;font-weight:600}
    td .gta6-detail{margin:3px 0 0;padding:0;border:0}
    .gta6-detail>summary{display:flex;justify-content:flex-end;align-items:center;gap:6px;font-size:.82rem}
    .gta6-detail>summary:focus-visible{outline-offset:2px}
    .gta6-breakdown{display:flex;flex-wrap:wrap;gap:0 8px;justify-content:flex-end}
    .gta6-breakdown small{white-space:nowrap}
    .metric .gta6-breakdown{justify-content:flex-start}
    .good,.bad,.middle,.neutral,.on,.behind{display:inline-block;border-radius:5px;padding:2px 6px;font-size:.84rem;font-weight:750}
    .good,.on{color:#126041;background:#e2f4e9}.bad,.behind{color:#923416;background:#fff0e7}.middle,.neutral{color:#40566a;background:#edf2f6}
    .report-footer{margin-top:22px;border-top:1px solid var(--line);padding-top:12px}
    @media screen and (max-width:720px){
      .report-meta,.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
      .scroll{border:0;overflow:visible}
      table,tbody{display:block}thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
      tbody tr,tbody tr:nth-child(even){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 14px;
        padding:10px 12px;margin:0 0 8px;border:1px solid var(--line);border-radius:8px;background:white}
      td{display:block;padding:0;border:0;text-align:left}
      td[data-label]::before{content:attr(data-label);display:block;color:var(--muted);font-size:.76rem;font-weight:650}
      td:first-child,.text-wide{grid-column:1/-1}
      td:first-child{padding-bottom:5px;border-bottom:1px solid var(--line);font-size:1rem}
      td:first-child::before{display:none}
      td:has(.gta6-detail){grid-column:1/-1}
      .gta6-breakdown,.gta6-detail>summary{justify-content:flex-start}
    }
    @media screen and (max-width:350px){.report-meta{grid-template-columns:1fr}}
    @media print{
      @page{size:A4 landscape;margin:12mm}
      :root{font-size:12px}main{padding:0;max-width:none}
      nav,.search{display:none}.scroll{overflow:visible}thead{display:table-header-group}
      tr,.metric{break-inside:avoid}h2,h3,summary{break-after:avoid}
      td,th{padding:4px 6px}
    }`;
  const searchMarkup='<div class="search"><label for="search">搜尋報表</label><input id="search" type="search" placeholder="店點、人員、品項…"><p id="search-status" role="status"></p></div>';
  const searchScript=`
    const search = document.getElementById('search');
    const status = document.getElementById('search-status');
    const tables = [...document.querySelectorAll('main section table')].map(table => ({
      rows: [...table.tBodies].flatMap(body => [...body.rows]),
      context: [table.closest('section')?.querySelector('h2')?.textContent,
        table.closest('details')?.querySelector('summary')?.textContent,
        table.closest('details')?.parentElement.closest('details')?.querySelector('summary')?.textContent].filter(Boolean).join(' '),
      details: [...document.querySelectorAll('details')].filter(detail => detail.contains(table))
    }));
    let openBeforeSearch;
    search.addEventListener('input', () => {
      const query = search.value.trim().toLocaleLowerCase();
      if (query && !openBeforeSearch) {
        openBeforeSearch = new Map([...document.querySelectorAll('main section details')].map(detail => [detail, detail.open]));
      }
      const matches = new Set();
      let count = 0;
      for (const table of tables) {
        for (const row of table.rows) {
          const text = [...row.cells].map(cell => cell.textContent).join(' ');
          const shown = !query || (table.context + ' ' + text).toLocaleLowerCase().includes(query);
          row.hidden = !shown;
          if (query && shown) {
            count++;
            for (const detail of table.details) matches.add(detail);
          }
        }
      }
      if (openBeforeSearch) {
        for (const [detail, wasOpen] of openBeforeSearch) detail.open = query ? matches.has(detail) : wasOpen;
      }
      if (!query) openBeforeSearch = undefined;
      status.textContent = query ? (count ? '找到 ' + count + ' 列資料' : '沒有符合的資料') : '';
    });`;

  function create({title,scope,cutoff,period,metadata=[],links=[],lead='',body,note='',search=true}){
    const fields=items=>items.filter(([,value])=>value).map(([label,value])=>
      '<div><dt>'+e(label)+'</dt><dd>'+e(value)+'</dd></div>').join('');
    const dates=fields([['資料截止',cutoff],['統計區間',period]]);
    const source=fields(metadata);
    const header='<header class="report-header"><p class="eyeline">'+e(scope)+' ｜ 離線唯讀</p><h1>'+e(title)+'</h1>'+
      '<dl class="report-meta">'+dates+'</dl>'+
      (source?'<details class="report-source"><summary>資料來源與範圍</summary><dl class="report-meta">'+source+'</dl></details>':'')+'</header>';
    const nav=links.length?'<nav aria-label="報表目錄">'+links.map(([href,label])=>'<a href="#'+e(href)+'">'+e(label)+'</a>').join('')+'</nav>':'';
    const footer='<footer class="report-footer">'+(note?'<p>'+e(note)+'</p>':'')+
      '<p>台北時間 '+e(new Intl.DateTimeFormat('zh-TW',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Taipei'}).format(new Date()))+
      ' 匯出。檔案保留匯出當下的資料，請妥善保管。</p></footer>';
    return H.create({title:title+'｜'+scope,css,body:'<main>'+header+lead+nav+(search?searchMarkup:'')+body+footer+'</main>',script:search?searchScript:''});
  }

  return Object.freeze({create});
});
