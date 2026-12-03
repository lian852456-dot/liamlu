'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');

const path = require('node:path');
const modulePath = path.join(__dirname, '../gas/DashboardRosterSync.gs');
const codePath = path.join(__dirname, '../gas/Code.gs');
const rosterSource = fs.readFileSync(modulePath, 'utf8');
const codeSource = fs.readFileSync(codePath, 'utf8');
const STORES = ['酒泉', '永吉', '復興南', '杭州南', '萬大', '通化', '大稻埕', '三創', '六張犁'];
const FOLDER = '1zs4flckF4uysz55tXkAxojM5-yB6a9sH';
const TODAY = '2026-10-10';
const YESTERDAY = '2026-10-09';
const CLOCK = Date.parse(TODAY + 'T04:00:00Z');
const CONFIG = 'DASHBOARD_AUTH_B_CONFIG_V1';
const SYNC_STATE = 'DASHBOARD_ROSTER_SYNC_V1';
const MONITOR_STATE = 'DASHBOARD_ROSTER_MONITOR_V1';
const LEGACY_TRIGGER = 'refreshNorth12BRoster';
const CURRENT_TRIGGER = 'refreshNorth12BRoster_';
const MONITOR_TRIGGER = 'monitorNorth12BRoster_';
const OTHER_TRIGGER = 'unrelatedExistingTrigger';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const ADMIN_EMAIL = 'roster-admin@example.test';

function extractFunction(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, 'missing ' + name);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('unterminated ' + name);
}

const kpiCalcParseMeta = extractFunction(codeSource, 'kpiCalcParseMeta');

function makeMetaRows(period = '2026/10/01 ~ 10/09') {
  const rows = Array.from({ length: 10 }, () => Array(12).fill(''));
  rows[0][0] = period;
  return rows;
}

function makeDetailRows({ period = '2026/10/01 ~ 10/09', duplicate = false, foreignStore = false } = {}) {
  const rows = makeMetaRows(period);
  STORES.forEach((store, index) => {
    const row = Array(8).fill('');
    row[1] = '北一二B';
    row[3] = foreignStore && index === STORES.length - 1 ? '外區' : store;
    row[4] = '店長';
    row[5] = duplicate && index === STORES.length - 1 ? 'SYNTH001' : 'SYNTH' + String(index + 1).padStart(3, '0');
    row[6] = '測試員' + (index + 1);
    rows.push(row);
  });
  return rows;
}

function makeByStoreRows({ period = '2026/10/01 ~ 10/09' } = {}) {
  const rows = makeMetaRows(period);
  STORES.forEach((store, index) => {
    rows.push(['來源 / 北一二B / ' + store, '', '']);
    rows.push(['SYNTH' + String(index + 1).padStart(3, '0'), '測試員' + (index + 1), 1]);
  });
  return rows;
}

function sheetFromRows(rows) {
  return {
    getLastRow: () => rows.length,
    getDataRange: () => ({ getValues: () => rows.map((row) => row.slice()) }),
    getRange: (r, c, h, w) => ({
      getValues: () => Array.from({ length: h }, (_, i) =>
        Array.from({ length: w }, (_, j) => rows[r + i - 1]?.[c + j - 1] ?? ''))
    })
  };
}

function parserFixture({ detail = true, period = '2026/10/01 ~ 10/09', personPeriod = period, summary = false, duplicate = false, foreignStore = false } = {}) {
  const storeRows = makeMetaRows(period);
  const dataRows = detail ? makeDetailRows({ period: personPeriod, duplicate, foreignStore }) : makeByStoreRows({ period: personPeriod });
  const periodSheetName = summary ? '上線數KPI_達成率' : '上線數KPI_店點達成率_明細';
  const sheets = {
    [periodSheetName]: sheetFromRows(storeRows),
    ...(detail ? { '上線數KPI_個人達成率_明細': sheetFromRows(dataRows) } : { '上線數KPI_個人達成率_店點': sheetFromRows(dataRows) })
  };
  const context = vm.createContext({
    Date,
    Utilities: {
      formatDate: () => YESTERDAY
    },
    console
  });
  const declarations = `
    const PRIVATE_DASHBOARD_B_STORES_ = ${JSON.stringify(STORES)};
    const KPICALC_SOURCE_FOLDER_ID_DEFAULT = ${JSON.stringify(FOLDER)};
    function privateDashboardCleanEmployeeId(value) {
      const id = String(value || '').trim();
      if (!/^[A-Z0-9_]+$/.test(id)) throw new Error('SYNTHETIC_BAD_EMPLOYEE_ID');
      return id;
    }
  `;
  vm.runInContext(declarations + kpiCalcParseMeta + '\n' + rosterSource, context, { filename: modulePath });
  context.__spreadsheet = { getSheetByName: (name) => sheets[name] || null };
  return { context, sheets };
}

function parseMembers(options) {
  const f = parserFixture(options);
  return f.context.privateDashboardRosterSourceMembers_(f.context.__spreadsheet, '1010.xlsx', TODAY);
}

function makeConfig(validUntil = CLOCK + 6 * 60 * 60 * 1000) {
  return {
    v: 1,
    owner: 'SYNTHETIC_OWNER',
    epoch: 4,
    verifier: { algorithm: 'PBKDF2-HMAC-SHA256', iterations: 600000, salt: 'ab'.repeat(16), digest: 'cd'.repeat(32) },
    authority: {
      version: 7,
      sourceHash: 'ef'.repeat(32),
      effectiveAt: CLOCK - 1000,
      validUntil,
      members: Object.fromEntries(STORES.map((store, i) => ['OLD' + i, store]))
    }
  };
}

function refreshFixture({
  source = 'detail', period = '2026/10/01 ~ 10/09', filePresent = true, oldModified = false,
  parent = FOLDER, config = makeConfig(), recheckParents = [FOLDER], recheckName = '1010.xlsx',
  recheckModified = null, nativeMembers = [], recheckHook = null,
  handlers = [LEGACY_TRIGGER, OTHER_TRIGGER], owner = true, enabled = true, notifyEmail = ADMIN_EMAIL,
  quota = 10, sendHook = null, sourceHook = null, failMonitorSetup = false
} = {}) {
  const props = new Map([
    [CONFIG, JSON.stringify(config)],
    ['DASHBOARD_AUTH_OWNER_SCRIPT_ID', 'SYNTHETIC_OWNER'],
    ['DASHBOARD_ADMIN_SECRET', 'SYNTHETIC_ADMIN'],
    ['DASHBOARD_NOTIFY_EMAIL', notifyEmail],
    ['KPICALC_SOURCE_FOLDER_ID', parent]
  ]);
  let now = CLOCK;
  let driveLookups = 0;
  let convertedTrashes = 0;
  const makeTrigger = (handler) => ({ getHandlerFunction: () => handler });
  const triggers = handlers.map(makeTrigger);
  const createdTriggers = [];
  const deletedTriggers = [];
  const mails = [];
  const warnings = [];
  const bytes = Buffer.alloc(1024, 7);
  bytes[0] = 80;
  bytes[1] = 75;
  const modified = oldModified ? Date.parse('2026-10-09T04:00:00Z') : CLOCK;
  const finalModified = recheckModified === null ? modified : recheckModified;
  const sourceRows = source === 'detail' ? makeDetailRows({ period }) : makeByStoreRows({ period });
  const sourceSheets = {
    '上線數KPI_店點達成率_明細': sheetFromRows(makeMetaRows(period)),
    ...(source === 'detail'
      ? { '上線數KPI_個人達成率_明細': sheetFromRows(sourceRows) }
      : { '上線數KPI_個人達成率_店點': sheetFromRows(sourceRows) })
  };
  const sourceSpreadsheet = { getSheetByName: (name) => sourceSheets[name] || null };
  const file = {
    id: 'SYNTHETIC_SOURCE_FILE',
    getId: function () { return this.id; },
    isTrashed: () => false,
    getMimeType: () => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    getSize: () => bytes.length,
    getLastUpdated: () => new Date(modified),
    getBlob: () => ({ getBytes: () => Array.from(bytes) })
  };
  const iterator = () => {
    let index = 0;
    return { hasNext: () => filePresent && index === 0, next: () => { index += 1; return file; } };
  };
  const context = vm.createContext({
    Date: class FakeDate extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    },
    console: { warn: (...args) => warnings.push(args.join(' ')) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_algorithm, value) => [...crypto.createHash('sha256').update(Buffer.from(value)).digest()],
      formatDate: (value, zone, pattern) => {
        assert.equal(zone, 'Asia/Taipei');
        const local = new Date(Number(value) + 8 * HOUR).toISOString();
        return pattern === 'yyyy/MM/dd HH:mm' ? local.slice(0, 16).replaceAll('-', '/').replace('T', ' ') : local.slice(0, 10);
      }
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => props.get(key) ?? null,
        setProperty: (key, value) => {
          assert.ok(context.__locked, 'property write without the roster lock');
          props.set(key, String(value));
        }
      })
    },
    DriveApp: {
      getFolderById: (id) => {
        assert.ok(!context.__locked, 'Drive lookup under the roster lock');
        driveLookups += 1;
        assert.equal(id, FOLDER);
        if (sourceHook) sourceHook(context, props);
        return { getFilesByName: () => iterator() };
      },
      getFileById: (id) => {
        if (id === file.id) {
          let index = 0;
          return {
            id,
            getParents: () => { if(recheckHook)recheckHook(props); return { hasNext: () => index < recheckParents.length, next: () => ({ getId: () => recheckParents[index++] }) }; },
            getName: () => recheckName,
            getLastUpdated: () => new Date(finalModified),
            isTrashed: () => false
          };
        }
        return { id, setTrashed: (value) => { if (value) convertedTrashes += 1; } };
      }
    },
    Drive: {
      Files: { create: () => ({ id: 'SYNTHETIC_CONVERTED_FILE' }) }
    },
    SpreadsheetApp: { openById: (id) => { assert.equal(id, 'SYNTHETIC_CONVERTED_FILE'); return sourceSpreadsheet; } },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (trigger) => {
        const index = triggers.indexOf(trigger);
        if (index >= 0) { deletedTriggers.push(trigger.getHandlerFunction()); triggers.splice(index, 1); }
      },
      newTrigger: (handler) => {
        function schedule(unit, interval) {
          return { create: () => {
            if (handler === MONITOR_TRIGGER && failMonitorSetup) throw Error('SYNTHETIC_TRIGGER_QUOTA');
            triggers.push(makeTrigger(handler));
            createdTriggers.push({ handler, unit, interval });
          } };
        }
        return { timeBased: () => ({
          everyHours: (interval) => schedule('hours', interval),
          everyMinutes: (interval) => schedule('minutes', interval)
        }) };
      }
    },
    MailApp: {
      getRemainingDailyQuota: () => quota,
      sendEmail: (to, subject, body) => {
        assert.ok(!context.__locked, 'MailApp must run outside the roster lock');
        if (sendHook) sendHook(context);
        mails.push({ to, subject, body });
      }
    }
  });
  const declarations = `
    const PRIVATE_DASHBOARD_GAS_AUTH_RELEASE_ENABLED_ = ${enabled};
    const PRIVATE_DASHBOARD_GAS_PASSWORD_ENABLED_ = true;
    const PRIVATE_DASHBOARD_B_STORES_ = ${JSON.stringify(STORES)};
    const KPICALC_SOURCE_FOLDER_ID_DEFAULT = ${JSON.stringify(FOLDER)};
    const PRIVATE_DASHBOARD_B_CONFIG_KEY_ = ${JSON.stringify(CONFIG)};
    const PRIVATE_DASHBOARD_USERS_SHEET = 'DashboardUsers';
    const PRIVATE_DASHBOARD_USERS_HEADERS = ['employee_id','masked_name','store','role','status','device_id','device_bound_at','last_login_at'];
    function privateDashboardProperties() { return PropertiesService.getScriptProperties(); }
    function privateDashboardRequireAuthOwner_() { if (!${owner}) throw Error('AUTH_OWNER_ONLY'); }
    function privateDashboardAdminAuthorized(payload) {
      if (payload.adminSecret !== 'SYNTHETIC_ADMIN') throw Error('SYNTHETIC_ADMIN_DENIED');
    }
    function privateDashboardCleanEmployeeId(value) { return String(value || '').trim(); }
    function privateDashboardBTrusted_() { return false; }
    globalThis.__nativeMembers = ${JSON.stringify(nativeMembers)};
    function privateDashboardRows() { return globalThis.__nativeMembers; }
    function privateDashboardSheet() { return { getLastRow: () => 1 }; }
    globalThis.__syncCalls = 0;
    globalThis.__rosterWrites = 0;
    function privateDashboardWriteObject() { globalThis.__rosterWrites += 1; }
    function privateDashboardRosterTransaction_(run) {
      if (globalThis.__locked) return run();
      globalThis.__locked = true;
      try { return run(); } finally { globalThis.__locked = false; }
    }
    function privateDashboardCreateGasBStore_() { return { config: () => {
      const config = JSON.parse(privateDashboardProperties().getProperty(${JSON.stringify(CONFIG)}));
      if (!config) throw Error('B_STATE_REQUIRED');
      return config;
    } }; }
    function privateDashboardGasAuthJson_(value) { return JSON.stringify(value); }
    function privateDashboardSyncRoster(payload) {
      privateDashboardAdminAuthorized(payload);
      globalThis.__syncCalls += 1;
      const config = privateDashboardCreateGasBStore_({}).config();
      config.authority.effectiveAt = Date.now();
      config.authority.validUntil = Date.now() + 48 * 60 * 60 * 1000;
      privateDashboardProperties().setProperty(${JSON.stringify(CONFIG)}, JSON.stringify(config));
      return { synced: 9 };
    }
  `;
  vm.runInContext(declarations + kpiCalcParseMeta + '\n' + rosterSource, context, { filename: modulePath });
  return {
    context,
    props,
    mails,
    warnings,
    advance: (ms) => { now += ms; },
    setFilePresent: (present) => { filePresent = present; },
    stats: () => ({ syncCalls: context.__syncCalls, rosterWrites: context.__rosterWrites, driveLookups,
      triggerCreates: createdTriggers.length, createdTriggers: createdTriggers.slice(), convertedTrashes,
      triggerHandlers: triggers.map((trigger) => trigger.getHandlerFunction()), deletedTriggers: deletedTriggers.slice() }),
    fileHash: crypto.createHash('sha256').update(bytes).digest('hex')
  };
}

test('detail source parser returns the complete nine-store roster with masked names', () => {
  const members = parseMembers({ detail: true });
  assert.equal(members.length, 9);
  assert.deepEqual(Array.from(members.map((member) => member.store)).sort(), STORES.slice().sort());
  assert.ok(members.every((member) => member.status === 'active' && /＊/.test(member.maskedName)));
});

test('byStore source parser returns the same nine stores', () => {
  const members = parseMembers({ detail: false });
  assert.equal(members.length, 9);
  assert.deepEqual(Array.from(members.map((member) => member.store)).sort(), STORES.slice().sort());
});

test('a KPI summary can supply the cutoff for a complete roster when the store detail is absent', () => {
  for (const detail of [true, false]) {
    const members = parseMembers({ summary: true, detail });
    assert.equal(members.length, 9);
    assert.deepEqual(Array.from(members, (member) => member.store).sort(), STORES.slice().sort());
  }
});

test('a KPI summary and individual roster must agree on the cutoff', () => {
  assert.throws(() => parseMembers({ summary: true, personPeriod: '2026/10/01 ~ 10/08' }), /ROSTER_SOURCE_DATE/);
  assert.throws(() => parseMembers({ summary: true, period: '2026/10/01 ~ 10/08' }), /ROSTER_SOURCE_DATE/);
});

const STORE_CODES = ['DNB10062','DNB10082','DNB10094','DNB10146','DNB10168','DNB10174','DNB10284','DNB10307','DNB10440'];
function attributionFixture() {
  const f = parserFixture(), rows = makeDetailRows(), storeRows = makeMetaRows();
  rows[11][3] = '通化'; // Same employee, performance attributed to another existing store.
  STORES.forEach((store, i) => storeRows.push(['北一區','北一二區','北一二B',STORE_CODES[i],'台北'+store]));
  f.sheets['上線數KPI_個人達成率_明細'] = sheetFromRows(rows);
  f.sheets['上線數KPI_店點達成率_明細'] = sheetFromRows(storeRows);
  const approved = Object.fromEntries(STORES.map((store, i) => ['SYNTH'+String(i+1).padStart(3,'0'),store]));
  return {...f, rows, storeRows, approved, parse: (members=approved) =>
    f.context.privateDashboardRosterSourceMembers_(f.context.__spreadsheet,'1010.xlsx',TODAY,members)};
}

test('same complete employee set can retain approved stores when performance attribution empties one store', () => {
  const f = attributionFixture(), members = f.parse();
  assert.equal(members.length, 9);
  assert.deepEqual(Array.from(members, m => [m.employeeId,m.store]),Object.entries(f.approved));
  assert.ok(members.every(m => /＊/.test(m.maskedName) && m.status === 'active'));
});

test('attribution recovery rejects missing, new or duplicate employees and never accepts a partial approval set', () => {
  for (const change of [f=>f.rows.pop(), f=>{f.rows[11][5]='SYNTH_NEW';},
    f=>{f.rows[11][5]=f.rows[10][5];}, f=>{delete f.approved.SYNTH009;},
    f=>{f.approved.SYNTH_NEW='永吉';}]) {
    const f=attributionFixture();change(f);
    assert.throws(()=>f.parse(),/ROSTER_SOURCE_MEMBER|B_COMPLETE_ROSTER_REQUIRED/);
  }
  const f=attributionFixture();assert.throws(()=>f.parse(null),/B_COMPLETE_ROSTER_REQUIRED/);
});

test('attribution recovery requires all nine current store rows with exact region and store codes', () => {
  for (const change of [f=>f.storeRows.pop(), f=>{f.storeRows[11][3]='DNB_WRONG';},
    f=>{f.storeRows[11][2]='北一二A';}, f=>f.storeRows.push([...f.storeRows[11]])]) {
    const f=attributionFixture();change(f);
    assert.throws(()=>f.parse(),/B_COMPLETE_ROSTER_REQUIRED/);
  }
});

test('a summary cannot supply the store codes required for attribution recovery', () => {
  const f = attributionFixture();
  f.sheets['上線數KPI_達成率'] = f.sheets['上線數KPI_店點達成率_明細'];
  delete f.sheets['上線數KPI_店點達成率_明細'];
  assert.throws(() => f.parse(), /B_COMPLETE_ROSTER_REQUIRED/);
});

test('source parser rejects duplicate employee IDs, foreign stores, and incomplete rosters', () => {
  assert.throws(() => parseMembers({ duplicate: true }), /ROSTER_SOURCE_MEMBER/);
  assert.throws(() => parseMembers({ foreignStore: true }), /ROSTER_SOURCE_MEMBER/);
  assert.throws(() => parseMembers({ detail: true, period: '2026/10/01 ~ 10/08' }), /ROSTER_SOURCE_DATE/);
});

test('refresh rejects missing or stale Drive sources before roster sync and renewal', () => {
  for (const options of [{ filePresent: false }, { oldModified: true }]) {
    const fixture = refreshFixture(options);
    const before = fixture.props.get(CONFIG);
    assert.throws(() => fixture.context.privateDashboardRefreshRoster_({ adminSecret: 'SYNTHETIC_ADMIN' }), /ROSTER_REFRESH_FAILED/);
    const stats = fixture.stats();
    assert.equal(stats.syncCalls, 0);
    assert.equal(stats.rosterWrites, 0);
    assert.equal(fixture.props.get(CONFIG), before);
    assert.equal(JSON.parse(fixture.props.get(SYNC_STATE)).result, 'failed');
  }
});

test('refresh rejects a non-approved source parent before Drive access', () => {
  const fixture = refreshFixture({ parent: 'SYNTHETIC_WRONG_PARENT' });
  assert.throws(() => fixture.context.privateDashboardRefreshRoster_({ adminSecret: 'SYNTHETIC_ADMIN' }), /ROSTER_REFRESH_FAILED/);
  assert.equal(fixture.stats().driveLookups, 0);
  assert.equal(fixture.stats().syncCalls, 0);
  assert.equal(JSON.parse(fixture.props.get(SYNC_STATE)).result, 'failed');
});

test('refresh rejects a moved or changed source during the locked recheck without renewal', () => {
  const cases = [
    { recheckParents: ['SYNTHETIC_OTHER_PARENT'] },
    { recheckName: '1009.xlsx' },
    { recheckModified: CLOCK - 60 * 1000 }
  ];
  for (const options of cases) {
    const fixture = refreshFixture(options);
    const before = fixture.props.get(CONFIG);
    assert.throws(() => fixture.context.privateDashboardRefreshRoster_({ adminSecret: 'SYNTHETIC_ADMIN' }), /ROSTER_REFRESH_FAILED/);
    assert.equal(fixture.stats().syncCalls, 0);
    assert.equal(fixture.props.get(CONFIG), before);
  }
});

test('a concurrent approved roster or verifier change rejects the captured parse before synchronization', () => {
  const fixture=refreshFixture({recheckHook:props=>{const config=JSON.parse(props.get(CONFIG));config.epoch++;props.set(CONFIG,JSON.stringify(config));}});
  assert.throws(()=>fixture.context.privateDashboardRefreshRoster_({adminSecret:'SYNTHETIC_ADMIN'}),/ROSTER_REFRESH_FAILED/);
  assert.equal(fixture.stats().syncCalls,0);assert.equal(fixture.stats().rosterWrites,0);
  assert.equal(JSON.parse(fixture.props.get(CONFIG)).epoch,5);
});

test('refresh rejects a source roster that drops below the active native baseline', () => {
  const nativeMembers = Array.from({ length: 20 }, (_, index) => ({
    employee_id: 'NATIVE' + String(index).padStart(3, '0'),
    status: 'active',
    store: STORES[index % STORES.length]
  }));
  const fixture = refreshFixture({ nativeMembers });
  const before = fixture.props.get(CONFIG);
  assert.throws(() => fixture.context.privateDashboardRefreshRoster_({ adminSecret: 'SYNTHETIC_ADMIN' }), /ROSTER_REFRESH_FAILED/);
  assert.equal(fixture.stats().syncCalls, 0);
  assert.equal(fixture.props.get(CONFIG), before);
});

test('refresh migrates only the legacy timer and installs the monitor once', () => {
  const fixture = refreshFixture();
  assert.equal(typeof fixture.context.refreshNorth12BRoster_, 'function');
  assert.equal(typeof fixture.context.refreshNorth12BRoster, 'undefined');
  fixture.context.privateDashboardRefreshRoster_({ adminSecret: 'SYNTHETIC_ADMIN' });
  const first = fixture.stats();
  assert.deepEqual(first.deletedTriggers, [LEGACY_TRIGGER]);
  assert.deepEqual(first.createdTriggers, [
    { handler: MONITOR_TRIGGER, unit: 'minutes', interval: 15 },
    { handler: CURRENT_TRIGGER, unit: 'hours', interval: 6 }
  ]);
  assert.deepEqual(first.triggerHandlers.sort(), [CURRENT_TRIGGER, MONITOR_TRIGGER, OTHER_TRIGGER].sort());
  assert.equal(fixture.context.privateDashboardRosterSyncStatus_().automatic, true);
  assert.equal(fixture.context.privateDashboardRosterSyncStatus_().monitoring, true);
  fixture.context.privateDashboardRefreshRoster_({ adminSecret: 'SYNTHETIC_ADMIN' });
  const second = fixture.stats();
  assert.deepEqual(second.deletedTriggers, [LEGACY_TRIGGER], 'legacy migration runs once');
  assert.equal(second.triggerCreates, 2, 'private handlers are not duplicated');
  assert.deepEqual(second.triggerHandlers.sort(), [CURRENT_TRIGGER, MONITOR_TRIGGER, OTHER_TRIGGER].sort());
});

test('successful refresh schedules regular checks and a valid no-op keeps authority expiry unchanged', () => {
  const fixture = refreshFixture();
  fixture.context.privateDashboardRefreshRoster_({ adminSecret: 'SYNTHETIC_ADMIN' });
  const afterFirst = fixture.stats();
  assert.equal(afterFirst.syncCalls, 1);
  assert.equal(afterFirst.triggerCreates, 2);
  assert.equal(afterFirst.convertedTrashes, 1);

  const longExpiry = CLOCK + 36 * 60 * 60 * 1000;
  const config = JSON.parse(fixture.props.get(CONFIG));
  config.authority.validUntil = longExpiry;
  fixture.props.set(CONFIG, JSON.stringify(config));
  fixture.context.privateDashboardRefreshRoster_({ adminSecret: 'SYNTHETIC_ADMIN' });
  const afterSecond = fixture.stats();
  assert.equal(afterSecond.syncCalls, 1, 'same source and >24h authority must be a no-op');
  assert.equal(afterSecond.triggerCreates, 2, 'existing timers must not be duplicated');
  assert.equal(JSON.parse(fixture.props.get(CONFIG)).authority.validUntil, longExpiry);
});

function setSyncState(fixture, overrides = {}) {
  fixture.props.set(SYNC_STATE, JSON.stringify({
    lastAttempt: CLOCK, lastSuccess: CLOCK - HOUR, sourceDate: TODAY, result: 'up-to-date', ...overrides
  }));
}

test('the monitor installs even if the scheduled renewal cannot open its source', () => {
  const f = refreshFixture({ filePresent: false, handlers: [CURRENT_TRIGGER, OTHER_TRIGGER] });
  const before = f.props.get(CONFIG);
  assert.throws(() => f.context.refreshNorth12BRoster_(), /ROSTER_REFRESH_FAILED/);
  assert.deepEqual(f.stats().createdTriggers, [{ handler: MONITOR_TRIGGER, unit: 'minutes', interval: 15 }]);
  assert.equal(f.context.privateDashboardRosterSyncStatus_().nextRetryAt, CLOCK + 15 * MINUTE);
  assert.equal(f.context.privateDashboardRosterSyncStatus_().lastSuccess, null);
  assert.equal(f.props.get(CONFIG), before);
  assert.equal(f.mails.length, 0);
});

test('monitor setup failure keeps the regular renewal working and reports the missing monitor', () => {
  const f = refreshFixture({ failMonitorSetup: true });
  assert.equal(f.context.refreshNorth12BRoster_().status, 'ok');
  assert.deepEqual(f.warnings, ['ROSTER_MONITOR_TRIGGER_SETUP_FAILED']);
  assert.equal(f.context.privateDashboardRosterSyncStatus_().automatic, true);
  assert.equal(f.context.privateDashboardRosterSyncStatus_().monitoring, false);
});

test('18-hour warning, 6-hour escalation, and expiry each send once per authority deadline', () => {
  const f = refreshFixture({ config: makeConfig(CLOCK + 18 * HOUR + 1), handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER] });
  setSyncState(f);
  const before = f.props.get(CONFIG);
  f.context.monitorNorth12BRoster_();
  assert.equal(f.mails.length, 0);
  f.advance(1);
  f.context.monitorNorth12BRoster_();
  f.context.monitorNorth12BRoster_();
  assert.equal(f.mails.length, 1);
  assert.match(f.mails[0].body, /授權到期（台灣時間）｜2026\/10\/11 06:00/);
  assert.match(f.mails[0].body, /最近成功的來源日期｜2026-10-10/);
  assert.match(f.mails[0].body, /ROSTER_EXPIRING/);
  assert.doesNotMatch(f.mails[0].body, /SYNTHETIC|OLD0|ef{2}/);
  f.advance(12 * HOUR);
  f.context.monitorNorth12BRoster_();
  f.context.monitorNorth12BRoster_();
  f.advance(6 * HOUR);
  f.context.monitorNorth12BRoster_();
  f.context.monitorNorth12BRoster_();
  assert.deepEqual(f.mails.map((m) => [m.to, m.subject]), [
    [ADMIN_EMAIL, '北一二B｜登入名冊到期預警'],
    [ADMIN_EMAIL, '北一二B｜登入名冊即將到期'],
    [ADMIN_EMAIL, '北一二B｜登入名冊已到期']
  ]);
  assert.equal(f.props.get(CONFIG), before);
  assert.equal(f.stats().driveLookups, 0);
});

test('transient renewal failure backs off for 15 and 60 minutes and stops after two retries', () => {
  const f = refreshFixture({ filePresent: false, config: makeConfig(CLOCK + 36 * HOUR), handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER] });
  setSyncState(f);
  const before = f.props.get(CONFIG);
  assert.throws(() => f.context.refreshNorth12BRoster_(), /ROSTER_REFRESH_FAILED/);
  f.advance(15 * MINUTE - 1);
  f.context.monitorNorth12BRoster_();
  assert.equal(f.stats().driveLookups, 1);
  f.advance(1);
  f.context.monitorNorth12BRoster_();
  f.context.monitorNorth12BRoster_();
  assert.equal(f.stats().driveLookups, 2);
  assert.equal(f.context.privateDashboardRosterSyncStatus_().nextRetryAt, CLOCK + 75 * MINUTE);
  f.advance(60 * MINUTE);
  f.context.monitorNorth12BRoster_();
  f.advance(90 * MINUTE);
  f.context.monitorNorth12BRoster_();
  assert.equal(f.stats().driveLookups, 3);
  assert.equal(f.context.privateDashboardRosterSyncStatus_().lastSuccess, CLOCK - HOUR);
  assert.equal(f.context.privateDashboardRosterSyncStatus_().nextRetryAt, null);
  assert.equal(f.props.get(CONFIG), before);
  assert.equal(f.stats().syncCalls, 0);
  assert.equal(f.mails.length, 0, 'overnight missing source alone must not send an early warning');
});

test('a newly arrived official report can renew through the existing guarded retry and clear the backoff', () => {
  const f = refreshFixture({ filePresent: false, handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER] });
  assert.throws(() => f.context.refreshNorth12BRoster_(), /ROSTER_REFRESH_FAILED/);
  f.setFilePresent(true);
  f.advance(15 * MINUTE);
  f.context.monitorNorth12BRoster_();
  const updated = JSON.parse(f.props.get(CONFIG));
  assert.equal(updated.authority.validUntil, CLOCK + 15 * MINUTE + 48 * HOUR);
  assert.equal(f.context.privateDashboardRosterSyncStatus_().result, 'updated');
  assert.equal(f.context.privateDashboardRosterSyncStatus_().nextRetryAt, null);
  assert.equal(f.stats().syncCalls, 1);
  assert.equal(f.mails.length, 0);
});

test('invalid official dates alert immediately and cannot extend authority through a fast retry', () => {
  const f = refreshFixture({ period: '2026/10/01 ~ 10/08', config: makeConfig(CLOCK + 40 * HOUR), handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER] });
  const before = f.props.get(CONFIG);
  assert.throws(() => f.context.refreshNorth12BRoster_(), /ROSTER_REFRESH_FAILED/);
  f.context.monitorNorth12BRoster_();
  f.advance(75 * MINUTE);
  f.context.monitorNorth12BRoster_();
  assert.equal(f.mails.length, 1);
  assert.match(f.mails[0].body, /ROSTER_SOURCE_DATE/);
  assert.equal(f.stats().driveLookups, 1);
  assert.equal(f.stats().syncCalls, 0);
  assert.equal(f.props.get(CONFIG), before);
});

test('missing, missed, and unreadable authority checks report separate safe codes', () => {
  for (const [options, lastAttempt, code] of [
    [{ handlers: [MONITOR_TRIGGER] }, CLOCK, 'ROSTER_TIMER_MISSING'],
    [{ handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER] }, CLOCK - 8 * HOUR, 'ROSTER_TIMER_STALE'],
    [{ handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER], config: null }, CLOCK, 'B_STATE_REQUIRED']
  ]) {
    const f = refreshFixture({ config: makeConfig(CLOCK + 36 * HOUR), ...options });
    setSyncState(f, { lastAttempt });
    f.context.monitorNorth12BRoster_();
    assert.equal(f.mails.length, 1);
    assert.ok(f.mails[0].body.includes(code), code);
    assert.equal(f.stats().driveLookups, 0);
  }
});

test('a missing administrator setting alerts without attempting an unauthorized retry', () => {
  const f = refreshFixture({ config: makeConfig(CLOCK + 36 * HOUR), handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER] });
  setSyncState(f, { result: 'failed', errorCode: 'ROSTER_SOURCE_MISSING' });
  f.props.delete('DASHBOARD_ADMIN_SECRET');
  f.advance(15 * MINUTE);
  f.context.monitorNorth12BRoster_();
  assert.equal(f.mails.length, 1);
  assert.match(f.mails[0].body, /ROSTER_ADMIN_CONFIGURATION_REQUIRED/);
  assert.equal(f.stats().driveLookups, 0);
  assert.equal(f.stats().syncCalls, 0);
});

test('a stuck execution can be reclaimed, while an active retry blocks a competing renewal', () => {
  const f = refreshFixture({
    config: makeConfig(CLOCK + 36 * HOUR), handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER],
    sourceHook: (ctx) => assert.throws(() => ctx.refreshNorth12BRoster_(), /ROSTER_REFRESH_BUSY/)
  });
  setSyncState(f, { inFlight: { startedAt: CLOCK, retryCount: 0 } });
  f.advance(10 * MINUTE);
  f.context.monitorNorth12BRoster_();
  assert.equal(f.stats().driveLookups, 0);
  f.advance(5 * MINUTE);
  f.context.monitorNorth12BRoster_();
  assert.equal(f.stats().driveLookups, 1);
  assert.equal(f.stats().syncCalls, 1);
  assert.equal(JSON.parse(f.props.get(SYNC_STATE)).inFlight, undefined);
});

test('mail failure remains pending for the next monitor check, and concurrent mail claims cannot duplicate a send', () => {
  let failures = 0;
  const f = refreshFixture({ handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER], sendHook: (ctx) => {
    ctx.monitorNorth12BRoster_();
    if (failures++ === 0) throw Error('SYNTHETIC_RAW_MAIL_ERROR');
  } });
  setSyncState(f);
  f.context.monitorNorth12BRoster_();
  assert.equal(f.mails.length, 0);
  assert.deepEqual(f.warnings, ['ROSTER_NOTIFY_SEND_FAILED']);
  assert.equal(JSON.parse(f.props.get(MONITOR_STATE)).lastSentKey, undefined);
  f.advance(15 * MINUTE);
  f.context.monitorNorth12BRoster_();
  f.context.monitorNorth12BRoster_();
  assert.equal(f.mails.length, 1);
  assert.equal(failures, 2);
  assert.equal(JSON.parse(f.props.get(MONITOR_STATE)).result, 'sent');
});

test('an absent or list-like notification setting cannot route mail somewhere else', () => {
  for (const notifyEmail of ['', 'OTHER,roster-admin@example.test']) {
    const f = refreshFixture({ handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER], notifyEmail });
    setSyncState(f);
    f.context.monitorNorth12BRoster_();
    assert.equal(f.mails.length, 0);
    assert.deepEqual(f.warnings, ['ROSTER_NOTIFY_EMAIL_REQUIRED']);
    f.props.set('DASHBOARD_NOTIFY_EMAIL', ADMIN_EMAIL);
    f.advance(15 * MINUTE);
    f.context.monitorNorth12BRoster_();
    assert.equal(f.mails.length, 1);
    assert.equal(f.mails[0].to, ADMIN_EMAIL);
  }
});

test('an exhausted mail quota retains the alert without calling sendEmail', () => {
  const f = refreshFixture({ handlers: [CURRENT_TRIGGER, MONITOR_TRIGGER], quota: 0 });
  setSyncState(f);
  f.context.monitorNorth12BRoster_();
  assert.equal(f.mails.length, 0);
  assert.deepEqual(f.warnings, ['ROSTER_NOTIFY_QUOTA_EXHAUSTED']);
  assert.equal(JSON.parse(f.props.get(MONITOR_STATE)).lastSentKey, undefined);
});

test('a disabled or non-owner monitor cannot access sources, create triggers, or send mail', () => {
  for (const [options, shouldThrow] of [[{ enabled: false }, false], [{ owner: false }, true]]) {
    const f = refreshFixture(options);
    if (shouldThrow) assert.throws(() => f.context.monitorNorth12BRoster_(), /AUTH_OWNER_ONLY/);
    else f.context.monitorNorth12BRoster_();
    assert.equal(f.mails.length, 0);
    assert.equal(f.stats().driveLookups, 0);
    assert.equal(f.stats().triggerCreates, 0);
    assert.equal(f.props.has(MONITOR_STATE), false);
  }
});
