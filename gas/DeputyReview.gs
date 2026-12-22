/* The browser never selects the employee or its authorization scope. */
const NORTH12B_DEPUTY_REVIEW_FILE_ = 'north12b-deputy-review-private-latest.json';
const NORTH12B_DEPUTY_REVIEW_STORES_ = Object.freeze(['酒泉','永吉','復興南','杭州南','萬大','通化','大稻埕','三創','六張犁']);

function north12bDeputyReviewProjection_(doc, viewer) {
  if (!viewer || typeof viewer.id !== 'string' || !/^[A-Z0-9]{7}$/.test(viewer.id) ||
      !/^(peer|supervisor)$/.test(viewer.scope) ||
      (viewer.scope === 'peer' && !NORTH12B_DEPUTY_REVIEW_STORES_.includes(viewer.store))) throw Error('B_ELIGIBILITY_DENIED');
  const ymd = s => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) &&
    !isNaN(Date.parse(s+'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10) === s;
  const qty = v => v === null || Number.isSafeInteger(v) && v >= 0 && v <= 100000000;
  if (!doc || doc.schema !== 'north12b-deputy-review-source/v1' || !ymd(doc.dueDate) ||
      !ymd(doc.kpiCutoff) || !ymd(doc.tradeCutoff) || !ymd(doc.actionDate) ||
      doc.dueDate.slice(0,7)!==doc.kpiCutoff.slice(0,7) || doc.dueDate.slice(0,7)!==doc.tradeCutoff.slice(0,7) ||
      doc.dueDate.slice(0,7)!==doc.actionDate.slice(0,7) || doc.kpiCutoff>doc.dueDate ||
      doc.tradeCutoff>doc.dueDate || doc.actionDate>doc.dueDate ||
      doc.tradeTarget !== 4 || !Array.isArray(doc.rows) || !doc.rows.length || doc.rows.length>120) throw Error('REVIEW_DATA_INVALID');
  const keys = new Set(), stores = new Set();
  const roles = /^(?:副店長|銷售人員|資深業務代表|業代|業務代表(?:\([IVX]+\))?)$/;
  const rows = doc.rows.map(row => {
    if (!row || !/^[A-Z0-9]{7}$/.test(row.employeeId) || keys.has(row.employeeId) ||
        !NORTH12B_DEPUTY_REVIEW_STORES_.includes(row.store) || !roles.test(row.role) ||
        typeof row.name !== 'string' || !/^[\u3400-\u9fff][*＊○]{1,3}[\u3400-\u9fff?]?$/.test(row.name) ||
        !['trade','accessory','film','accessoryTarget','filmTarget','todayTrade','todayAccessory','todayFilm'].every(k => qty(row[k])))
      throw Error('REVIEW_DATA_INVALID');
    keys.add(row.employeeId); stores.add(row.store);
    return row;
  });
  if (stores.size !== NORTH12B_DEPUTY_REVIEW_STORES_.length) throw Error('REVIEW_SOURCE_INCOMPLETE');
  const gap = (actual,target) => actual === null || target === null ? null : Math.max(0,target-actual);
  const data = {schema:'north12b-deputy-review/v1',scope:viewer.scope,dueDate:doc.dueDate,
    kpiCutoff:doc.kpiCutoff,tradeCutoff:doc.tradeCutoff,actionDate:doc.actionDate,tradeTarget:4,
    rows:rows.map(row => ({
      store:row.store,name:row.name,role:row.role,trade:row.trade,tradeGap:gap(row.trade,4),
      accessory:row.accessory,accessoryTarget:row.accessoryTarget,accessoryGap:gap(row.accessory,row.accessoryTarget),
      film:row.film,filmTarget:row.filmTarget,filmGap:gap(row.film,row.filmTarget),
      todayTrade:row.todayTrade,todayAccessory:row.todayAccessory,todayFilm:row.todayFilm,
    }))};
  return data;
}

// Calendar weeks start on Monday; the first partial week is W1.
function north12bDeputyWeek_(date) {
  const first=new Date(date.slice(0,7)+'-01T00:00:00Z');
  return 1+Math.floor((Number(date.slice(8,10))-1+(first.getUTCDay()+6)%7)/7);
}
function north12bDeputyHistorical_(doc,viewer){
  if(doc.schema!=='north12b-deputy-review-historical/v1' || !/^20\d\d-\d\d-\d\d$/.test(doc.dueDate) ||
    !/^20\d\d-\d\d-\d\d$/.test(doc.kpiCutoff) || doc.kpiCutoff>doc.dueDate ||
    !/^20\d\d-\d\d-\d\d$/.test(doc.tradeCutoff) || doc.tradeCutoff>doc.dueDate ||
    doc.tradeTarget!==2 || !Array.isArray(doc.rows)||doc.rows.length>120||doc.rows.length===0)throw Error('REVIEW_DATA_INVALID');
  const pct=x=>x===null||typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100;
  const rows=doc.rows.map(r=>{
    if(!NORTH12B_DEPUTY_REVIEW_STORES_.includes(r.store)||!/^([\u3400-\u9fff])[*＊○]([\u3400-\u9fff?])$/.test(r.name)||
      !['待檢討','已豁免','未列檢討'].includes(r.status)||![r.kpi,r.accessory,r.film].every(pct)||
      !(r.trade===null||Number.isSafeInteger(r.trade)&&r.trade>=0&&r.trade<=100)||
      !Array.isArray(r.items)||!r.items.every(x=>['KPI','A999↑','好速／BB','藍牙耳機','自動保貼','舊換新'].includes(x)))throw Error('REVIEW_DATA_INVALID');
    return {store:r.store,name:r.name,status:r.status,kpi:r.kpi,accessory:r.accessory,film:r.film,trade:r.trade,items:r.items};
  });
  return {schema:'north12b-deputy-review-historical/v1',scope:viewer.scope,dueDate:doc.dueDate,
    kpiCutoff:doc.kpiCutoff,tradeCutoff:doc.tradeCutoff,tradeTarget:2,rows};
}
function north12bDeputyTimeline_(latest, archives, viewer) {
  const active=north12bDeputyReviewProjection_(latest,viewer);
  const month=active.dueDate.slice(0,7), latestWeek=north12bDeputyWeek_(active.dueDate);
  const map={};
  for (const doc of archives) {
    const v=doc?.schema==='north12b-deputy-review-historical/v1'?north12bDeputyHistorical_(doc,viewer):north12bDeputyReviewProjection_(doc,viewer);
    const w=north12bDeputyWeek_(v.dueDate);
    if (v.dueDate.slice(0,7)!==month || map[w] || w>latestWeek) throw Error('REVIEW_DATA_INVALID');
    map[w]=v;
  }
  // Latest verified report takes precedence over the earlier same-week snapshot.
  map[latestWeek]=active;
  const end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
  const count=north12bDeputyWeek_(month+'-'+String(end).padStart(2,'0'));
  return {schema:'north12b-deputy-review-timeline/v2',scope:viewer.scope,month:month,latestWeek:latestWeek,
    weeks:Array.from({length:count},(_,i)=>({week:i+1,report:map[i+1]||null}))};
}
function north12bDeputyReviewRead_(employeeId, authenticatedProfile) {
  const entry = privateDashboardUserByEmployeeId(employeeId).user;
  if (!entry || entry.status!=='active') throw Error('B_ELIGIBILITY_DENIED');
  const supervisor = privateDashboardIsTrustedEmployee(employeeId) && entry.role==='督導';
  const store = TradeinPerformanceCore.storeName(entry.store);
  const profileStore = TradeinPerformanceCore.storeName(authenticatedProfile && authenticatedProfile.store);
  if (!supervisor && (!NORTH12B_DEPUTY_REVIEW_STORES_.includes(store) || profileStore!==store)) throw Error('B_ELIGIBILITY_DENIED');
  const folder = privateDashboardFolder();
  if(folder.getSharingAccess()!==DriveApp.Access.PRIVATE || folder.getEditors().length || folder.getViewers().length)
    throw Error('REVIEW_DATA_UNAVAILABLE');
  const folderOwner=folder.getOwner();
  function read(name,required) {
    const candidates=folder.getFilesByName(name);
    if (!candidates.hasNext()) {if(required)throw Error('REVIEW_DATA_UNAVAILABLE');return null;}
    const file=candidates.next();
    if (candidates.hasNext() || file.getSize()>100000 || file.getSharingAccess()!==DriveApp.Access.PRIVATE ||
        file.getEditors().length || file.getViewers().length) throw Error('REVIEW_DATA_UNAVAILABLE');
    const fileOwner=file.getOwner();
    if (!fileOwner || !folderOwner || !fileOwner.getEmail() || fileOwner.getEmail()!==folderOwner.getEmail())
      throw Error('REVIEW_DATA_UNAVAILABLE');
    return JSON.parse(file.getBlob().getDataAsString('UTF-8'));
  }
  const viewer={id:employeeId,store:store,scope:supervisor?'supervisor':'peer'};
  const latest=read(NORTH12B_DEPUTY_REVIEW_FILE_,true);
  const active=north12bDeputyReviewProjection_(latest,viewer);
  const month=active.dueDate.slice(0,7), latestWeek=north12bDeputyWeek_(active.dueDate);
  const archives=[];
  for(let w=1;w<latestWeek;w++){
    const doc=read('north12b-deputy-review-private-'+month+'-W'+w+'.json',false);
    if(doc){if(north12bDeputyWeek_(doc.dueDate)!==w)throw Error('REVIEW_DATA_INVALID');archives.push(doc);}
  }
  return north12bDeputyTimeline_(latest,archives,viewer);
}
