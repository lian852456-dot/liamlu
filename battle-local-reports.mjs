const databaseName = 'north12b.battle-local-reports.v2';
const storeName = 'reports';
const sessionKey = 'north12b_password_session_v1';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const unhex = value => Uint8Array.from(value.match(/../g), byte => parseInt(byte, 16));

function digest(values) {
  return crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify([databaseName, ...values])));
}

function aesKey(bytes) {
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function encrypt(key, bytes, binding) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: encoder.encode(binding)}, key, bytes);
  return {iv, data};
}

function decrypt(key, {iv, data}, binding) {
  return crypto.subtle.decrypt({name: 'AES-GCM', iv, additionalData: encoder.encode(binding)}, key, data);
}

// Called only after password login succeeds. Persist only a copy of the
// report key sealed to the current tab's existing authentication proof.
export async function sealLocalReportAccess({owner, employeeId, deviceId, password, token}) {
  const salt = await digest(['account', owner, deviceId, employeeId]);
  const account = hex(new Uint8Array(salt));
  const passwordBytes = encoder.encode(password);
  let baseKey;
  try {
    baseKey = await crypto.subtle.importKey('raw', passwordBytes, 'PBKDF2', false, ['deriveBits']);
  } finally {
    passwordBytes.fill(0);
  }
  const bits = new Uint8Array(await crypto.subtle.deriveBits({name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256'}, baseKey, 256));
  try {
    const sealed = await encrypt(await aesKey(await digest(['lease', token])), bits, account);
    return {account, iv: hex(sealed.iv), key: hex(new Uint8Array(sealed.data))};
  } finally {
    bits.fill(0);
  }
}

export function verifiedBattleProof(panelId) {
  try {
    if (!window.frameElement?.closest('#' + panelId) || !parent.DashboardB?.active() || parent.PortalLogout?.isLocked()) return null;
    const proof = JSON.parse(sessionStorage.getItem(sessionKey));
    const expiresAt = proof?.battleExpiresAt || proof?.expiresAt;
    const logoutEpoch = JSON.parse(localStorage.getItem('north12b_portal_logout_event_v1'))?.id || '';
    if (proof?.token && Number.isSafeInteger(expiresAt) && expiresAt > Date.now() &&
        proof.deviceId === localStorage.getItem('north12b_private_dashboard_device_id') && proof.logoutEpoch === logoutEpoch) return proof;
  } catch { /* The parent login or browser storage is unavailable. */ }
  return null;
}

export function readPreviousFocusReport(proof) {
  try {
    const saved = JSON.parse(sessionStorage.getItem('north12b.focus-tasks.v1'));
    return proof?.token && saved?.token === proof.token ? saved.report : null;
  } catch {
    return null;
  }
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, {keyPath: 'id'});
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact(mode, work) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      work(tx.objectStore(storeName), value => { result = value; });
    });
  } finally {
    db.close();
  }
}

export function openLocalReport(kind, getProof) {
  const proof = getProof();
  const access = proof?.localReportAccess;
  if (!/^[a-f0-9]{64}$/.test(access?.account) || !/^[a-f0-9]{24}$/.test(access.iv) || !/^[a-f0-9]{96}$/.test(access.key)) return null;
  const id = access.account + ':' + kind;
  let decryptedKey;
  const valid = () => {
    const current = getProof();
    return current?.token === proof.token && current?.localReportAccess?.account === access.account;
  };
  function reportKey() {
    return decryptedKey ??= (async () => {
      const key = await aesKey(await digest(['lease', proof.token]));
      const raw = new Uint8Array(await decrypt(key, {iv: unhex(access.iv), data: unhex(access.key)}, access.account));
      try { return await aesKey(raw); } finally { raw.fill(0); }
    })();
  }
  async function read() {
    if (!valid()) return {value: null};
    const record = await transact('readonly', (store, setResult) => {
      const request = store.get(id);
      request.onsuccess = () => setResult(request.result);
    });
    const revision = record?.revision;
    if (!record?.data) return {value: null, revision, cleared: Boolean(record)};
    try {
      const plain = await decrypt(await reportKey(), record, id);
      return {value: valid() ? JSON.parse(decoder.decode(plain)) : null, revision};
    } catch {
      return {value: null, revision, unreadable: true};
    }
  }

  async function update(build, isCurrent) {
    const authorized = () => isCurrent() && valid();
    for (let attempt = 0; attempt < 3 && authorized(); attempt++) {
      let old;
      try { old = await read(); } catch { return {value: await build({value: null}), retained: false}; }
      if (!authorized()) return null;
      const value = await build(old);
      try {
        const sealed = await encrypt(await reportKey(), encoder.encode(JSON.stringify(value)), id);
        if (!authorized()) return null;
        // A different tab can update or clear this report while it is being
        // parsed. Compare the revision in the same transaction as the write.
        const written = await transact('readwrite', (store, setResult) => {
          const request = store.get(id);
          request.onsuccess = () => {
            if (!authorized() || request.result?.revision !== old.revision) return;
            store.put({id, revision: crypto.randomUUID(), ...sealed});
            setResult(true);
          };
        });
        if (written) return {value, retained: true};
      } catch {
        return {value, retained: false};
      }
    }
    if (!authorized()) return null;
    throw Error('其他頁籤正在更新同一報表，請再選取一次原報。');
  }

  async function clear() {
    await transact('readwrite', store => {
      if (valid()) store.put({id, revision: crypto.randomUUID()});
    });
  }

  return {read, update, clear};
}
