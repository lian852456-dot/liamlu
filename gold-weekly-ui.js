(function(){
  'use strict';
  const $=id=>document.getElementById(id), core=North12BGoldWeekly;
  let lastLedger=null,index=null,activeWeek='';
  const signed=n=>n>0?'+'+n.toLocaleString('zh-TW'):n.toLocaleString('zh-TW');
  function node(tag,value,cls){const el=document.createElement(tag);if(value!=null)el.textContent=value;if(cls)el.className=cls;return el;}
  function matches(row){const store=$('viewerStore').value, person=$('viewerEmployee').value;return (!store||row.store===store)&&(!person||JSON.stringify([row.store,row.alias])===person);}
  function render(){
    if(!index)return;
    const month=$('weeklyManagementMonth').value, rows=index.entries.filter(row=>row.month===month&&matches(row)), weeks=['W1','W2','W3','W4'];
    if(index.entries.some(row=>row.month===month&&row.week==='W5'))weeks.push('W5');
    if(!weeks.includes(activeWeek))activeWeek='';
    const grid=$('weeklyManagementCards');grid.replaceChildren();
    for(const week of weeks){
      const subset=rows.filter(row=>row.week===week), sum=core.summarize(subset);
      const btn=node('button',null,'weekly-card');btn.type='button';btn.dataset.week=week;btn.setAttribute('aria-expanded',String(activeWeek===week));btn.setAttribute('aria-controls','weeklyManagementDetail');
      const head=node('span',null,'weekly-card-head');head.append(node('strong',week),node('span',activeWeek===week?'−':'+','weekly-indicator'));
      btn.append(head,node('span',sum.count?sum.count+' 筆已確認紀錄':'尚無明確紀錄','weekly-card-status'));
      if(sum.knownCount)btn.append(node('strong',signed(sum.total)+(sum.knownCount<sum.count?'（部分）':''),sum.total<0?'down':'up'));
      else if(sum.count)btn.append(node('span','金額未拆列','weekly-card-status'));
      btn.addEventListener('click',()=>{activeWeek=activeWeek===week?'':week;render();grid.querySelector('[data-week="'+week+'"]')?.focus();});
      grid.append(btn);
    }
    const detail=$('weeklyManagementDetail');detail.replaceChildren();detail.hidden=!activeWeek;
    if(!activeWeek)return;
    const subset=rows.filter(row=>row.week===activeWeek), sum=core.summarize(subset);
    detail.append(node('h4',month+' '+activeWeek+' 管理辦法結算'));
    if(!subset.length){detail.append(node('p','目前篩選尚無明確標記為此週管理辦法的日結紀錄；不代表零扣牌或已完成結算。','weekly-empty'));return;}
    detail.append(node('p',sum.count+' 筆紀錄'+(sum.knownCount?'｜明列金額合計 '+signed(sum.total)+' 枚':'')+(sum.knownCount<sum.count?'｜'+(sum.count-sum.knownCount)+' 筆金額未拆列':'')+'｜僅供查詢，不再加扣牌。','weekly-detail-meta'));
    const scroll=node('div',null,'table-scroll'),table=node('table'),thead=node('thead'),tr=node('tr'),tbody=node('tbody');
    const labels=['入帳日期','店點','同仁','週管理增減','核定紀錄'];
    for(const label of labels)tr.append(node('th',label));
    thead.append(tr);table.append(thead);
    for(const row of subset){
      const line=node('tr');[row.date,row.store,row.alias,row.amount===null?'未拆列':signed(row.amount),row.note].forEach((value,i)=>{const td=node('td',value,i===3?'number '+(row.amount===null?'neutral':row.amount<0?'down':'up'):i===4?'reason-cell':'');td.dataset.label=labels[i];line.append(td);});tbody.append(line);
    }
    table.append(tbody);scroll.append(table);detail.append(scroll);
  }
  window.renderGoldWeekly=function(ledger){
    if(ledger!==lastLedger){lastLedger=ledger;index=core.extract(ledger);const select=$('weeklyManagementMonth'),previous=select.value;select.replaceChildren();for(const month of index.months){const opt=node('option',month.slice(0,4)+' 年 '+Number(month.slice(5))+' 月');opt.value=month;select.append(opt);}select.value=index.months.includes(previous)?previous:index.months[0]||'';}
    render();
  };
  $('weeklyManagementMonth').addEventListener('change',()=>{activeWeek='';render();});
})();
