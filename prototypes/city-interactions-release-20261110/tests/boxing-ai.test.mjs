import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import { GameStore } from '../runtime/core/game-store.mjs';
import { BoxingStore } from '../runtime/boxing/boxing-store.mjs';
import { createCityBoxingGate } from '../runtime/boxing/integration/city-boxing-addon.mjs';

function arena(t) {
  const cityDir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-boxing-'));
  const arenaDir = fs.mkdtempSync(new URL('../runtime/boxing/.private-test-', import.meta.url));
  const store = new GameStore(path.join(cityDir, 'city.sqlite'));
  let now = Date.now();
  const boxing = new BoxingStore(path.join(arenaDir, 'boxing.sqlite'), { now: () => now });
  t.after(() => {
    store.close();
    boxing.close();
    for (const dir of [cityDir, arenaDir]) fs.rmSync(dir, { recursive: true, force: true });
  });
  const guest = store.registerGuest({ nickname:'小城拳手', registrationKey:randomBytes(24).toString('hex') });
  const session = store.login(guest.card);
  const gate = createCityBoxingGate({ app:{ store, presence:{position:()=>({})} }, boxing, origin:'http://localhost', enabled:true });
  function call(route, body) {
    return gate.dispatch({method:body?'POST':'GET',headers:{host:'localhost',origin:'http://localhost',cookie:'city_v42='+session.token,'x-city-csrf':session.csrf}},'/api/boxing/'+route, body);
  }
  const beat=()=>call('heartbeat',{tabId:'test'});
  call('enter',{});
  beat();
  return {store,boxing,call,beat,uid:guest.userId,advance:ms=>{now+=ms;}};
}

for(const [difficulty,prize] of [['easy',5],['normal',10],['hard',20]]) {
  test(difficulty+' AI uses referee scoring and credits the city wallet once', t=>{
    const {store,boxing,call,beat,uid,advance}=arena(t);
    const before=store.wallet(uid);
    const {room}=call('rooms',{mode:'ai',stake:0,difficulty});
    assert.equal(room.difficulty,difficulty);
    assert.equal(room.fighters.find(f=>f.id===room.b).presence,'computer');
    assert.throws(()=>call('rooms',{mode:'ai',stake:0,difficulty}),/ALREADY_IN_MATCH/);
    advance(3000);
    for(let seq=1;seq<=60;seq++){
      beat();
      call('action',{roomId:room.id,kind:'hook',seq});
      advance(1000);
    }
    const route='state?roomId='+room.id;
    const result=call(route).room;
    assert.equal(result.status,'settled');
    assert.ok(result.fighters.find(f=>f.id===room.b).score>0);
    assert.equal(result.result.winner,uid);
    assert.equal(result.result.rewardCoins,prize);
    assert.equal(store.wallet(uid).coins,before.coins+prize);
    // Simulate a restart between crediting the wallet and acknowledging the queue.
    boxing.run('INSERT INTO ai_rewards VALUES(?,?,?)',room.id,uid,prize);
    call(route);
    call(route);
    assert.equal(store.wallet(uid).coins,before.coins+prize);
    assert.equal(store.wallet(uid).gold,before.gold);
    assert.equal(store.ledger(uid).filter(row=>row.kind==='BOXING_AI_WIN').length,1);
  });
}

test('invalid levels, AI losses, cancellations and disconnects do not earn prizes',t=>{
  const {store,call,beat,uid,advance}=arena(t);
  const before=store.wallet(uid);
  assert.throws(()=>call('rooms',{mode:'ai',stake:0,difficulty:'unknown'}),/INVALID_DIFFICULTY/);
  assert.throws(()=>call('rooms',{mode:'ai',stake:0,difficulty:'easy',coins:200}),/INVALID_FIELDS/);
  const start=()=>call('rooms',{mode:'ai',stake:0,difficulty:'easy'}).room;
  const loss=start();
  for(let i=0;i<16;i++){advance(4000);beat();}
  assert.equal(call('state?roomId='+loss.id).room.result.rewardCoins,0);
  const cancel=start();
  assert.equal(call('cancel',{roomId:cancel.id,requestId:randomUUID()}).room.status,'cancelled');
  const disconnect=start();
  advance(64000);
  // On waking, the browser can send a heartbeat before its state poll.
  beat();
  assert.equal(call('state?roomId='+disconnect.id).room.reason,'DISCONNECT_TIMEOUT');
  assert.deepEqual(store.wallet(uid),before);
});
