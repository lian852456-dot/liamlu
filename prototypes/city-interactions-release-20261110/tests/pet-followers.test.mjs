import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { GameStore } from '../runtime/core/game-store.mjs';

test('legacy follow selection expands to all owned pets and survives restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pet-followers-'));
  const db = join(dir, 'city.sqlite');
  let store = new GameStore(db);
  try {
    const register = () => store.registerGuest({ nickname: '寵物測試', registrationKey: randomBytes(24).toString('hex') }).userId;
    const owner = register();
    const other = register();
    const buy = (uid, itemId) => store.purchase(uid, { itemId, requestId: randomUUID() }).purchased.inventoryId;
    const cat = buy(owner, 'pet-cat');
    const dog = buy(owner, 'pet-dog');
    const foreign = buy(other, 'pet-cat');
    store.run('INSERT INTO v4_metadata VALUES(?,?)', 'pet-follow:' + owner,
      JSON.stringify({ inventoryId: cat, accessoryInventoryId: null, revision: 1 }));
    const ids = () => store.bootstrap(owner).petCompanion.followers.map(p => p.inventoryId);
    assert.deepEqual(ids(), [cat]);

    const both = { inventoryIds: [dog, cat], expectedRevision: 1, requestId: randomUUID() };
    const result = store.selectPet(owner, both);
    assert.deepEqual(store.selectPet(owner, both).petCompanion, result.petCompanion);
    assert.deepEqual(ids(), [dog, cat]);
    assert.throws(() => store.selectPet(owner, { ...both, requestId: randomUUID() }), /PET_REVISION_CONFLICT/);
    const select = inventoryIds => store.selectPet(owner, { inventoryIds, expectedRevision: 2, requestId: randomUUID() });
    assert.throws(() => select([cat, foreign]), /PET_NOT_OWNED/);
    assert.throws(() => select([cat, cat]), /INVALID_PET_SELECTION/);
    store.close();
    store = new GameStore(db);
    assert.deepEqual(ids(), [dog, cat]);
    select([cat]);
    assert.deepEqual(ids(), [cat]);
    store.selectPet(owner, { inventoryIds: [], expectedRevision: 3, requestId: randomUUID() });
    assert.deepEqual(ids(), []);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('followers find distinct positions even when a wall blocks the trail behind them', async () => {
  const { default: pets } = await import('../public/pet-companion.js');
  const { default: nav } = await import('../public/nav.js');
  const group = pets.create({ nav, makePet: () => ({
    group: { position: { set() {} }, rotation: {} }, dispose() {}
  }) });
  const followers = ['a', 'b', 'c', 'd'].map(inventoryId => ({ inventoryId, kind: 'dog' }));
  group.select({ followers });
  const frame = { owner: { x: 0, z: 0 }, scene: 'outdoor', zone: 'jiuquan',
    obstacles: [{ x: 0, z: -2.5, w: 8, d: 1 }],
    bounds: { minX: -10, minZ: -10, maxX: 10, maxZ: 10 } };
  group.update(frame);
  const points = group.state().followers.map(pet => pet.position);
  assert.equal(points.length, 4);
  for (const [index, point] of points.entries()) {
    for (const other of [frame.owner, ...points.slice(0, index)]) {
      assert.ok(Math.hypot(point.x - other.x, point.z - other.z) >= 1.2);
    }
  }
  group.select({ followers: followers.slice(1) });
  assert.equal(group.state().activeModels, 3);
  group.select(null);
  assert.equal(group.state().disposed, 4);
});
