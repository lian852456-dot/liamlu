import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';const K=createRequire(import.meta.url)('./public/combat-kinematics.js');
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
export class LabError extends Error{constructor(code,status=400){super(code);this.status=status;this.code=code;}}
const ok=(v,c,s=400)=>{if(!v)throw new LabError(c,s)},parse=JSON.parse;
export const RULES=Object.freeze({version:'boxing-lab-v2',durationMs:60000,countdownMs:3000,heartbeatMs:8000,disconnectMs:20000,inviteMs:120000,effectMs:4000,syntheticStarter:100,stakes:[5,10],cooldowns:{punch:820,hook:1000,guard:750,dodge:900,retreat:850},guardMs:650,dodgeMs:450,maxPairWinsDaily:3});
export const AI_LEVELS=Object.freeze({
 easy:{label:'入門',coins:5,interval:2350,moves:['punch','guard','punch','retreat']},
 normal:{label:'進階',coins:10,interval:1600,moves:['punch','hook','guard','punch']},
 hard:{label:'高手',coins:20,interval:1100,moves:['hook','punch','dodge','hook','punch']}
});
export const QA_APPEARANCES=Object.freeze([{avatarPreset:'refined-p3-v1',skin:'orange',hair:'portrait',outfit:'uniform'},{avatarPreset:'refined-p5-v1',skin:'orange',hair:'portrait',outfit:'uniform'}]);
const labRoot=path.dirname(fileURLToPath(import.meta.url));
export class BoxingStore{
 constructor(file,{now=()=>Date.now()}={}){ok(path.resolve(file).startsWith(path.join(labRoot,'.private-') ),'ISOLATED_PATH_REQUIRED');this.now=now;fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});this.db=new DatabaseSync(file);fs.chmodSync(file,0o600);this.db.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,name TEXT NOT NULL,coins INTEGER NOT NULL CHECK(coins>=0));
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,player TEXT NOT NULL REFERENCES players(id),expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS beats(player TEXT NOT NULL REFERENCES players(id),tab TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(player,tab));
 CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,a TEXT NOT NULL REFERENCES players(id),b TEXT REFERENCES players(id),mode TEXT NOT NULL,stake INTEGER NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,startAt INTEGER,endAt INTEGER,escrow INTEGER NOT NULL DEFAULT 0 CHECK(escrow>=0),reason TEXT,result TEXT);
 CREATE TABLE IF NOT EXISTS fighters(room TEXT NOT NULL REFERENCES rooms(id),player TEXT NOT NULL REFERENCES players(id),score INTEGER NOT NULL DEFAULT 0,seq INTEGER NOT NULL DEFAULT 0,action TEXT,actionAt INTEGER NOT NULL DEFAULT 0,punchAt INTEGER NOT NULL DEFAULT 0,guardAt INTEGER NOT NULL DEFAULT 0,dodgeAt INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(room,player));
 CREATE TABLE IF NOT EXISTS appearance(player TEXT PRIMARY KEY,profile TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS excursions(player TEXT PRIMARY KEY,pose TEXT NOT NULL,entered INTEGER NOT NULL,returned INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS qa_city(player TEXT PRIMARY KEY,pose TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS impacts(id INTEGER PRIMARY KEY,room TEXT NOT NULL,actor TEXT NOT NULL,target TEXT NOT NULL,kind TEXT NOT NULL,seq INTEGER NOT NULL,at INTEGER NOT NULL,resolved INTEGER NOT NULL DEFAULT 0,outcome TEXT,points INTEGER NOT NULL DEFAULT 0,distance REAL,UNIQUE(room,actor,seq));
 CREATE TABLE IF NOT EXISTS ledger(key TEXT PRIMARY KEY,room TEXT,player TEXT NOT NULL REFERENCES players(id),delta INTEGER NOT NULL,kind TEXT NOT NULL,at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS requests(player TEXT NOT NULL,request TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(player,request));
 CREATE TABLE IF NOT EXISTS victories(room TEXT PRIMARY KEY,winner TEXT NOT NULL,loser TEXT NOT NULL,day TEXT NOT NULL,counted INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS ai_matches(room TEXT PRIMARY KEY REFERENCES rooms(id),difficulty TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS ai_rewards(room TEXT PRIMARY KEY REFERENCES rooms(id),player TEXT NOT NULL,coins INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,room TEXT,event TEXT,details TEXT,at INTEGER);
 `);for(const [i,p]of this.all("SELECT id FROM players WHERE id LIKE 'qa-%' ORDER BY rowid").entries()){this.run('INSERT OR IGNORE INTO appearance VALUES(?,?)',p.id,JSON.stringify(QA_APPEARANCES[i%2]));this.run('INSERT OR IGNORE INTO qa_city VALUES(?,?)',p.id,JSON.stringify({scene:'outdoor',zone:'qa-plaza',x:-2,z:2,heading:0}));}this.tx(()=>{for(const r of this.all("SELECT * FROM rooms WHERE status IN ('active','invited')"))this.finish(r,null,'SERVER_RESTART');});
 }
 get(sql,...args){return this.db.prepare(sql).get(...args)}all(sql,...args){return this.db.prepare(sql).all(...args)}run(sql,...args){return this.db.prepare(sql).run(...args)}
 tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r}catch(e){this.db.exec('ROLLBACK');throw e}}
 close(){this.db.close()}
 audit(room,event,data={}){this.run('INSERT INTO audit(room,event,details,at) VALUES(?,?,?,?)',room,event,JSON.stringify(data),this.now())}
 createPlayer(name){ok(typeof name==='string'&&name.trim().length>=1&&[...name].length<=12&&!/[<>\u0000-\u001f]/.test(name),'INVALID_NAME');return this.tx(()=>{ok(this.get('SELECT COUNT(*) n FROM players').n<200,'PREVIEW_CAPACITY',429);const id='qa-'+randomUUID(),token=randomBytes(32).toString('hex');this.run('INSERT INTO players VALUES(?,?,?)',id,name.trim(),100);this.run('INSERT INTO sessions VALUES(?,?,?)',token,id,this.now()+8*3600000);this.run('INSERT INTO ledger VALUES(?,?,?,?,?,?)','grant:'+id,null,id,100,'SYNTHETIC_GRANT',this.now());const portrait=QA_APPEARANCES[(this.get('SELECT count(*) n FROM players').n-1)%2];this.run('INSERT INTO appearance VALUES(?,?)',id,JSON.stringify(portrait));this.run('INSERT INTO qa_city VALUES(?,?)',id,JSON.stringify({scene:'outdoor',zone:'qa-plaza',x:-2,z:2,heading:0}));this.beat(id,'initial');return {token,player:this.player(id)}})}
 player(id){const p=this.get('SELECT * FROM players WHERE id=?',id);ok(p,'SESSION_REQUIRED',401);const appearance=this.get('SELECT profile FROM appearance WHERE player=?',id);return {...p,appearance:appearance?parse(appearance.profile):null,identityScope:id.startsWith('qa-')?'synthetic-qa':'city-session'}}
 session(token){const s=this.get('SELECT * FROM sessions WHERE token=? AND expires>?',token||'',this.now());ok(s,'SESSION_REQUIRED',401);return this.player(s.player)}
 beat(uid,tab){this.player(uid);ok(typeof tab==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(tab),'INVALID_TAB');
  // A resumed tab may send its heartbeat before polling the match. Settle any
  // expired presence interval while its original heartbeat is still available.
  if(this.now()-this.seen(uid)>RULES.disconnectMs && this.busy(uid))this.sweep();
  const existing=this.get('SELECT 1 FROM beats WHERE player=? AND tab=?',uid,tab);this.run('DELETE FROM beats WHERE at<?',this.now()-RULES.disconnectMs*2);ok(existing||this.get('SELECT count(*) n FROM beats WHERE player=?',uid).n<12,'TOO_MANY_TABS',429);this.run('INSERT OR REPLACE INTO beats VALUES(?,?,?)',uid,tab,this.now())}
 seen(uid){const session=this.get('SELECT 1 FROM sessions WHERE player=? AND expires>?',uid,this.now());return (session||this.externalPresenceValid?.(uid))?(this.get('SELECT MAX(at) at FROM beats WHERE player=?',uid)?.at??0):0}
 presence(uid){const delta=this.now()-this.seen(uid);return delta<=RULES.heartbeatMs?'online':delta<=RULES.disconnectMs?'reconnecting':'offline'}
 room(id){const r=this.get('SELECT * FROM rooms WHERE id=?',id);ok(r,'ROOM_NOT_FOUND',404);return r}
 busy(uid){return !!this.get("SELECT 1 FROM rooms WHERE status IN ('invited','active') AND (a=? OR b=?)",uid,uid)}
 createRoom(uid,mode,stake){this.sweep();return this.tx(()=>{this.player(uid);const interruptions=this.all("SELECT details FROM audit WHERE event IN ('CANCEL_REQUEST','OFFLINE_TIMEOUT') AND at>?",this.now()-600000).filter(row=>{const d=parse(row.details);return d.player===uid||d.players?.includes(uid)}).length;ok(interruptions<3,'INTERRUPTION_COOLDOWN',429);ok(!this.busy(uid),'ALREADY_IN_MATCH',409);ok(mode==='honor'||mode==='synthetic','INVALID_MODE');ok((mode==='honor'&&stake===0)||(mode==='synthetic'&&RULES.stakes.includes(stake)),'INVALID_STAKE');ok(stake<=Math.min(20,Math.floor(this.player(uid).coins*.1)),'STAKE_LIMIT',409);const id=randomBytes(5).toString('hex');this.run('INSERT INTO rooms(id,a,mode,stake,status,created) VALUES(?,?,?,?,?,?)',id,uid,mode,stake,'invited',this.now());this.run('INSERT INTO fighters(room,player) VALUES(?,?)',id,uid);this.audit(id,'INVITE',{mode,stake,rules:RULES.version});return id})}
 createAiRoom(uid,difficulty){
  ok(typeof difficulty==='string'&&Object.hasOwn(AI_LEVELS,difficulty),'INVALID_DIFFICULTY');
  this.sweep();
  return this.tx(()=>{
   this.player(uid);
   ok(!this.busy(uid),'ALREADY_IN_MATCH',409);
   const level=AI_LEVELS[difficulty],bot='boxing-ai-'+difficulty,id=randomBytes(5).toString('hex'),start=this.now()+RULES.countdownMs;
   this.run('INSERT OR IGNORE INTO players VALUES(?,?,0)',bot,level.label+' AI 拳手');
   this.run('INSERT OR IGNORE INTO appearance VALUES(?,?)',bot,JSON.stringify({id:bot,character:'blue',skin:'warm',hair:'short',outfit:'uniform'}));
   this.run("INSERT INTO rooms(id,a,b,mode,stake,status,created,startAt,endAt) VALUES(?,?,?,'ai',0,'active',?,?,?)",id,uid,bot,this.now(),start,start+RULES.durationMs);
   for(const fighter of [uid,bot])this.run('INSERT INTO fighters(room,player) VALUES(?,?)',id,fighter);
   this.run('INSERT INTO ai_matches VALUES(?,?)',id,difficulty);
   return id;
  });
 }
 aiLevel(room){return this.get('SELECT difficulty FROM ai_matches WHERE room=?',room)?.difficulty}
 advanceAi(r){
  const level=AI_LEVELS[this.aiLevel(r.id)],bot=this.get('SELECT * FROM fighters WHERE room=? AND player=?',r.id,r.b);
  const human=this.get('SELECT * FROM fighters WHERE room=? AND player=?',r.id,r.a);
  let seq=bot.seq,at=seq?bot.actionAt+level.interval:r.startAt+level.interval/2;
  while(at<=this.now()&&at<r.endAt){
   this.resolveImpacts(r,at);
   let move=level.moves[seq%level.moves.length];
   if(level===AI_LEVELS.hard && K.specs[human.action]?.impact && at>=human.actionAt && at<human.actionAt+K.specs[human.action].impact-80)move='dodge';
   this.recordAction(r,r.b,++seq,move,at);
   at+=level.interval;
  }
 }
 join(uid,id){this.sweep();this.tx(()=>{const r=this.room(id);if(r.a===uid||r.b===uid)return;ok(r.status==='invited'&&!r.b,'ROOM_FULL',409);ok(!this.busy(uid),'ALREADY_IN_MATCH',409);this.run('UPDATE rooms SET b=? WHERE id=?',uid,id);this.run('INSERT INTO fighters(room,player) VALUES(?,?)',id,uid);this.audit(id,'JOIN')})}
 once(uid,key,operation,body,fn){ok(typeof key==='string'&&/^[a-zA-Z0-9_-]{12,100}$/.test(key),'INVALID_REQUEST');return this.tx(()=>{const fp=JSON.stringify([operation,body]),old=this.get('SELECT * FROM requests WHERE player=? AND request=?',uid,key);if(old){ok(old.fingerprint===fp,'IDEMPOTENCY_CONFLICT',409);return parse(old.result)}const result=fn();this.run('INSERT INTO requests VALUES(?,?,?,?)',uid,key,fp,JSON.stringify(result));return result})}
 accept(uid,id,key){this.sweep();return this.once(uid,key,'accept',{id},()=>{const r=this.room(id);ok(r.b===uid,'ONLY_OPPONENT_ACCEPTS',403);ok(r.status==='invited','MATCH_ALREADY_STARTED',409);ok(this.presence(r.a)==='online'&&this.presence(r.b)==='online','PLAYERS_NOT_READY',409);for(const player of[r.a,r.b]){const coins=this.player(player).coins;ok(coins>=r.stake&&r.stake<=Math.min(20,Math.floor(coins*.1)),'STAKE_LIMIT',409)}
 for(const player of[r.a,r.b])if(r.stake){this.run('UPDATE players SET coins=coins-? WHERE id=?',r.stake,player);this.run('INSERT INTO ledger VALUES(?,?,?,?,?,?)',id+':lock:'+player,id,player,-r.stake,'ESCROW_LOCK',this.now())}
 this.run("UPDATE rooms SET status='active',startAt=?,endAt=?,escrow=? WHERE id=?",this.now()+RULES.countdownMs,this.now()+RULES.countdownMs+RULES.durationMs,r.stake*2,id);this.audit(id,'ACCEPT_AND_LOCK',{stake:r.stake,players:2});return {ok:true,roomId:id}})}
 cancel(uid,id,key){this.sweep();return this.once(uid,key,'cancel',{id},()=>{const r=this.room(id);ok(r.a===uid||r.b===uid,'NOT_FIGHTER',403);if(['active','invited'].includes(r.status)){this.audit(id,'CANCEL_REQUEST',{player:uid});this.finish(r,null,'PLAYER_CANCEL');}return {ok:true,roomId:id}})}
 action(uid,id,seq,kind){this.sweep();return this.tx(()=>{const r=this.room(id);ok(r.a===uid||r.b===uid,'NOT_FIGHTER',403);ok(r.status==='active'&&this.now()>=r.startAt&&this.now()<r.endAt,'MATCH_NOT_ACTIVE',409);ok(Object.hasOwn(K.specs,kind),'INVALID_ACTION');ok(this.presence(uid)==='online','PLAYER_OFFLINE',409);const f=this.get('SELECT * FROM fighters WHERE room=? AND player=?',id,uid);ok(Number.isSafeInteger(seq)&&seq>f.seq&&seq<=f.seq+100,'STALE_ACTION',409);ok(!f.actionAt||this.now()-f.actionAt>=K.specs[f.action].duration,'COOLDOWN',429);
 this.recordAction(r,uid,seq,kind,this.now());
 return {ok:true,acceptedAt:this.now(),impactAt:K.specs[kind].impact?this.now()+K.specs[kind].impact:null};})}
 recordAction(r,uid,seq,kind,at){
  this.run('UPDATE fighters SET seq=?,action=?,actionAt=? WHERE room=? AND player=?',seq,kind,at,r.id,uid);
  if(K.specs[kind].impact)this.run('INSERT INTO impacts(room,actor,target,kind,seq,at) VALUES(?,?,?,?,?,?)',r.id,uid,r.a===uid?r.b:r.a,kind,seq,at+K.specs[kind].impact);
 }
 resolveImpacts(r,until=this.now()){for(const e of this.all('SELECT * FROM impacts WHERE room=? AND resolved=0 AND at<=? ORDER BY at,id',r.id,Math.min(until,r.endAt))){
  const a=this.get('SELECT * FROM fighters WHERE room=? AND player=?',r.id,e.actor),b=this.get('SELECT * FROM fighters WHERE room=? AND player=?',r.id,e.target),side=r.a===e.actor?-1:1,ap=K.position(side,e.kind,e.at-a.actionAt,e.seq),bp=K.position(-side,b.action,e.at-b.actionAt,b.seq),distance=Math.hypot(ap.x-bp.x,ap.z-bp.z),spec=K.specs[e.kind],ba=e.at-b.actionAt;
  const evading=(b.action==='dodge'&&ba>=80&&ba<=650)||(b.action==='retreat'&&ba>=100&&ba<=650),guarding=b.action==='guard'&&ba>=80&&ba<=650;
  const outcome=distance>spec.reach||evading?'miss':guarding?'guard':'hit',points=outcome==='miss'?0:outcome==='guard'?1:spec.points;
  this.run('UPDATE impacts SET resolved=1,outcome=?,points=?,distance=? WHERE id=?',outcome,points,distance,e.id);if(points)this.run('UPDATE fighters SET score=score+? WHERE room=? AND player=?',points,r.id,e.actor);
 }}
 cityState(uid){this.player(uid);return {profile:this.player(uid).appearance,pose:parse(this.get('SELECT pose FROM qa_city WHERE player=?',uid)?.pose||'null'),inArena:!!this.get('SELECT 1 FROM excursions WHERE player=? AND returned=0',uid),scope:'synthetic-qa-only'};}
 enterArena(uid){return this.tx(()=>{const state=this.cityState(uid);if(!state.inArena)this.run('INSERT OR REPLACE INTO excursions VALUES(?,?,?,0)',uid,JSON.stringify(state.pose),this.now());return {...state,inArena:true};});}
 leaveArena(uid){this.sweep();ok(!this.get("SELECT 1 FROM rooms WHERE status IN ('active','invited') AND (a=? OR b=?)",uid,uid),'FINISH_OR_CANCEL_FIRST',409);return this.tx(()=>{const saved=this.get('SELECT pose FROM excursions WHERE player=? AND returned=0',uid);if(saved)this.run('UPDATE qa_city SET pose=? WHERE player=?',saved.pose,uid);this.run('UPDATE excursions SET returned=1 WHERE player=?',uid);return this.cityState(uid);});}
 moveCity(uid,pose){ok(!this.cityState(uid).inArena,'RETURN_FIRST',409);ok(pose&&Object.keys(pose).every(k=>['x','z','heading'].includes(k))&&Number.isFinite(pose.x)&&Number.isFinite(pose.z)&&Number.isFinite(pose.heading)&&Math.abs(pose.x)<=4&&Math.abs(pose.z)<=4,'INVALID_QA_POSITION');const old=this.cityState(uid).pose;this.run('UPDATE qa_city SET pose=? WHERE player=?',JSON.stringify({...old,...pose}),uid);return this.cityState(uid);}

 finish(r,winner,reason){if(!['active','invited'].includes(r.status))return;const settled=reason==='TIME_UP';ok(!winner||[r.a,r.b].includes(winner),'INVALID_WINNER');
 if(r.escrow){ok(r.b&&r.escrow===r.stake*2,'ESCROW_INVARIANT');const recipients=winner?[[winner,r.escrow]]:[[r.a,r.stake],[r.b,r.stake]];for(const[uid,amount]of recipients){ok(uid,'ESCROW_OWNER_MISSING');this.run('UPDATE players SET coins=coins+? WHERE id=?',amount,uid);this.run('INSERT INTO ledger VALUES(?,?,?,?,?,?)',r.id+':release:'+uid,r.id,uid,amount,winner?'ESCROW_WIN':'ESCROW_REFUND',this.now())}}
 const coins=r.mode==='ai'&&settled&&winner===r.a?AI_LEVELS[this.aiLevel(r.id)].coins:0;
 if(coins)this.run('INSERT INTO ai_rewards VALUES(?,?,?)',r.id,winner,coins);
 const result={winner,...(r.mode==='ai'?{rewardCoins:coins}:{}),eventId:r.id+':result',at:this.now(),expiresAt:this.now()+RULES.effectMs};this.run('UPDATE rooms SET status=?,escrow=0,reason=?,result=? WHERE id=?',settled?'settled':'cancelled',reason,JSON.stringify(result),r.id);
 if(winner&&settled&&r.mode!=='ai'){const loser=r.a===winner?r.b:r.a,day=new Date(this.now()+8*3600000).toISOString().slice(0,10),count=this.get('SELECT count(*) n FROM victories WHERE winner=? AND loser=? AND day=? AND counted=1',winner,loser,day).n;this.run('INSERT INTO victories VALUES(?,?,?,?,?)',r.id,winner,loser,day,count<RULES.maxPairWinsDaily?1:0)}this.audit(r.id,'FINALIZE',{reason,winner,escrowReleased:r.escrow});
 }
 sweep(){this.tx(()=>{for(const r of this.all("SELECT * FROM rooms WHERE status IN ('active','invited')")){
  if(r.status==='invited'){if(this.now()-r.created>=RULES.inviteMs)this.finish(r,null,'INVITE_EXPIRED');continue;}
  // Presence gap before end cancels/refunds. A later poll must not turn a disconnected match into a win.
  const offline=(r.mode==='ai'?[r.a]:[r.a,r.b]).filter(uid=>Math.min(this.now(),r.endAt)-this.seen(uid)>RULES.disconnectMs);if(offline.length){this.audit(r.id,'OFFLINE_TIMEOUT',{players:offline});this.finish(r,null,'DISCONNECT_TIMEOUT');continue;}
  if(r.mode==='ai')this.advanceAi(r);
  this.resolveImpacts(r);
  if(this.now()>=r.endAt){const f=this.all('SELECT player,score FROM fighters WHERE room=? ORDER BY score DESC',r.id);this.finish(r,f[0].score===f[1].score?null:f[0].player,'TIME_UP');}
 }})}
 state(uid,id){this.sweep();const self=this.player(uid);let room=null;if(id){const r=this.room(id);room={...r,...(r.mode==='ai'?{difficulty:this.aiLevel(r.id)}:{}),result:r.result?parse(r.result):null,events:this.all('SELECT id,actor,target,kind,seq,at,outcome,points,distance FROM impacts WHERE room=? AND resolved=1 AND at>? ORDER BY id DESC LIMIT 20',id,this.now()-6000).reverse(),fighters:this.all('SELECT * FROM fighters WHERE room=?',id).map(f=>{const p=this.player(f.player),side=r.a===p.id?-1:1;return{id:p.id,name:p.name,appearance:p.appearance,identityScope:p.identityScope,anchor:{x:side*.66,z:0},position:K.position(side,f.action,this.now()-f.actionAt,f.seq),score:f.score,seq:f.seq,action:f.action,actionAt:f.actionAt,presence:r.mode==='ai'&&p.id===r.b?'computer':this.presence(p.id)}})};}return {self,room,serverNow:this.now(),rules:{...RULES,actions:K.specs},scope:'isolated-synthetic-only',formalWalletEnabled:false}}
}
