import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { createGameServer } from '../runtime/core/serve.mjs';
import { attachEmployeeCity } from '../runtime/employee/employee-city-addon.mjs';

import { STAGE_PORTRAITS } from '../runtime/employee/stage-portraits.mjs';

const require = createRequire(import.meta.url);
test('a bound employee can save hair and skin on photo and previously confirmed generic avatars', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'city-play-wardrobe-'));
  const app = createGameServer({ dataDir, allowGuestRegistration: true });
  try {
    attachEmployeeCity({
      app, cookieName: 'city_v42', activeRoster: [],
      remote: { info() { throw Error('Unexpected login policy request'); }, redeemHandoff() {}, validateLease() {} },
      sceneRules: require('../runtime/core/scene-rules.js'),
      nav: require('../runtime/core/nav.js')
    });
    const guest = app.store.registerGuest({ nickname: '換裝測試', registrationKey: randomBytes(24).toString("hex") });
    const { token, csrf } = app.store.login(guest.card);
    const uid = guest.userId, world = 'current-guests';
    const owner = Object.keys(STAGE_PORTRAITS).find(id => STAGE_PORTRAITS[id].preset === 'portrait-jialing-v1');
    app.store.run('INSERT INTO city_employee_owners(employee_id,world_id,city_uid,store,authority_epoch,authority_receipt,lease_token,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      owner, world, uid, 'fixture', 'fixture', 'fixture', 'fixture', Date.now()+60000, Date.now(), Date.now());
    app.store.purchase(uid, { itemId: 'hair-pony', requestId: randomUUID() });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + app.server.address().port;
    const save = async patch => {
      const response = await fetch(origin+'/api/profile', {
        method: 'POST',
        headers: { 'content-type':'application/json', origin, cookie:'city_v42='+token, 'x-city-csrf': csrf },
        body: JSON.stringify({ expectedRevision:app.store.user(uid).revision, ...patch })
      });
      return [response.status, await response.json()];
    };
    const [status, saved] = await save({ skin:'purple', hair:'hair-pony' });
    assert.equal(status, 200);
    assert.equal(saved.profile.skin, 'purple');
    assert.equal(saved.profile.hair, 'hair-pony');
    assert.equal(saved.profile.avatarPreset, 'portrait-jialing-v1');
    app.store.run('INSERT INTO staff_control_appearance VALUES(?,?)', world+':'+owner,
      JSON.stringify({ preset:'generic|sunny|teal', consumed:true }));
    assert.equal(app.store.bootstrap(uid).profile.skin, 'teal');
    assert.equal((await save({ skin:'orange', hair:'hair-braids' }))[0], 403);
    assert.equal(app.store.user(uid).skin, 'teal');
    assert.equal((await save({ skin:'purple', hair:'' }))[0], 200);
    const reloaded = app.store.bootstrap(uid).profile;
    assert.equal(reloaded.skin, 'purple');
    assert.equal(reloaded.hair, '');
    assert.equal(reloaded.character, 'sunny');
    assert.equal(reloaded.avatarPreset, undefined);
  } finally {
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
