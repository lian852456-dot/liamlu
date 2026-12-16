/* Read-only weekly management notes extracted from the confirmed public daily ledger.
   Only explicitly labeled management settlement clauses are recognized. No balance is changed. */
var North12BGoldWeekly = (function () {
  'use strict';
  const tag = '(?:(20\\d{2})年\\s*)?(1[0-2]|[1-9])\\s*月\\s*W([1-5])\\s*(週管理保險|保險管理辦法|管理保險|週管理辦法|管理辦法)';
  const direct = new RegExp('^'+tag+'\\s*[：:]?\\s*([+＋−－-]\\s*\\d+)(?:\\s*枚)?(?:\\s*[（(][^）)]*[）)])?\\s*$','i');
  const bracket = new RegExp('【'+tag+'(?:更正)?】([^【]*)','gi');
  // Historical workbook reconciliation is a separate read-only record, not a daily movement.
  const reviewTag = /【週管理重算備註:(20\d{2}-(?:0[1-9]|1[0-2]))-(W[1-5])\|舊=(-?\d+)\|新=(-?\d+)\|差=(-?\d+)】/g;
  function reviewNotes(reason) {
    const matches=[...String(reason||'').matchAll(reviewTag)], seen=new Set(), out=[];
    for(const m of matches){
      const [old,revised,difference]=m.slice(3).map(Number), key=m[1]+'-'+m[2];
      if(seen.has(key)||![old,revised,difference].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=10000)||revised-old!==difference)continue;
      seen.add(key);out.push({month:m[1],week:m[2],old,revised,difference});
    }
    return out;
  }
  function dailyReason(reason){return String(reason||'').replace(/(?:[；;]\s*)?【週管理重算備註:20\d{2}-(?:0[1-9]|1[0-2])-W[1-5]\|舊=-?\d+\|新=-?\d+\|差=-?\d+】/g,'').trim();}
  function extract(ledger) {
    const result=[], reviews=[], months=new Set();
    if (ledger?.schema!=='north12b-public-gold/v1') return {months:[],entries:[],reviews:[]};
    for(const settlement of ledger.settlements) {
      months.add(settlement.date.slice(0,7));
      for(const row of settlement.rows) {
        for(const review of reviewNotes(row.reason)){months.add(review.month);reviews.push({date:settlement.date,store:row.store,alias:row.alias,...review});}
        const found=new Map();
        function add(match,amount,note) {
          const year=match[1]||settlement.date.slice(0,4), month=year+'-'+String(match[2]).padStart(2,'0'), week='W'+match[3];
          const period=month+'-'+week;
          months.add(month);
          if(!found.has(period)) found.set(period,{month,week,notes:[],amounts:[]});
          const item=found.get(period);
          if(!item.notes.includes(note)){item.notes.push(note);item.amounts.push(amount);}
        }
        for(const clause of dailyReason(row.reason).split(/[；;、]/)) {
          const note=clause.trim(), match=direct.exec(note);
          if(match) {
            const value=Number(match[5].replace(/[＋]/g,'+').replace(/[−－]/g,'-').replace(/\\s/g,''));
            if(Number.isSafeInteger(value)&&Math.abs(value)<=10000)add(match,value,note);
          }
        }
        // Older records have a clearly labeled text block but not a consistently
        // structured amount. Preserve the block, do not infer a numeric deduction.
        for(const match of dailyReason(row.reason).matchAll(bracket))add(match,null,match[0].trim());
        for(const item of found.values()) result.push({date:settlement.date,store:row.store,alias:row.alias,month:item.month,week:item.week,amount:item.amounts.length===1?item.amounts[0]:null,note:item.notes.join('；')});
      }
    }
    return {months:[...months].sort().reverse(),reviews,entries:result.sort((a,b)=>b.date.localeCompare(a.date)||a.store.localeCompare(b.store,'zh-TW')||a.alias.localeCompare(b.alias,'zh-TW'))};
  }
  function summarize(rows) {
    const known=rows.filter(row=>row.amount!==null);
    return {count:rows.length,knownCount:known.length,total:known.reduce((n,row)=>n+row.amount,0)};
  }
  return {extract,summarize,dailyReason};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=North12BGoldWeekly;
