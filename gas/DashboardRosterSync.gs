// Daily owner only. Reuses the approved KPI folder, Drive conversion, date
// parser and privateDashboardSyncRoster; never publishes reports or snapshots.
const PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_ = 'DASHBOARD_ROSTER_SYNC_V1';
const PRIVATE_DASHBOARD_ROSTER_TRIGGER_ = 'refreshNorth12BRoster_';
const PRIVATE_DASHBOARD_ROSTER_MONITOR_KEY_ = 'DASHBOARD_ROSTER_MONITOR_V1';
const PRIVATE_DASHBOARD_ROSTER_MONITOR_TRIGGER_ = 'monitorNorth12BRoster_';
const PRIVATE_DASHBOARD_ROSTER_MINUTE_ = 60 * 1000;
const PRIVATE_DASHBOARD_ROSTER_HOUR_ = 60 * PRIVATE_DASHBOARD_ROSTER_MINUTE_;
// Longer than the Apps Script execution limit so an interrupted run can be reclaimed.
const PRIVATE_DASHBOARD_ROSTER_LEASE_ = 10 * PRIVATE_DASHBOARD_ROSTER_MINUTE_;
const PRIVATE_DASHBOARD_ROSTER_RETRY_MINUTES_ = [15, 60];
const PRIVATE_DASHBOARD_ROSTER_RETRY_CODES_ = [
  'ROSTER_SOURCE_MISSING', 'ROSTER_SOURCE_CHANGED', 'B_CONFIG_CHANGED',
  'ROSTER_REFRESH_INTERRUPTED', 'SERVICE_PERMISSION_OR_UNAVAILABLE'
];

function privateDashboardReadRosterState_(props, key) {
  const raw = props.getProperty(key);
  try {
    const state = raw ? JSON.parse(raw) : {};
    if (!state || Array.isArray(state) || typeof state !== 'object') throw new Error();
    return state;
  } catch (_) {
    throw new Error('ROSTER_SYNC_STATE_INVALID');
  }
}

function privateDashboardWriteRosterState_(props, key, state) {
  const text = JSON.stringify(state);
  props.setProperty(key, text);
  if (props.getProperty(key) !== text) throw new Error('B_PERSISTENCE_FAILED');
}

function privateDashboardRosterErrorCode_(message) {
  const known = [
    'ROSTER_SOURCE_SCHEMA', 'ROSTER_SOURCE_DATE', 'ROSTER_SOURCE_ROLE', 'ROSTER_SOURCE_MEMBER',
    'ROSTER_SOURCE_PARENT', 'ROSTER_SOURCE_IDENTITY', 'ROSTER_SOURCE_BYTES', 'ROSTER_SOURCE_COUNT',
    'ROSTER_RENEWAL_FAILED', 'ROSTER_SYNC_STATE_INVALID', 'B_COMPLETE_ROSTER_REQUIRED',
    'B_PERSISTENCE_FAILED', 'B_STATE_REQUIRED', 'B_STATE_INVALID', 'B_CONFIG_INVALID'
  ];
  return known.includes(message) || PRIVATE_DASHBOARD_ROSTER_RETRY_CODES_.includes(message)
    ? message : 'SERVICE_PERMISSION_OR_UNAVAILABLE';
}

function privateDashboardRosterNextRetry_(state) {
  const attempt = state.inFlight;
  const code = attempt ? 'ROSTER_REFRESH_INTERRUPTED' : state.errorCode;
  const last = attempt ? attempt.startedAt : state.lastAttempt;
  const count = attempt ? attempt.retryCount : state.retryCount || 0;
  const delay = PRIVATE_DASHBOARD_ROSTER_RETRY_MINUTES_[count];
  if ((!attempt && state.result !== 'failed') || !Number.isSafeInteger(last) ||
      !PRIVATE_DASHBOARD_ROSTER_RETRY_CODES_.includes(code) || !delay) return null;
  return last + delay * PRIVATE_DASHBOARD_ROSTER_MINUTE_;
}

function privateDashboardRosterSyncStatus_() {
  const props = privateDashboardProperties();
  const state = privateDashboardReadRosterState_(props, PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_);
  const triggers = ScriptApp.getProjectTriggers().map(function(t) { return t.getHandlerFunction(); });
  return { automatic: triggers.includes(PRIVATE_DASHBOARD_ROSTER_TRIGGER_),
    monitoring: triggers.includes(PRIVATE_DASHBOARD_ROSTER_MONITOR_TRIGGER_),
    lastAttempt: state.lastAttempt || null, lastSuccess: state.lastSuccess || null,
    result: state.result || 'not-run', errorCode: state.errorCode || null, sourceDate: state.sourceDate || null,
    nextRetryAt: privateDashboardRosterNextRetry_(state) };
}

function privateDashboardRosterSourceMembers_(ss, fileName, today, approvedMembers) {
  const storeSheet = ss.getSheetByName('上線數KPI_店點達成率_明細');
  const periodSheet = storeSheet || ss.getSheetByName('上線數KPI_達成率');
  if (!periodSheet) throw new Error('ROSTER_SOURCE_SCHEMA');
  const meta = kpiCalcParseMeta(periodSheet.getRange(1,1,10,12).getValues(), fileName);
  const cutoff = meta.month + '-' + ('0' + meta.snapshotDay).slice(-2);
  const yesterday = Utilities.formatDate(new Date(new Date(today + 'T12:00:00+08:00').getTime() - 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  if (cutoff !== yesterday) throw new Error('ROSTER_SOURCE_DATE');
  const detail = ss.getSheetByName('上線數KPI_個人達成率_明細');
  const byStore = detail ? null : ss.getSheetByName('上線數KPI_個人達成率_店點');
  const sheet = detail || byStore;
  if (!sheet || sheet.getLastRow() > 10000) throw new Error('ROSTER_SOURCE_SCHEMA');
  if (!storeSheet) {
    const personMeta = kpiCalcParseMeta(sheet.getRange(1,1,10,12).getValues(), fileName);
    if (personMeta.month !== meta.month || personMeta.snapshotDay !== meta.snapshotDay) throw new Error('ROSTER_SOURCE_DATE');
  }
  const rows = sheet.getDataRange().getValues(), members = [], seen = Object.create(null);
  let currentStore = '';
  function add(id, name, store, role) {
    id = String(id || '').trim(); name = String(name || '').trim();
    store = String(store || '').trim().replace(/\s+/g,'').replace(/^台灣大哥大數位生活台北/,'').replace(/^台灣大哥大台北/,'').replace(/^台北/,'');
    if (privateDashboardCleanEmployeeId(id) !== id || !name || seen[id] || PRIVATE_DASHBOARD_B_STORES_.indexOf(store) < 0) throw new Error('ROSTER_SOURCE_MEMBER');
    seen[id] = true;
    members.push({employeeId:id, maskedName:name.length<2?name:name[0]+'＊'+(name.length>2?name.slice(-1):''),store:store,role:String(role||''),status:'active'});
  }
  rows.forEach(function(row, i) {
    if (detail) {
      if (i >= 9 && String(row[1] || '').trim() === '北一二B') {
        const role = String(row[4] || '').trim();
        if (!/副店|店長|代理|業務代表|^業代$|銷售人員/.test(role)) throw new Error('ROSTER_SOURCE_ROLE');
        add(row[5],row[6],row[3],role);
      }
    } else {
      const first = String(row[0] || '').trim(), name = String(row[1] || '').trim();
      if (first.indexOf(' / ') >= 0) { currentStore = first.indexOf(' / 北一二B / ') >= 0 ? first.split('/').pop().trim() : ''; return; }
      if (!currentStore || !first || !name || name === '合計') return;
      // Same employee-ID/name columns as build_private_dashboard_roster.py.
      // Role is display metadata only and does not grant supervisor access.
      if (row[2] === '' || !Number.isFinite(Number(row[2]))) {
        if (/^[A-Z0-9]{5,12}$/.test(first)) throw new Error('ROSTER_SOURCE_MEMBER');
        return;
      }
      add(first,name,currentStore,'');
    }
  });
  if (members.length < 9 || members.length > 64) throw new Error('B_COMPLETE_ROSTER_REQUIRED');
  if (PRIVATE_DASHBOARD_B_STORES_.some(function(s) { return !members.some(function(m) { return m.store === s; }); })) {
    // A performance attribution move is not an authorization roster change.
    // Preserve the approved store only for the exact same current identities,
    // with all nine stores independently present in the current store report.
    if (!storeSheet) throw new Error('B_COMPLETE_ROSTER_REQUIRED');
    const ids = members.map(function(m) { return m.employeeId; }).sort();
    const approvedIds = approvedMembers && !Array.isArray(approvedMembers) ? Object.keys(approvedMembers).sort() : [];
    if (ids.join('|') !== approvedIds.join('|') || approvedIds.some(function(id) {
      return PRIVATE_DASHBOARD_B_STORES_.indexOf(approvedMembers[id]) < 0;
    }) || PRIVATE_DASHBOARD_B_STORES_.some(function(s) {
      return !approvedIds.some(function(id) { return approvedMembers[id] === s; });
    }) || storeSheet.getLastRow() > 10000) throw new Error('B_COMPLETE_ROSTER_REQUIRED');
    const codes = ['DNB10062','DNB10082','DNB10094','DNB10146','DNB10168','DNB10174','DNB10284','DNB10307','DNB10440'];
    const coverage = Object.create(null);
    storeSheet.getDataRange().getValues().forEach(function(row) {
      if (String(row[2] || '').trim() !== '北一二B') return;
      const code = String(row[3] || '').trim(), index = codes.indexOf(code);
      if (index < 0) return;
      const store = String(row[4] || '').trim().replace(/\s+/g,'').replace(/^台灣大哥大數位生活台北/,'').replace(/^台灣大哥大台北/,'').replace(/^台北/,'');
      if (store !== PRIVATE_DASHBOARD_B_STORES_[index] || coverage[store]) throw new Error('B_COMPLETE_ROSTER_REQUIRED');
      coverage[store] = true;
    });
    if (PRIVATE_DASHBOARD_B_STORES_.some(function(s) { return !coverage[s]; })) throw new Error('B_COMPLETE_ROSTER_REQUIRED');
    members.forEach(function(m) { m.store = approvedMembers[m.employeeId]; });
  }
  return members;
}

function privateDashboardRefreshRoster_(payload, retryOnly) {
  privateDashboardRequireAuthOwner_();
  privateDashboardAdminAuthorized(payload);
  if (PRIVATE_DASHBOARD_GAS_AUTH_RELEASE_ENABLED_ !== true || PRIVATE_DASHBOARD_GAS_PASSWORD_ENABLED_ !== true) throw new Error('ROSTER_NOT_ENABLED');
  const props = privateDashboardProperties(), today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  const startedAt = privateDashboardRosterTransaction_(function() {
    const state = privateDashboardReadRosterState_(props, PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_);
    const now = Date.now();
    if (state.inFlight && now < state.inFlight.startedAt + PRIVATE_DASHBOARD_ROSTER_LEASE_) return null;
    if (retryOnly) {
      const due = privateDashboardRosterNextRetry_(state);
      if (due === null || now < due) return null;
    } else {
      // Register the monitor even when the current report fails validation.
      try {
        if (!ScriptApp.getProjectTriggers().some(function(t) { return t.getHandlerFunction() === PRIVATE_DASHBOARD_ROSTER_MONITOR_TRIGGER_; })) {
          ScriptApp.newTrigger(PRIVATE_DASHBOARD_ROSTER_MONITOR_TRIGGER_).timeBased().everyMinutes(15).create();
        }
      } catch (_) {
        console.warn('ROSTER_MONITOR_TRIGGER_SETUP_FAILED');
      }
    }
    const previous = state.inFlight || state;
    state.inFlight = {startedAt: now, retryCount: retryOnly ? (previous.retryCount || 0) + 1 : 0};
    privateDashboardWriteRosterState_(props, PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_, state);
    return now;
  });
  if (startedAt === null) {
    if (retryOnly) return;
    throw new Error('ROSTER_REFRESH_BUSY');
  }
  const name = today.slice(5,7) + today.slice(8,10) + '.xlsx';
  // Pin the approved production parent, rather than accepting a caller/file URL.
  const folderId = '1zs4flckF4uysz55tXkAxojM5-yB6a9sH';
  let converted = null;
  try {
    if (KPICALC_SOURCE_FOLDER_ID_DEFAULT !== folderId || props.getProperty('KPICALC_SOURCE_FOLDER_ID') && props.getProperty('KPICALC_SOURCE_FOLDER_ID') !== folderId) throw new Error('ROSTER_SOURCE_PARENT');
    const files = DriveApp.getFolderById(folderId).getFilesByName(name);
    if (!files.hasNext()) throw new Error('ROSTER_SOURCE_MISSING');
    const file = files.next();
    if (files.hasNext() || file.isTrashed() || file.getMimeType() !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || file.getSize()<1000 || file.getSize()>20000000) throw new Error('ROSTER_SOURCE_IDENTITY');
    const modified = file.getLastUpdated().getTime(), now = Date.now();
    if (Utilities.formatDate(new Date(modified),'Asia/Taipei','yyyy-MM-dd') !== today || modified > now + 300000) throw new Error('ROSTER_SOURCE_DATE');
    const blob = file.getBlob(), bytes = blob.getBytes();
    if (bytes.length !== file.getSize() || bytes[0] !== 80 || bytes[1] !== 75) throw new Error('ROSTER_SOURCE_BYTES');
    const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(function(b) { return ('0'+((b+256)%256).toString(16)).slice(-2); }).join('');
    converted = Drive.Files.create({name:'roster-tmp-'+name,mimeType:'application/vnd.google-apps.spreadsheet'},blob);
    const rosterConfig = privateDashboardRosterTransaction_(function() { return privateDashboardCreateGasBStore_({}).config(); });
    const members = privateDashboardRosterSourceMembers_(SpreadsheetApp.openById(converted.id),name,today,rosterConfig.authority.members);
    DriveApp.getFileById(converted.id).setTrashed(true);
    converted = null;
    return privateDashboardRosterTransaction_(function() {
      const prior = privateDashboardReadRosterState_(props, PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_);
      if (!prior.inFlight || prior.inFlight.startedAt !== startedAt) throw new Error('ROSTER_REFRESH_SUPERSEDED');
      const currentToday = Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd');
      const fresh = DriveApp.getFileById(file.getId()), parents = fresh.getParents();
      let correctParent = false;
      while (parents.hasNext()) { if (parents.next().getId() === folderId) correctParent = true; }
      if (!correctParent || fresh.getName() !== name || fresh.getLastUpdated().getTime() !== modified || fresh.isTrashed() || currentToday !== today) throw new Error('ROSTER_SOURCE_CHANGED');
      const config = privateDashboardCreateGasBStore_({}).config();
      if (JSON.stringify(config) !== JSON.stringify(rosterConfig)) throw new Error('B_CONFIG_CHANGED');
      const native = privateDashboardRows(privateDashboardSheet(PRIVATE_DASHBOARD_USERS_SHEET,PRIVATE_DASHBOARD_USERS_HEADERS),PRIVATE_DASHBOARD_USERS_HEADERS);
      const activeCount = native.filter(function(u) { return u.status === 'active' && PRIVATE_DASHBOARD_B_STORES_.indexOf(String(u.store).replace(/^台北/,'')) >= 0; }).length;
      if (members.length < activeCount * 0.8) throw new Error('ROSTER_SOURCE_COUNT');
      // Preserve explicitly managed supervisor accounts outside the KPI source.
      native.forEach(function(u) { if (privateDashboardIsTrustedEmployee(u.employee_id) && !members.some(function(m) { return m.employeeId === u.employee_id; })) members.push({employeeId:u.employee_id,maskedName:u.masked_name,store:u.store,role:u.role,status:u.status==='active'?'active':'inactive'}); });
      let result = 'up-to-date';
      if (prior.fileId !== file.getId() || prior.sha256 !== hash || config.authority.validUntil-Date.now() < 24*60*60*1000) {
        privateDashboardSyncRoster({adminSecret:payload.adminSecret,members:members});
        result = 'updated';
      }
      const updated = privateDashboardCreateGasBStore_({}).config();
      if (updated.authority.validUntil <= Date.now()) throw new Error('ROSTER_RENEWAL_FAILED');
      const triggers = ScriptApp.getProjectTriggers().filter(function(t) { return t.getHandlerFunction() === PRIVATE_DASHBOARD_ROSTER_TRIGGER_; });
      if (!triggers.length) ScriptApp.newTrigger(PRIVATE_DASHBOARD_ROSTER_TRIGGER_).timeBased().everyHours(6).create();
      ScriptApp.getProjectTriggers().filter(function(t) { return t.getHandlerFunction() === 'refreshNorth12BRoster'; }).forEach(function(t) { ScriptApp.deleteTrigger(t); });
      const now = Date.now();
      privateDashboardWriteRosterState_(props, PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_, {
        lastAttempt: now, lastSuccess: now, result: result, sourceDate: today, fileId: file.getId(), sha256: hash
      });
      return {status:'ok',result:result,validUntil:updated.authority.validUntil,automatic:true};
    });
  } catch (err) {
    privateDashboardRosterTransaction_(function() {
      const state = privateDashboardReadRosterState_(props, PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_);
      if (!state.inFlight || state.inFlight.startedAt !== startedAt) return;
      state.lastAttempt = Date.now(); state.result = 'failed';
      state.errorCode = privateDashboardRosterErrorCode_(String(err.message));
      state.retryCount = state.inFlight.retryCount;
      delete state.inFlight;
      privateDashboardWriteRosterState_(props, PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_, state);
    });
    throw new Error('ROSTER_REFRESH_FAILED');
  } finally {
    if (converted) {
      try { DriveApp.getFileById(converted.id).setTrashed(true); }
      catch (_) { console.warn('ROSTER_TEMP_CLEANUP_FAILED'); }
    }
  }
}

function refreshNorth12BRoster_() {
  // Time trigger runs as the same Daily owner using its existing admin secret.
  // The trailing underscore also prevents anonymous HtmlService RPC access.
  return privateDashboardRefreshRoster_({adminSecret:privateDashboardProperties().getProperty('DASHBOARD_ADMIN_SECRET')});
}

function privateDashboardRosterAlert_(state, authority, authorityError, setupError, now) {
  const running = state.inFlight && now < state.inFlight.startedAt + PRIVATE_DASHBOARD_ROSTER_LEASE_;
  const failure = state.inFlight && !running ? 'ROSTER_REFRESH_INTERRUPTED'
    : state.result === 'failed' ? privateDashboardRosterErrorCode_(state.errorCode) : null;
  if (authorityError) return {level: '狀態異常', code: authorityError};
  if (authority.effectiveAt > now) return {level: '狀態異常', code: 'ROSTER_NOT_EFFECTIVE'};
  const code = setupError || failure;
  const remaining = authority.validUntil - now;
  if (remaining <= 0) return {level: '已到期', code: code || 'ROSTER_EXPIRED'};
  if (remaining <= 6 * PRIVATE_DASHBOARD_ROSTER_HOUR_) return {level: '即將到期', code: code || 'ROSTER_EXPIRING'};
  if (remaining <= 18 * PRIVATE_DASHBOARD_ROSTER_HOUR_) return {level: '到期預警', code: code || 'ROSTER_EXPIRING'};
  if (!running && setupError) return {level: '續期異常', code: setupError};
  // The daily file may not exist yet during the overnight scheduled run.
  if (!running && failure && failure !== 'ROSTER_SOURCE_MISSING' && privateDashboardRosterNextRetry_(state) === null) {
    return {level: '續期異常', code: failure};
  }
  if (!running && now - (state.lastAttempt || authority.effectiveAt) >= 8 * PRIVATE_DASHBOARD_ROSTER_HOUR_) {
    return {level: '續期異常', code: 'ROSTER_TIMER_STALE'};
  }
  return null;
}

function privateDashboardNotifyRosterHealth_(props, adminConfigured) {
  let setupError = adminConfigured ? null : 'ROSTER_ADMIN_CONFIGURATION_REQUIRED';
  if (!setupError) {
    try {
      if (!ScriptApp.getProjectTriggers().some(function(t) { return t.getHandlerFunction() === PRIVATE_DASHBOARD_ROSTER_TRIGGER_; })) {
        setupError = 'ROSTER_TIMER_MISSING';
      }
    } catch (_) {
      setupError = 'ROSTER_TIMER_STATUS_UNAVAILABLE';
    }
  }
  const notice = privateDashboardRosterTransaction_(function() {
    let state, authority, authorityError;
    try { state = privateDashboardReadRosterState_(props, PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_); }
    catch (err) {
      state = {result: 'failed', errorCode: 'ROSTER_SYNC_STATE_INVALID'};
    }
    try { authority = privateDashboardCreateGasBStore_({}).config().authority; }
    catch (err) { authorityError = privateDashboardRosterErrorCode_(String(err.message)); }
    const now = Date.now();
    const alert = privateDashboardRosterAlert_(state, authority, authorityError, setupError, now);
    if (!alert) return null;
    const validUntil = authority ? authority.validUntil : null;
    const key = JSON.stringify([alert.level, validUntil, alert.level === '續期異常' ? state.lastSuccess || null : null]);
    const record = privateDashboardReadRosterState_(props, PRIVATE_DASHBOARD_ROSTER_MONITOR_KEY_);
    if (record.lastSentKey === key || (record.pendingAt && now < record.pendingAt + PRIVATE_DASHBOARD_ROSTER_LEASE_)) return null;
    record.pendingAt = now;
    privateDashboardWriteRosterState_(props, PRIVATE_DASHBOARD_ROSTER_MONITOR_KEY_, record);
    return {alert: alert, key: key, claimedAt: now, validUntil: validUntil, state: state};
  });
  if (!notice) return;

  function stamp(value) {
    return Number.isSafeInteger(value) && value > 0
      ? Utilities.formatDate(new Date(value), 'Asia/Taipei', 'yyyy/MM/dd HH:mm') : '未取得';
  }
  const state = notice.state;
  const sourceDate = /^\d{4}-\d{2}-\d{2}$/.test(state.sourceDate || '') ? state.sourceDate : '未取得';
  const retry = privateDashboardRosterNextRetry_(state);
  const nextStep = /^(ROSTER_TIMER_|ROSTER_ADMIN_CONFIGURATION_REQUIRED$)/.test(notice.alert.code)
    ? '請檢查正式 Apps Script 續期觸發器及最近執行紀錄。'
    : '請核對當日正式 KPI 來源及續期紀錄，確認後可從人員管理更新名冊。';
  const body = [
    '北一二B 營運中心登入名冊' + notice.alert.level + '。',
    '授權到期（台灣時間）｜' + stamp(notice.validUntil),
    '最近檢查｜' + stamp(state.lastAttempt),
    '最近成功｜' + stamp(state.lastSuccess),
    '最近成功的來源日期｜' + sourceDate,
    '錯誤或狀態代碼｜' + notice.alert.code,
    '下次快速重試｜' + (retry ? stamp(retry) : '依原續期排程檢查'),
    nextStep
  ].join('\n');
  let result = 'sent';
  // Mail I/O runs outside the roster lock used by login and session reads.
  try {
    const email = String(props.getProperty('DASHBOARD_NOTIFY_EMAIL') || '').trim();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email) || /^CHANGE_ME/i.test(email)) {
      result = 'ROSTER_NOTIFY_EMAIL_REQUIRED';
    } else if (MailApp.getRemainingDailyQuota() < 1) {
      result = 'ROSTER_NOTIFY_QUOTA_EXHAUSTED';
    } else {
      MailApp.sendEmail(email, '北一二B｜登入名冊' + notice.alert.level, body);
    }
  } catch (_) {
    result = 'ROSTER_NOTIFY_SEND_FAILED';
  }
  privateDashboardRosterTransaction_(function() {
    const record = privateDashboardReadRosterState_(props, PRIVATE_DASHBOARD_ROSTER_MONITOR_KEY_);
    if (record.pendingAt !== notice.claimedAt) return;
    delete record.pendingAt;
    record.result = result;
    if (result === 'sent') record.lastSentKey = notice.key;
    privateDashboardWriteRosterState_(props, PRIVATE_DASHBOARD_ROSTER_MONITOR_KEY_, record);
  });
  if (result !== 'sent') console.warn(result);
}

function monitorNorth12BRoster_() {
  if (PRIVATE_DASHBOARD_GAS_AUTH_RELEASE_ENABLED_ !== true || PRIVATE_DASHBOARD_GAS_PASSWORD_ENABLED_ !== true) return;
  privateDashboardRequireAuthOwner_();
  const props = privateDashboardProperties();
  const adminSecret = props.getProperty('DASHBOARD_ADMIN_SECRET');
  const adminConfigured = Boolean(adminSecret && !/^CHANGE_ME/i.test(adminSecret));
  try {
    const due = privateDashboardRosterNextRetry_(privateDashboardReadRosterState_(props, PRIVATE_DASHBOARD_ROSTER_SYNC_KEY_));
    if (adminConfigured && due !== null && due <= Date.now()) {
      privateDashboardRefreshRoster_({adminSecret: adminSecret}, true);
    }
  } catch (err) {
    if (err.message !== 'ROSTER_REFRESH_FAILED') console.warn('ROSTER_MONITOR_RETRY_FAILED');
  }
  privateDashboardNotifyRosterHealth_(props, adminConfigured);
}
