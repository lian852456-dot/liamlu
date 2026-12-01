import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {createGameServer} from '../runtime/core/serve.mjs';
import {attachEmployeePlayLogin} from '../runtime/employee/employee-play-login.mjs';

const require=createRequire(import.meta.url);
const {create}=require('../public/vehicle-reactions.js');

test('one impact per crossing, even when the vehicle remains in contact past the cooldown',()=>{
  const detector=create();
  function sample(now,x,eligible=true){
    return detector.update({now,player:{x:0,z:0},vehicles:[{x,z:0,type:'car'}],eligible});
  }
  assert.equal(sample(100,2),null);
  assert.equal(sample(200,1).type,'car');
  for(let t=300;t<=8000;t+=100)assert.equal(sample(t,.5),null);
  assert.equal(sample(8100,2),null);
  assert.equal(sample(8200,1,false),null);
  assert.equal(sample(8300,2),null);
  assert.equal(sample(8400,.9).type,'car');
});

test('slow frames count a straight crossing, and skip a jump across a bend',()=>{
  function crossing(x,speed){
    const detector=create();
    const vehicle=x=>[{x,z:0,type:'car',speed}];
    detector.update({now:0,player:{x:0,z:0},vehicles:vehicle(-3)});
    return detector.update({now:2000,player:{x:0,z:0},vehicles:vehicle(x)});
  }
  assert.equal(crossing(3,3).type,'car');
  assert.equal(crossing(3,6),null);
  assert.equal(crossing(.5,6).type,'car');
});

test('traffic impacts settle once in an active employee wallet and spare visitors',async()=>{
  const dataDir=mkdtempSync(join(tmpdir(),'city-traffic-'));
  let now=Date.now();
  const app=createGameServer({dataDir,now:()=>now,allowGuestRegistration:true,deviceRecoveryExpiresAt:Infinity});
  try{
    const employeeId='9990001';
    attachEmployeePlayLogin({app,cookieName:'city_v42',activeRoster:[{employeeId,active:true}],now:()=>now,expiresAt:Infinity,allowFirstLogin:true});
    await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+app.server.address().port;
    const post=(path,body,headers={})=>fetch(origin+'/api/'+path,{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)});
    const login=await post('play-login',{employeeId});
    const employee=await login.json(),uid=employee.profile.id;
    assert.equal(employee.trafficPenaltyEnabled,true);
    const auth={cookie:login.headers.get('set-cookie').split(';')[0],'x-city-csrf':employee.csrf};
    const hit=async(requestId=randomUUID())=>{
      const res=await post('traffic/hit',{requestId},auth);
      assert.equal(res.status,200);
      return res.json();
    };
    const requestId=randomUUID();
    const [first,replay]=await Promise.all([hit(requestId),hit(requestId)]);
    assert.equal(first.trafficHit.lostCoins,5);
    assert.equal(replay.wallet.coins,employee.wallet.coins-5);
    assert.equal((await hit()).trafficHit.cooldown,true);
    assert.equal(app.store.ledger(uid).filter(x=>x.kind==='TRAFFIC_HIT').length,1);
    app.store.run('UPDATE wallets SET coins=3 WHERE user_id=?',uid);
    now+=8000;
    const low=await hit();
    assert.equal(low.trafficHit.lostCoins,3);
    assert.equal(low.wallet.coins,0);
    now+=8000;
    assert.equal((await hit()).trafficHit.lostCoins,0);
    assert.equal(app.store.wallet(uid).gold,employee.wallet.gold);
    assert.equal((await post('traffic/hit',{requestId:randomUUID()},{...auth,'x-city-csrf':'wrong'})).status,403);
    assert.throws(()=>app.store.trafficHit(uid,{requestId:randomUUID()},'forest'),/TRAFFIC_HIT_OUTSIDE_ONLY/);

    const visitor=app.store.registerGuest({nickname:'小城同仁',registrationKey:randomBytes(24).toString('hex')});
    const session=app.store.login(visitor.card);
    assert.equal(app.store.bootstrap(visitor.userId).trafficPenaltyEnabled,false);
    const visitorHit=await post('traffic/hit',{requestId:randomUUID()},{cookie:'city_v42='+session.token,'x-city-csrf':session.csrf});
    assert.equal(visitorHit.status,403);
    assert.equal(app.store.wallet(visitor.userId).coins,100);
  }finally{await app.close();rmSync(dataDir,{recursive:true,force:true});}
});
