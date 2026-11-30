import './offline-html.js?v=20261105-1';
import './readonly-report-layout.js?v=20261130-report-export';

export function section(label, collapsible = false, id = '') {
  const container = document.createElement(collapsible ? 'details' : 'section');
  const heading = document.createElement(collapsible ? 'summary' : 'h2');
  heading.textContent = label;
  container.append(heading);
  if (id) container.id = id;
  return container;
}

export function table(headers) {
  const wrapper = document.createElement('div');
  wrapper.className = 'scroll';
  const grid = document.createElement('table');
  wrapper.append(grid);
  const heading = grid.createTHead().insertRow();
  for (const label of headers) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    heading.append(th);
  }
  return {wrapper, body: grid.createTBody()};
}

export function downloadReadonly({title, scope, period, cutoff, sections, lead, metadata}) {
  const links = sections.filter(part => part.id).map(part => [part.id, part.firstElementChild.textContent]);
  for (const part of sections) {
    for (const grid of part.querySelectorAll('table')) {
      grid.setAttribute('role','table');
      const headers = [...grid.tHead.rows[0].cells].map(cell => cell.textContent);
      for (const group of [grid.tHead, ...grid.tBodies]) {
        group.setAttribute('role','rowgroup');
        for (const row of group.rows) {
          row.setAttribute('role','row');
          for (const cell of row.cells) {
            cell.setAttribute('role',cell.tagName === 'TH' ? 'columnheader' : 'cell');
            if (cell.tagName === 'TD') cell.dataset.label = headers[cell.cellIndex];
          }
        }
      }
    }
  }
  const html = globalThis.ReadonlyReportLayout.create({
    title,scope:'北一二B '+scope,cutoff,period,metadata,links,lead:lead?.outerHTML,
    body:sections.map(part => part.outerHTML).join('')
  });
  globalThis.OfflineHtml.download(html,'北一二B_'+title+'_'+scope+'_唯讀版_'+cutoff.replaceAll('-','')+'.html');
}
