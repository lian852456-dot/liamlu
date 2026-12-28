(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.DepartmentScoreVersion=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const text=value=>String(value??'').trim();
  // This label describes the saved source, not an inference from its score or layout.
  function sourceVersionLabel(sourceName) {
    const name=text(sourceName), initial=/初版|preliminary|draft/i.test(name), final=/final|正式版|公告版/i.test(name);
    return initial&&final?'版本待核':initial?'初版':final?'Final':'版本待核';
  }
  function recentSourceVersions(slots, throughMonth, count=3) {
    if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(throughMonth))return [];
    const [y,m]=throughMonth.split('-').map(Number);
    return Array.from({length:count},(_,i)=>{
      const monthKey=new Date(Date.UTC(y,m-count+i,1)).toISOString().slice(0,7);
      const slot=slots.find(s=>s.month?.monthKey===monthKey&&s.month.available!==false);
      return {monthKey,label:slot?sourceVersionLabel(slot.active?.sourceName):'未上傳',sourceName:slot?.active?.sourceName||''};
    });
  }
  // Targeted recovery for company files with stale/malformed MAIL labels.
  // Only a uniquely dated primary totals sheet, independently matching the
  // service sheet and original filename, can rescue the two known defects.
  function parseUpload(Core,workbook,{year='',sourceName=''}={}){
    let original;
    try {
      const result=Core.parseWorkbook(workbook,{year});
      const report=Core.monthlyReport(workbook);
      const fileVersion=sourceVersionLabel(sourceName), headingVersion=sourceVersionLabel(report?.heading);
      if(fileVersion!=='版本待核'&&headingVersion!=='版本待核'&&fileVersion!==headingVersion)
        throw new Error('原檔檔名與 MAIL 表頭版本不一致，請核對初版／Final 後再上傳。');
      return result;
    } catch(e){original=e;}
    if(!/MAIL 當期月份與服務查核月份不一致|MAIL 當期成績未明示唯一 Y年月/.test(original.message))throw original;
    const names=workbook.SheetNames, nameMatch=text(sourceName).match(/^Y(\d{2})(0[1-9]|1[0-2])(?=品管課)/i);
    const unique=(label)=>names.filter(n=>text(n)===label);
    const main=unique('店務管理月報 疏失總表'),service=unique('服務查核'),mail=names.filter(n=>text(n).toUpperCase()==='MAIL');
    if(!nameMatch||main.length!==1||service.length!==1||mail.length!==1||names.some(n=>/^(?:(20\d{2})[-/.年])?(\d{1,2})月?$/.test(n)))throw original;
    const expected='20'+nameMatch[1]+'-'+nameMatch[2], m=Number(nameMatch[2]),y=Number('20'+nameMatch[1]);
    if(year&&year!==expected.slice(0,4))throw new Error('資料年度與正式原檔檔名不一致');
    const totals=workbook.Sheets[main[0]],map=Core.mapping(totals),serviceSheet=workbook.Sheets[service[0]];
    const dateLabels=Object.entries(totals).flatMap(([a,c])=>{
      const pos=a.match(/^([A-Z]+)(\d+)$/);if(!pos||Number(pos[2])<map.start+1||Number(pos[2])>map.end+1)return [];
      const d=text(c.v).match(/^截至\s*(\d{1,2})[\/-](\d{1,2})$/);return d?[{cell:a,month:Number(d[1]),day:Number(d[2])}]:[];
    });
    const lastDay=new Date(Date.UTC(y,m,0)).getUTCDate();
    const serviceMonths=Object.entries(serviceSheet).flatMap(([a,c])=>{const v=/^[A-Z]+[12]$/.test(a)&&text(c.v).match(/^(\d{1,2})月平反後分數$/);return v?[Number(v[1])]:[];});
    const csmo=map.metrics.filter(v=>/CSMO/.test(v.header)).map(v=>v.header.match(/(?:^|｜)(\d{1,2})月(?:｜|$)/)?.[1]).filter(Boolean).map(Number);
    if(dateLabels.length<3||dateLabels.some(d=>d.month!==m||d.day!==lastDay)||serviceMonths.length!==1||serviceMonths[0]!==m||!csmo.length||csmo.some(v=>v!==m))throw original;
    const cells=Object.entries(workbook.Sheets[mail[0]]).filter(([a])=>/^[A-Z]+1$/.test(a));
    const defects=cells.filter(([,c])=>/店務缺失總數/.test(text(c.v).replace(/\s/g,'')));
    if(defects.length!==1)throw original;
    const ci=defects[0][0].slice(0,-1).split('').reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1;
    const ms=workbook.Sheets[mail[0]],heading=text(ms[Core.column(ci+1)+'1']?.v).replace(/\s/g,'');
    if(text(ms[Core.column(ci+2)+'1']?.v)!=='排名')throw original;
    const tag='Y'+nameMatch[1]+nameMatch[2];
    const priorDate=new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7),priorTag='Y'+priorDate.slice(2,4)+priorDate.slice(5);
    const oldPattern=new RegExp('^'+priorTag+'(?:初版|Final版|Final|正式版)?店務管理指標成績$','i');
    const typoPattern=new RegExp('^Y'+nameMatch[1]+'0'+nameMatch[2]+'(?:初版|Final版|Final|正式版)?店務管理指標成績$','i');
    if(!oldPattern.test(heading)&&!typoPattern.test(heading))throw original;
    const month=Core.parseMonth(totals,main[0],expected);
    const warning='原 MAIL 成績表頭「'+heading+'」為前月殘留或年月多一個0；已由原檔 '+tag+'、疏失總表 '+dateLabels.length+' 個月底截止欄／CSMO 月份、服務查核 '+m+' 月相互核對。MAIL 與輔助趨勢頁不納入統計。';
    month.warnings.push(warning);
    return {contract:Core.CONTRACT,months:[month],errors:[],referenceNote:warning};
  }
  return {sourceVersionLabel,recentSourceVersions,parseUpload};
});
