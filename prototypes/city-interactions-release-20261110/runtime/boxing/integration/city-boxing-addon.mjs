// Same-origin game-session adapter. Formal employee authorization and assets are not granted.
// AI prize receipts are credited to the existing game wallet using one ledger entry per win.
import {timingSafeEqual} from 'node:crypto';import{LabError,AI_LEVELS}from'../boxing-store.mjs';
const fail=(code,status=403)=>{throw new LabError(code,status)},equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function createCityBoxingGate({app,boxing,cookieName='city_v42',origin,enabled=false}){
 if(typeof origin!=='string'||new URL(origin).origin!==origin)throw Error('EXACT_ORIGIN_REQUIRED');
 const proofs=new Map();boxing.externalPresenceValid=uid=>{const p=proofs.get(uid);if(!p||p.until<boxing.now())return false;return !!app.store.get('SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.user_id=? AND s.expires>? AND u.active=1 AND s.epoch=u.epoch',p.hash,uid,boxing.now());};
 function authenticate(req,mutating){if(!enabled)fail('BOXING_DISABLED',404);if(req.headers.host!==new URL(origin).host)fail('HOST_DENIED');if(mutating&&req.headers.origin!==origin)fail('ORIGIN_DENIED');const cookies=Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split('=')));const auth=app.store.authenticate(cookies[cookieName]);if(mutating&&!equal(req.headers['x-city-csrf'],auth.csrf))fail('CSRF_DENIED');proofs.set(auth.userId,{hash:auth.tokenHash,until:auth.expires});return auth;}
 function ensureIdentity(uid){const p=app.store.user(uid);const appearance={id:p.id,skin:p.skin||'orange',character:p.character||'orange',hair:p.hair||'short',outfit:p.outfit||'uniform',...(p.avatarPreset?{avatarPreset:p.avatarPreset}:{}),...(p.hairColor?{hairColor:p.hairColor}:{})};boxing.run('INSERT OR IGNORE INTO players VALUES(?,?,0)',uid,p.nickname);if(!boxing.busy(uid)){boxing.run('UPDATE players SET name=? WHERE id=?',p.nickname,uid);boxing.run('INSERT OR REPLACE INTO appearance VALUES(?,?)',uid,JSON.stringify(appearance));}return boxing.player(uid);}
 // The boxing and city stores are separate SQLite databases. Keep each prize queued
 // until its city transaction has committed. A retry after either commit is safe.
 function deliverRewards(){
  for(const prize of boxing.all('SELECT room,player,coins FROM ai_rewards')){
   app.store.tx(()=>{
    const inserted=app.store.run("INSERT INTO ledger(id,user_id,kind,coins,gold,source,at) VALUES(?,?,'BOXING_AI_WIN',?,0,?,?) ON CONFLICT(user_id,kind,source) DO NOTHING",
     'boxing-ai:'+prize.room,prize.player,prize.coins,prize.room,boxing.now());
    if(inserted.changes)app.store.run('UPDATE wallets SET coins=coins+? WHERE user_id=?',prize.coins,prize.player);
   });
   boxing.run('DELETE FROM ai_rewards WHERE room=?',prize.room);
  }
 }
 function matchState(uid,id){
  const state=boxing.state(uid,id);
  deliverRewards();
  return {...state,scope:state.room?.mode==='ai'?'same-origin-city-ai':'same-origin-city-honor'};
 }
 if(enabled)deliverRewards();
 function dispatch(req,path,body={}){const mutating=req.method==='POST',auth=authenticate(req,mutating),uid=auth.userId;const shapes={session:[],enter:[],leave:[],heartbeat:['tabId'],rooms:['mode','stake','difficulty'],join:['roomId'],accept:['roomId','requestId'],cancel:['roomId','requestId'],action:['roomId','seq','kind'],state:[]};const url=new URL(path,origin),op=url.pathname.replace(/^\/api\/boxing\//,'');if(!Object.hasOwn(shapes,op)||!(mutating||req.method==='GET'))fail('NOT_FOUND',404);if(mutating&&(!body||Array.isArray(body)||Object.keys(body).some(k=>!shapes[op].includes(k))))fail('INVALID_FIELDS',400);ensureIdentity(uid);
 if(op==='session'&&req.method==='GET')return{self:boxing.player(uid),csrf:auth.csrf,identityScope:'same-origin-city-session',aiLevels:Object.entries(AI_LEVELS).map(([id,{label,coins}])=>({id,label,coins})),activeRoomId:boxing.get("SELECT id FROM rooms WHERE (a=? OR b=?) AND status IN ('invited','active')",uid,uid)?.id};
 if(op==='state'&&req.method==='GET')return matchState(uid,url.searchParams.get('roomId'));
 if(!mutating)fail('METHOD_DENIED',405);
 if(op==='heartbeat'){boxing.beat(uid,body.tabId);return{ok:true}}
 if(op==='enter'){const old=boxing.get('SELECT 1 FROM excursions WHERE player=? AND returned=0',uid);if(!old)boxing.run('INSERT OR REPLACE INTO excursions VALUES(?,?,?,0)',uid,JSON.stringify(app.presence.position(uid)),boxing.now());return{self:boxing.player(uid),pose:app.presence.position(uid),identityScope:'same-origin-city-session',walletWrites:0};}
 if(op==='leave'){boxing.sweep();deliverRewards();if(boxing.busy(uid))fail('FINISH_OR_CANCEL_FIRST',409);boxing.run('UPDATE excursions SET returned=1 WHERE player=?',uid);return{pose:app.presence.position(uid),walletWrites:0,profile:app.store.user(uid)};}
 if(!boxing.get('SELECT 1 FROM excursions WHERE player=? AND returned=0',uid))fail('ENTER_ARENA_FIRST',409);
 let roomId=body.roomId;if(op==='rooms'){if(body.mode==='ai'&&body.stake===0)roomId=boxing.createAiRoom(uid,body.difficulty);else{if(body.mode!=='honor'||body.stake!==0||Object.hasOwn(body,'difficulty'))fail('HONOR_ONLY');roomId=boxing.createRoom(uid,'honor',0);}}else if(op==='join')boxing.join(uid,roomId);else if(op==='accept')boxing.accept(uid,roomId,body.requestId);else if(op==='cancel')boxing.cancel(uid,roomId,body.requestId);else if(op==='action')boxing.action(uid,roomId,body.seq,body.kind);else fail('METHOD_DENIED',405);return matchState(uid,roomId);
 }
 return{dispatch,enabled};
}
export function attachCityBoxing({app,...options}){
 const gate=createCityBoxingGate({app,...options});if(!gate.enabled)return{enabled:false,detach(){}};
 const previous=app.server.listeners('request');app.server.removeAllListeners('request');const handler=async(req,res)=>{if(!req.url.startsWith('/api/boxing/')){for(const h of previous)h(req,res);return;}try{let body={};if(req.method==='POST'){if(!String(req.headers['content-type']).startsWith('application/json'))fail('JSON_REQUIRED',415);let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>4096)fail('BODY_TOO_LARGE',413)}try{body=JSON.parse(raw)}catch{fail('INVALID_JSON',400)}}const data=gate.dispatch(req,req.url,body);res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify(data));}catch(e){res.writeHead(e.status||500,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify({error:e.code||'INTERNAL_ERROR'}));}};
 app.server.on('request',handler);return{enabled:true,detach(){app.server.removeListener('request',handler);for(const h of previous)app.server.on('request',h)}};
}
