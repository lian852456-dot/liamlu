/* The browser never selects the employee or its authorization scope. */
const NORTH12B_DEPUTY_REVIEW_FILE_ = 'north12b-deputy-review-private-latest.json';
const NORTH12B_DEPUTY_REVIEW_STORES_ = Object.freeze(['酒泉','永吉','復興南','杭州南','萬大','通化','大稻埕','三創','六張犁']);

function north12bDeputyReviewProjection_(doc, viewer) {
  if (!viewer || typeof viewer.id !== 'string' || !/^[A-Z0-9]{7}$/.test(viewer.id) ||
      !/^(self|supervisor)$/.test(viewer.scope) ||
      (viewer.scope === 'self' && !NORTH12B_DEPUTY_REVIEW_STORES_.includes(viewer.store))) throw Error('B_ELIGIBILITY_DENIED');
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
    rows:rows.filter(row => viewer.scope==='supervisor' ||
      (row.employeeId===viewer.id && row.store===viewer.store)).map(row => ({
      store:row.store,name:row.name,role:row.role,trade:row.trade,tradeGap:gap(row.trade,4),
      accessory:row.accessory,accessoryTarget:row.accessoryTarget,accessoryGap:gap(row.accessory,row.accessoryTarget),
      film:row.film,filmTarget:row.filmTarget,filmGap:gap(row.film,row.filmTarget),
      todayTrade:row.todayTrade,todayAccessory:row.todayAccessory,todayFilm:row.todayFilm,
    }))};
  return data;
}

function north12bDeputyReviewRead_(employeeId, authenticatedProfile) {
  const entry = privateDashboardUserByEmployeeId(employeeId).user;
  if (!entry || entry.status!=='active') throw Error('B_ELIGIBILITY_DENIED');
  const supervisor = privateDashboardIsTrustedEmployee(employeeId) && entry.role==='督導';
  const store = TradeinPerformanceCore.storeName(entry.store);
  const profileStore = TradeinPerformanceCore.storeName(authenticatedProfile && authenticatedProfile.store);
  if (!supervisor && (!store || profileStore!==store)) throw Error('B_ELIGIBILITY_DENIED');
  const folder = privateDashboardFolder(), candidates = folder.getFilesByName(NORTH12B_DEPUTY_REVIEW_FILE_);
  if (!candidates.hasNext()) throw Error('REVIEW_DATA_UNAVAILABLE');
  const file = candidates.next();
  if (candidates.hasNext() || file.getSize()>100000 || file.getSharingAccess()!==DriveApp.Access.PRIVATE ||
      file.getEditors().length || file.getViewers().length ||
      folder.getSharingAccess()!==DriveApp.Access.PRIVATE || folder.getEditors().length || folder.getViewers().length) throw Error('REVIEW_DATA_UNAVAILABLE');
  const folderOwner=folder.getOwner(),fileOwner=file.getOwner();
  if (!fileOwner || !folderOwner || !fileOwner.getEmail() || fileOwner.getEmail()!==folderOwner.getEmail())
    throw Error('REVIEW_DATA_UNAVAILABLE');
  const snapshot=JSON.parse(file.getBlob().getDataAsString('UTF-8'));
  return north12bDeputyReviewProjection_(snapshot,{id:employeeId,store:store,scope:supervisor?'supervisor':'self'});
}
