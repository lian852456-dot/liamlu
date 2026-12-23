(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.RenewalFeedbackAnalysis=api;
})(globalThis,function(){
  'use strict';
  // Use explicit saved reasons first. For earlier "其他" records, only assign a
  // category when one unambiguous keyword group matches the original cause.
  const categories=[
    ['月租或總費用',/月租|資費|月付|帳單|總費用|電信費|費率/,'先確認可負擔月租與總支出，再提出同需求資費比較。'],
    ['購機預算',/購機|預算|手機太貴|機價|價格太高|手機價格|頭期|空機價/,'比較總購機成本、舊換新折抵及可接受機型。'],
    ['用量或網路需求',/用量|流量|網路|訊號|網速|收訊|吃到飽/,'先確認使用情境、網路需求與用量，再配對適合方案。'],
    ['機型／庫存不符',/機型|庫存|缺貨|顏色|容量|無現貨|等貨/,'確認替代機型、庫存與到貨時間，約定追蹤。'],
    ['續約資格或合約限制',/資格|合約|綁約|違約金|約未到|尚未到期|門號非本人/,'先核對合約及續約資格，安排適合日期回訪。'],
    ['需考慮／等家人決定',/考慮|家人|配偶|老公|老婆|爸媽|父母|討論|商量/,'整理可帶回的方案比較並約定回訪時間。'],
    ['暫無續約意願',/不想續|不續約|無意願|沒意願|暫不續|暫無需求|先不續|不需要/,'確認暫不續約的真正需求與可再接觸時間。'],
    ['已考慮其他業者',/其他業者|中華電信|遠傳|攜碼|跳槽|轉其他/,'了解競品需求，依實際公告比較方案與服務。'],
    ['其他',null,'補充具體阻礙，請店長複核後再歸類。'],
  ];
  const safeText=v=>String(v??'').trim();
  const percent=(n,d)=>d?(n/d*100).toFixed(1)+'%':'—';
  const sequence=(start,end)=>{const days=[];for(let n=Date.parse(start);n<=Date.parse(end);n+=86400000)days.push(new Date(n).toISOString().slice(0,10));return days;};
  function unpack(row){
    if(typeof row.note==='string'&&row.note.startsWith('R2:')){
      try{
        const a=JSON.parse(row.note.slice(3));
        if(Array.isArray(a)&&a.length===8&&a.every(v=>typeof v==='string'))
          return {cause:a[6],staff:a[7],trade:a[4],type:a[3],legacy:false};
      }catch{}
    }
    return {cause:row.note||'',staff:'',trade:'',type:'',legacy:true};
  }
  function classify(row,detail){
    if(categories.some(([name])=>name!=='其他'&&name===row.reason))return [row.reason,'原回填分類'];
    const matches=categories.filter(([,pattern])=>pattern?.test(detail.cause));
    return matches.length===1?[matches[0][0],'文字規則推估']:['其他','待確認分類'];
  }
  function build(source,day){
    if(!source||source.localOnly||!Array.isArray(source.stores)||!Array.isArray(source.batches)||
      !/^20\d{2}-\d{2}-\d{2}$/.test(day)||source.day.slice(0,7)!==day.slice(0,7))throw Error('ANALYSIS_SOURCE_INVALID');
    const start=day.slice(0,7)+'-01';
    const stores=source.stores.filter(s=>!source.store||s.code===source.store);
    if(!stores.length)throw Error('ANALYSIS_SCOPE_INVALID');
    const names=new Map(stores.map(s=>[s.code,s.name]));
    const records=source.batches.filter(b=>names.has(b.store)&&b.date>=start&&b.date<=day).flatMap(b=>b.rows.map(row=>{
      const detail=unpack(row),[reason,method]=classify(row,detail);
      return {date:b.date,store:b.store,reason,method,staff:safeText(detail.staff)||'未提供',trade:detail.trade==='Y'?'Y':detail.trade==='N'?'N':'未提供',type:safeText(detail.type)||'未提供'};
    }));
    const count=(rows,key,value)=>rows.filter(r=>r[key]===value).length;
    const total=records.length,estimated=count(records,'method','文字規則推估'),unclassified=count(records,'reason','其他');
    const reasonRows=categories.map(([name,,suggestion])=>[name,count(records,'reason',name),percent(count(records,'reason',name),total),count(records.filter(r=>r.reason===name),'method','文字規則推估'),suggestion]).sort((a,b)=>b[1]-a[1]);
    const groups=(rows,key)=>[...new Set(rows.map(r=>r[key]))].map(v=>[v,count(rows,key,v)]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'zh-TW'));
    const storeRows=stores.map(s=>{
      const rows=records.filter(r=>r.store===s.code);
      const reasons=groups(rows,'reason'),top=reasons[0];
      return [s.name,rows.length,new Set(rows.map(r=>r.date)).size,top?.[0]||'—',top?.[1]||0,count(rows,'reason','其他'),count(rows,'trade','Y'),count(rows,'trade','N'),count(rows,'trade','未提供')];
    });
    const staffRows=stores.flatMap(s=>{
      const rows=records.filter(r=>r.store===s.code);
      return groups(rows,'staff').map(([staff,n])=>{
        const found=rows.filter(r=>r.staff===staff),top=groups(found,'reason')[0];
        return [s.name,staff,n,top?.[0]||'—',top?.[1]||0,count(found,'reason','其他')];
      });
    });
    const dates=sequence(start,day);
    const dateRows=dates.flatMap(d=>stores.map(s=>{
      const rows=records.filter(r=>r.date===d&&r.store===s.code);
      return [d,s.name,rows.length,rows.length?'有回填':'無回填（非缺漏判定）'];
    }));
    const crossRows=stores.flatMap(s=>categories.map(([name])=>[s.name,name,count(records.filter(r=>r.store===s.code),'reason',name)]));
    return {total,scope:source.store?stores[0].name:'全區九店',start,end:day,sheets:[
      ['分析總覽',[['分析範圍',source.store?stores[0].name:'全區九店'],['起日',start],['截止日',day],['資料來源','既有雲端每日未締結原因回填（已讀回）'],['回填筆數',total],['文字規則推估筆數',estimated],['其他／待確認',unclassified],['主要原因',reasonRows.find(r=>r[1]>0)?.[0]||'無回填'],['統計口徑','只計已儲存回填；同日多筆依逐筆造冊計數。不含草稿，非正式締結率或全體未締結件數。'],['分類口徑','保留原回填；僅單一原因關鍵字明確時重分類，標示推估，不改寫原資料。'],['無回填','不能視為零未締結或缺漏。'],['個資','分析不匯出用戶姓氏、末3碼、原始備註或推薦內容。']]],
      ['原因排名',[['未締結原因','筆數','占比','文字規則推估筆數','建議追蹤方向'],...reasonRows]],
      ['門市比較',[['門市','回填筆數','有回填天數','主要原因','主要原因筆數','其他／待確認','舊機回收 Y','舊機回收 N','未提供'],...storeRows]],
      ['門市原因交叉',[['門市','原因','筆數'],...crossRows]],
      ['個人追蹤',[['門市','服務同仁','回填筆數','主要原因','主要原因筆數','其他／待確認'],...staffRows]],
      ['每日回填',[['接待日期','門市','回填筆數','狀態'],...dateRows]],
      ['資格與回收',[['分類','項目','筆數','占比'],...groups(records,'type').map(([k,n])=>['資格類型',k,n,percent(n,total)]),...groups(records,'trade').map(([k,n])=>['舊機回收',k,n,percent(n,total)])]],
    ]};
  }
  function download(source,day,xlsx){
    if(!xlsx?.utils?.book_new||typeof xlsx.writeFile!=='function')throw Error('XLSX_UNAVAILABLE');
    const report=build(source,day),wb=xlsx.utils.book_new();
    for(const [name,rows] of report.sheets){
      const ws=xlsx.utils.aoa_to_sheet(rows);
      ws['!cols']=Array.from({length:Math.max(...rows.map(r=>r.length))},(_,i)=>({wch:Math.min(72,Math.max(12,...rows.map(r=>String(r[i]??'').length*1.7+2)))}));
      xlsx.utils.book_append_sheet(wb,ws,name);
    }
    xlsx.writeFile(wb,'未締結回填分析_'+report.scope+'_'+report.start+'_'+report.end+'.xlsx');
    return report;
  }
  return {build,download};
});
