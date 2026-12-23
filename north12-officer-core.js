(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./readonly-dashboard-core.js'):root.ReadonlyDashboardCore,typeof module==='object'&&module.exports?require('./readonly-renewal-detail.js'):root.ReadonlyRenewalDetail,typeof module==='object'&&module.exports?require('./offline-html.js'):root.OfflineHtml);if(typeof module==='object'&&module.exports)module.exports=api;else root.North12OfficerCore=api;})(typeof globalThis==='object'?globalThis:this,function(Base,Detail,Html){
'use strict';const REGIONS=['北一二A','北一二B','北一二C','北一二D'],SCHEMA='north12-officer-conversion/v1',FIELDS=Base.FIELDS,norm=v=>String(v??'').replace(/\s+/g,'');
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function fail(message){throw Error(message);}
  function count(value,label){if(!Number.isSafeInteger(value)||value<0||value>100000000)fail(label+' 必須是非負整數，缺值不能當零');return value;}
  function iso(value){if(typeof value!=='string'||!/^20\d\d-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)fail('來源日期不合法');return value;}
  function dateSerial(value){if(!Number.isSafeInteger(value)||value<40000||value>90000)fail('來源日期不是已核實的 Excel 日序');return new Date(Date.UTC(1899,11,30)+value*86400000).toISOString().slice(0,10);}
  function ratio(n,d){return d===0?null:n/d;}
  const SPLIT=['twm_n','twm_d','tst_n','tst_d'], CHANNELS=['aq','rt','twm','tst'];
  function split(row,clean){
    if(!SPLIT.some(k=>row[k]!=null))return clean; // Legacy snapshots only hold combined RT.
    for(const k of SPLIT)clean[k]=count(row[k],k);
    if(clean.twm_n+clean.tst_n!==clean.rt_n||clean.twm_d+clean.tst_d!==clean.rt_d||(!clean.twm_d&&clean.twm_n)||(!clean.tst_d&&clean.tst_n))fail('RT 分項與合併分子分母不一致');
    return clean;
  }
  function aggregate(records){const out=Base.aggregate(records);
    if(records.length&&records.every(r=>SPLIT.every(k=>Number.isSafeInteger(r[k])&&r[k]>=0))){
      for(const k of SPLIT)out[k]=records.reduce((n,r)=>n+r[k],0);
      for(const ch of ['twm','tst'])out[ch+'_rate']=ratio(out[ch+'_n'],out[ch+'_d']);
    }return out;
  }
  function dedupe(records){const rows=new Map();for(const row of records){const key=row.date+'|'+row.store,prior=rows.get(key);if(prior&&[...FIELDS,...SPLIT].some(k=>prior[k]!==row[k]))fail('重複店日包含衝突，已停止整批');rows.set(key,row);}return [...rows.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.store.localeCompare(b.store));}

function validPriorEnd(cutoff, endDay) {
 const [year,month,day]=cutoff.split('-').map(Number);
 const lastCurrent=new Date(Date.UTC(year,month,0)).getUTCDate();
 const lastPrevious=new Date(Date.UTC(year,month-1,0)).getUTCDate();
 return endDay===Math.min(day,lastPrevious) || (day===lastCurrent && endDay===lastPrevious);
}
function validate(value){
 if(value?.schema!==SCHEMA)fail('長官版締結率資料格式不符');const start=iso(value.period_start),cutoff=iso(value.cutoff),days=Number(cutoff.slice(-2));if(start.slice(0,7)!==cutoff.slice(0,7)||start.slice(-2)!=='01'||start>cutoff)fail('來源期間不符');
 if(!/^[a-f0-9]{64}$/.test(value.sha256||''))fail('來源缺少 SHA-256');
 if(!Array.isArray(value.stores)||!value.stores.length||value.stores.length>100)fail('缺少門市名冊');const stores=value.stores.map(s=>{if(!REGIONS.includes(s.region)||!/^DNB\d{5}$/.test(s.id)||!String(s.name||'').trim())fail('店碼／區別／店名不符');return {id:s.id,name:String(s.name),short:String(s.short||s.name),region:s.region};}),ids=new Set(stores.map(s=>s.id));if(ids.size!==stores.length)fail('店碼重複');
 if(!Array.isArray(value.records)||value.records.length>stores.length*31)fail('店日資料不完整');const records=dedupe(value.records.map(row=>{if(!ids.has(row.store))fail('未知門市');const date=iso(row.date);if(date<start||date>cutoff)fail('店日超出期間');const clean={store:row.store,date};for(const k of FIELDS)clean[k]=count(row[k],k);if(clean.aq_d===0&&clean.aq_n||clean.rt_d===0&&clean.rt_n)fail('零分母但有上線實績');return split(row,clean);}));
 let monthlyTotals=null;
 if(value.monthlyTotals!=null){
  if(records.length||!Array.isArray(value.monthlyTotals)||value.monthlyTotals.length!==stores.length)fail('月累計與逐日資料不能混用');
  const seen=new Set();
  monthlyTotals=value.monthlyTotals.map(r=>{
   if(!ids.has(r.store)||seen.has(r.store))fail('月累計店碼重複或未知');
   seen.add(r.store);const out={store:r.store};for(const key of FIELDS)out[key]=count(r[key],key);
   if(!out.aq_d&&out.aq_n||!out.rt_d&&out.rt_n)fail('月累計零分母衝突');
   return split(r,out);
  });
 }
 if(!monthlyTotals&&records.length!==stores.length*days)fail('缺少店日，不補零');if(!monthlyTotals)for(const id of ids)for(let d=1;d<=days;d++)if(!records.some(r=>r.store===id&&r.date===start.slice(0,8)+String(d).padStart(2,'0')))fail('缺少店日，不補零');
 let prior=null,prior_period=null;if(value.prior!=null){if(!Array.isArray(value.prior)||value.prior.length!==stores.length||new Set(value.prior.map(r=>r.store)).size!==stores.length)fail('同期門市不完整');prior=value.prior.map(row=>{if(!ids.has(row.store))fail('同期門市不符');const out={store:row.store};for(const k of FIELDS)out[k]=count(row[k],k);if(out.aq_d===0&&out.aq_n||out.rt_d===0&&out.rt_n)fail('同期零分母衝突');return split(row,out);});const p=value.prior_period;if(!p||iso(p.start)>iso(p.end)||p.start.slice(-2)!=='01'||!validPriorEnd(cutoff,Number(p.end.slice(-2)))||p.start.slice(0,7)!==p.end.slice(0,7))fail('同期期間不符');const previous=new Date(start+'T00:00:00Z');previous.setUTCMonth(previous.getUTCMonth()-1);if(p.start.slice(0,7)!==previous.toISOString().slice(0,7))fail('同期不是上月');prior_period={start:p.start,end:p.end};}
 return {schema:SCHEMA,period_start:start,cutoff,sha256:value.sha256,source_name:String(value.source_name||'已核對締結率來源'),source_bytes:count(value.source_bytes||0,'來源大小'),stores,records,...(monthlyTotals?{monthlyTotals}:{}),prior,prior_period,...(value.renewalDetail?{renewalDetail:Detail.validate(value.renewalDetail,stores,start,cutoff)}:{})};
}
function workbookRows(workbook,XLSX,name){if(!workbook.Sheets[name])fail('缺少必要工作表：'+name);return XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,raw:true,defval:null,blankrows:true});}
function equal(value,expected,label){if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value-expected)>Math.max(1e-8,Math.abs(expected)*1e-8))fail(label+' 與逐日加總不一致');}
const sourceName=v=>String(v??'').normalize('NFKC').replace(/[\s\u200B-\u200D\u2060]+/g,'');
function normalizeWorkbook(workbook,XLSX){
 const Sheets={...workbook.Sheets};
 const signatures={'AQ締結率':['AQ上線數','AQ來客數','AQ締結率'],'RT每日':['原TWM用戶上線數','原TWM用戶來客數','原TST用戶'],'RT締結率':['原TWM用戶','原TST用戶','符合續約資格TTL']};
 for(const name of [...Object.keys(signatures),'樞紐']){
  const names=Object.keys(Sheets).filter(n=>sourceName(n)===name);
  if(names.length>1)fail(name+' 有多張同名來源，請保留一份');
  if(!names.length)continue;
  const sheet=Sheets[names[0]];Sheets[name]=sheet;
  if(!signatures[name])continue;
  const rows=XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null,blankrows:true,range:0});
  const headers=rows.flatMap((row,r)=>signatures[name].every(label=>row.some(v=>sourceName(v)===label))&&row.some(v=>/\d+\/\d+~\d+\/\d+/.test(sourceName(v)))?[r]:[]);
  // The official workbook repeats the same period above its organisation totals.
  if(headers.length===2){
   const [first,second]=headers,heading=rows[first].find(v=>/\d+\/\d+~\d+\/\d+/.test(sourceName(v)));
   if(sourceName(rows[second][1])==='部' && sourceName(rows[second][2])===sourceName(heading)
      && rows.slice(first+1,second).some(r=>/^DNB\d{5}$/.test(r[3]))
      && !rows.slice(second+1).some(r=>/^DNB\d{5}$/.test(r[3]))) headers.pop();
  }
  if(headers.length>1)fail(name+' 有重複的表頭區塊，請保留單一期間');
  if(!headers.length)continue; // Existing schema checks supply the missing-field diagnostic.
  const top=headers[0],left=rows[top].findIndex(v=>/\d+\/\d+\s*~\s*\d+\/\d+/.test(sourceName(v)));
  if(left<0)continue;
  const kept=rows.map((row,r)=>({row,r})).filter(({row,r})=>r>=top&&row.some(v=>v!=null&&v!==''));
  const shifted={};let maxC=0;
  kept.forEach(({row,r},newR)=>{
   if(row.slice(0,left).some(v=>v!=null&&v!==''))fail(name+' 表格左側含有未識別資料，無法安全位移');
   for(let c=left;c<row.length;c++){
    const cell=sheet[XLSX.utils.encode_cell({r,c})];if(!cell)continue;
    const copy={...cell};
    if(newR<2&&typeof copy.v==='string')copy.v=copy.v.normalize('NFKC').replace(/[\u200B-\u200D\u2060]/g,'');
    shifted[XLSX.utils.encode_cell({r:newR,c:c-left})]=copy;maxC=Math.max(maxC,c-left);
   }
  });
  shifted['!ref']=XLSX.utils.encode_range({s:{r:0,c:0},e:{r:kept.length-1,c:maxC}});Sheets[name]=shifted;
 }
 return {...workbook,Sheets};
}
// Explicit period totals have no observation date and never enter the daily records array.
function parseMonthly(workbook,XLSX,options){
 const rows=workbookRows(workbook,XLSX,'部區月累計'),header=rows.shift().map(sourceName);
 const labels=['資料起日','截止日','區別','店碼','店名','AQ上線數','AQ來客數','RT續約數','RT合格來客數'];
 const columns=labels.map(label=>{const i=header.indexOf(label);if(i<0||header.lastIndexOf(label)!==i)fail('部區月累計缺少或重複 '+label);return i;});
 const stores=[],monthlyTotals=[];let period_start,cutoff;
 for(const row of rows.filter(r=>r.some(v=>v!=null&&v!==''))){
  const [start,end,region,id,name,...values]=columns.map(i=>row[i]);
  const date=v=>typeof v==='number'?dateSerial(v):iso(v);
  if(!REGIONS.includes(region))continue;
  if(period_start&&(period_start!==date(start)||cutoff!==date(end)))fail('月累計列的期間不一致');
  period_start=date(start);cutoff=date(end);stores.push({region,id,name,short:name});
  monthlyTotals.push({store:id,...Object.fromEntries(FIELDS.map((k,i)=>[k,count(values[i],labels[5+i])]))});
 }
 const data=validate({...options,schema:SCHEMA,period_start,cutoff,stores,records:[],monthlyTotals});
 return validate({...data,renewalDetail:Detail.parseAvailable(workbook,XLSX,data)});
}
function parseWorkbook(workbook,XLSX,options={}){
 if(workbook.Sheets['部區月累計']&&!Object.keys(workbook.Sheets).some(n=>['AQ締結率','RT每日','RT締結率'].includes(sourceName(n))))return parseMonthly(workbook,XLSX,options);
 workbook=normalizeWorkbook(workbook,XLSX);
 const rows=workbookRows(workbook,XLSX,'AQ締結率'),catalog=new Map();for(const row of rows){if(!REGIONS.includes(row[2])||!/^DNB\d{5}$/.test(row[3]))continue;const store={id:row[3],name:String(row[4]||'').trim(),short:String(row[4]||'').replace('台灣大哥大數位生活台北三創','三創'),region:row[2]};if(!store.name)fail('缺少店名');if(catalog.has(store.id)&&JSON.stringify(catalog.get(store.id))!==JSON.stringify(store))fail('店碼對應衝突');catalog.set(store.id,store);}
 if(!catalog.size)fail('沒有北一二部四區的門市來源');const stores=[...catalog.values()];
 let normalized=null;const sheet=workbook.Sheets['AQ締結率'],layout=Base.aqLayout(rows,{includePrior:false});for(let r=0;r<rows.length;r++){if(!catalog.has(rows[r][3]))continue;for(let day=0;day<layout.days;day++){const at=c=>XLSX.utils.encode_cell({r,c}),rate=sheet[at(layout.rate+day)],n=sheet[at(layout.n+day)],d=sheet[at(layout.d+day)];if(rate?.t==='s'&&rate.v==='0'&&!rate.f&&n?.t==='n'&&n.v===0&&d?.t==='n'&&d.v===0){normalized??={...sheet};normalized[at(layout.rate+day)]={...rate,t:'n',v:0};}}}
 const input=normalized?{...workbook,Sheets:{...workbook.Sheets,'AQ締結率':normalized}}:workbook;
 const data=reviewedParse(input,XLSX,{...options,stores});return validate({...data,renewalDetail:Detail.parseAvailable(workbook,XLSX,data)});
}
function merge(current,incoming){const next=validate(incoming);if(!current)return next;const old=validate(current);if(old.period_start!==next.period_start||old.cutoff!==next.cutoff)fail('四區截止日與期間必須相同');const regions=new Set(next.stores.map(s=>s.region)),keep=new Set(old.stores.filter(s=>!regions.has(s.region)).map(s=>s.id));if(!keep.size)return next;const a=old.renewalDetail,b=next.renewalDetail;let renewalDetail=null;if(a&&b){const keptRegions=new Set(old.stores.filter(s=>keep.has(s.id)).map(s=>s.region));renewalDetail={...b,issues:{...a.issues,...b.issues},tiers:a.tiers.filter(r=>keep.has(r.store)).concat(b.tiers),observation:a.observation.filter(r=>keptRegions.has(r.region)).concat(b.observation),plans:a.plans.filter(r=>keep.has(r.store)).concat(b.plans),coverage:Object.fromEntries(['tiers','observation','plans'].map(k=>[k,a.coverage[k]&&b.coverage[k]]))};for(const k of ['tiers','observation','plans'])if(!renewalDetail.coverage[k])renewalDetail[k]=[];}return validate({...next,renewalDetail,stores:old.stores.filter(s=>keep.has(s.id)).concat(next.stores),records:old.records.filter(r=>keep.has(r.store)).concat(next.records),prior:old.prior&&next.prior&&old.prior_period.end===next.prior_period.end?old.prior.filter(r=>keep.has(r.store)).concat(next.prior):null,source_name:[...new Set([old.source_name,next.source_name])].join('、')});}
  function reviewedParse(workbook,XLSX,{sha256,source_name,source_bytes,stores}={}){
    const aq=workbookRows(workbook,XLSX,'AQ締結率'),rt=workbookRows(workbook,XLSX,'RT每日'),totals=workbookRows(workbook,XLSX,'RT締結率');
    const includePrior=!!workbook.Sheets['樞紐'];
    const layout=Base.workbookLayout(aq,rt,totals,stores,{allowMissingRtRate:true,includePrior}),{begin,year,month,days,dates,cutoff}=layout,A=layout.aq,R=layout.rt,T=layout.totals;
    const ids=new Set(stores.map(store=>store.id));
    const inDepartment=row=>REGIONS.includes(row[2])&&/^DNB\d{5}$/.test(row[3]);
    const extraTotals=totals.filter(row=>inDepartment(row)&&!ids.has(row[3]));
    if(extraTotals.length)fail('AQ／RT 門市名冊不一致：RT締結率多出 '+extraTotals[0][3]);
    // The monthly template can retain a former store only in RT每日.
    // Both summary sheets must omit it and the entire daily block must be explicitly zero.
    for(const row of rt){
      if(!inDepartment(row)||ids.has(row[3]))continue;
      for(const key of Object.keys(R.total)){
        const total=R.total[key];
        const values=row.slice(R[key],total+1);
        const allZero=values.length===total-R[key]+1&&values.every((value,index)=>
          value===0||(index>=days&&index<values.length-1&&(value==null||value===''||value==='0'))
        );
        if(!allZero)fail('AQ／RT 門市名冊不一致：RT每日多出 '+row[3]+'，且逐日欄位並非完整零值');
      }
    }
    function groups(rows,name){const found=new Map();for(const row of rows){const s=stores.find(s=>s.id===row[3]);if(!s)continue;if(row[2]!==s.region||norm(row[4])!==norm(s.name))fail(name+' 的店碼／店名／區域不一致');const old=found.get(s.id);if(old&&JSON.stringify(old)!==JSON.stringify(row))fail(name+' 店點重複且衝突');found.set(s.id,row);}if(found.size!==stores.length)fail(name+' 缺店');return found;}
    const ag=groups(aq,'AQ締結率'),rg=groups(rt,'RT每日'),tg=groups(totals,'RT締結率'),valid=Number(cutoff.slice(-2)),records=[],prior=[];
    // Only explicitly identified TWM/TST prior subheaders under 上月同期 can supply split MoM.
    const priorStart=totals[0].findIndex(v=>sourceName(v)==='上月同期');
    let priorEnd=priorStart+1;while(priorStart>=0&&priorEnd<totals[0].length&&!sourceName(totals[0][priorEnd]))priorEnd++;
    const priorCols={};
    if(includePrior&&priorStart>=0)for(const [field,pattern] of Object.entries({twm_n:/^(原)?TWM(用戶)?上線數$/,twm_d:/^(原)?TWM(用戶)?來客數$/,tst_n:/^(原)?TST(用戶)?上線數$/,tst_d:/^(原)?TST(用戶)?來客數$/})){
      const matches=Array.from({length:priorEnd-priorStart},(_,i)=>i+priorStart).filter(i=>pattern.test(sourceName(totals[1]?.[i])));
      if(matches.length===1)priorCols[field]=matches[0];
    }
    for(const s of stores){const a=ag.get(s.id),r=rg.get(s.id),t=tg.get(s.id),current=[];
      const rtCounts={twN:0,twD:0,tsN:0,tsD:0};
      for(let j=0;j<days;j++){
        const twN=count(r[R.twN+j],'原TWM上線'),twD=count(r[R.twD+j],'原TWM來客');
        const tsN=count(r[R.tsN+j],'原TST上線'),tsD=count(r[R.tsD+j],'原TST來客');
        const row={store:s.id,date:dates[j],aq_n:count(a[A.n+j],'AQ上線'),aq_d:count(a[A.d+j],'AQ來客'),rt_n:twN+tsN,rt_d:twD+tsD,twm_n:twN,twm_d:twD,tst_n:tsN,tst_d:tsD};
        if(j>=valid){
          if(FIELDS.some(k=>row[k]!==0))fail('截止以後有非零實績，來源口徑衝突');
          continue;
        }
        equal(a[A.rate+j],ratio(row.aq_n,row.aq_d)||0,'AQ每日率');
        if(R.rate!==null)equal(r[R.rate+j],ratio(row.rt_n,row.rt_d)||0,'RT每日率');
        rtCounts.twN+=twN;
        rtCounts.twD+=twD;
        rtCounts.tsN+=tsN;
        rtCounts.tsD+=tsD;
        current.push(row);records.push(row);
      }
      const total=aggregate(current);for(const [value,expected,label]of [[a[A.total.n],total.aq_n,'AQ分子TTL'],[a[A.total.d],total.aq_d,'AQ分母TTL'],[t[T.n],total.rt_n,'RT分子'],[t[T.d],total.rt_d,'RT分母']])equal(value,expected,label);
      let splitMatches=true;
      for(const key of Object.keys(rtCounts)){
        equal(r[R.total[key]],t[T[key]],'RT每日與總表');
        if(R.rate===null)equal(t[T[key]],rtCounts[key],s.short+' RT每日分項與總表');
        if(t[T[key]]!==rtCounts[key])splitMatches=false;
      }
      // Preserve the previously verified combined-only import if original split daily/month totals disagree.
      // Never expose an unverified split, even though the combined TTL agrees.
      if(!splitMatches)for(const row of current)for(const key of SPLIT)delete row[key];
      Base.verifyRtTotalRate(t[T.rate],total,`${s.short} RT締結率!${XLSX.utils.encode_cell({r:totals.indexOf(t),c:T.rate})}`);
      if(includePrior){const prev={store:s.id,aq_n:count(a[A.priorN],'同期AQ上線'),aq_d:count(a[A.priorD],'同期AQ來客'),rt_n:count(t[T.priorN],'同期RT上線'),rt_d:count(t[T.priorD],'同期RT來客')};
        if(SPLIT.every(k=>priorCols[k]!=null&&t[priorCols[k]]!=null&&t[priorCols[k]]!==''))for(const k of SPLIT)prev[k]=count(t[priorCols[k]],'同期 '+k);
        prior.push(prev);
      }
    }
    let priorPeriod = null;
    if (includePrior) {
      const previous = new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7);
      const priorMonth = Number(previous.slice(5,7));
      const ends = new Set();
      for (const row of workbookRows(workbook,XLSX,'樞紐')) {
        for (const value of row) {
          if (typeof value !== 'string') continue;
          const range = sourceName(value).match(/^(\d{1,2})\/(\d{1,2})(?:~|〜|–|至|-)(\d{1,2})\/(\d{1,2})$/);
          if (range && Number(range[1]) === priorMonth) {
            ends.add(Number(range[2]) === 1 && Number(range[3]) === priorMonth ? Number(range[4]) : -1);
          }
        }
      }
      const [endDay] = ends;
      if (ends.size !== 1 || !validPriorEnd(cutoff,endDay)) fail('同期區間文字尚未核實');
      priorPeriod = {start:previous+'-01',end:previous+'-'+String(endDay).padStart(2,'0')};
    }
    return validate({schema:SCHEMA,stores,period_start:begin,cutoff,sha256,source_name,source_bytes,records,
      prior:includePrior?prior:null,prior_period:priorPeriod});
  }
function inlineHtml(value,assets,id){
  const json=JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
  const script=code=>'<script>'+code.replace(/<\/script/gi,'<\\/script').replace(/<(script|!--|\/body|\/head)/gi,(_,suffix)=>'\\x3c'+suffix)+'</script>';
  const html=assets.html.replace(/<section id="import-panel">[\s\S]*?<\/section>/,'')
    .replace(/<section id="renewalFeedback"[\s\S]*?<\/section>/,'')
    .replace(/<script src="[^"]+"><\/script>/g,'')
    .replace(/<link rel="stylesheet"[^>]+>/,()=>'<style>'+assets.css+'</style>')
    .replace('</body>',()=>'<script type="application/json" id="'+id+'">'+json+'</script>'+script(assets.core)+script(assets.ui)+'</body>');
  return Html.finalize(html);
}
function buildHtml(value,assets){return inlineHtml(validate(value),assets,'officer-data');}
function snapshotHtml(value,assets){return inlineHtml(value,assets,'report-snapshot');}
return {REGIONS,SCHEMA,safe,normalizeWorkbook,parseWorkbook,validate,merge,buildHtml,snapshotHtml,SPLIT,CHANNELS,aggregate,dailySeries:Base.dailySeries,weeklySeries:Base.weeklySeries};
});
