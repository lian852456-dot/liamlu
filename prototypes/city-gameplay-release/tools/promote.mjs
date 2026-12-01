#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync,backup} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {setTimeout as wait} from 'node:timers/promises';

const sha=b=>createHash('sha256').update(b).digest('hex');
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const read=p=>{assert(fs.realpathSync(p)===p && fs.statSync(p).isFile(),'Expected regular file: '+p);return fs.readFileSync(p);};
const json=p=>JSON.parse(read(p));
const fresh=(p,bytes,mode=0o600)=>fs.writeFileSync(p,bytes,{flag:'wx',mode});
const digest=/^[a-f0-9]{64}$/;
const code=/^(?:public|runtime)\/(?:[A-Za-z0-9_-][\w.-]*\/)*[A-Za-z0-9_-][\w.-]*\.(?:m?js|html|css)$/;
const inside=(a,b)=>a===b||b.startsWith(a+path.sep);
const alive=pid=>{try{process.kill(pid,0);return true;}catch(e){if(e.code==='ESRCH')return false;throw e;}};
const ps=(pid,field)=>execFileSync('/bin/ps',['-ww','-p',String(pid),'-o',field+'='],{encoding:'utf8'}).trim();

function inventory(live,stage,bundle){
  const spec=json(path.join(bundle,'manifest.json'));
  assert(typeof spec.release==='string'&&/^[\w.-]{1,100}$/.test(spec.release)&&digest.test(spec.patchSha256)&&
    spec.patchSha256===sha(read(path.join(bundle,'gameplay.patch'))),'Invalid release bundle');
  const original=read(path.join(live,'stable-manifest.json')), stable=JSON.parse(original);
  assert(Array.isArray(spec.files)&&spec.files.length&&typeof stable.release==='string'&&(!spec.sourceRelease||spec.sourceRelease===stable.release),'Unexpected source release');
  const records=new Map(stable.records.map(r=>[r.file,r]));
  assert(records.size===stable.records.length,'Duplicate stable manifest paths');
  const files=new Map();
  for(const f of spec.files){
    assert(code.test(f.path)&&digest.test(f.beforeSha256)&&digest.test(f.afterSha256)&&!files.has(f.path),'Invalid release inventory');
    const rec=records.get(f.path);
    assert(rec&&digest.test(rec.sha256),'Missing stable manifest entry: '+f.path);
    assert(sha(read(path.join(live,f.path)))===f.beforeSha256,'Live source differs: '+f.path);
    assert(sha(read(path.join(stage,f.path)))===f.afterSha256,'Staged file differs: '+f.path);
    files.set(f.path,{before:f.beforeSha256,after:f.afterSha256});
    rec.sha256=f.afterSha256;
  }
  stable.gameplayRelease={release:spec.release,patchSha256:spec.patchSha256};
  const expected=sha(JSON.stringify(stable,null,2)+'\n');
  assert(sha(read(path.join(stage,'stable-manifest.json')))===expected,'Staged stable manifest differs from current live overlay');
  files.set('stable-manifest.json',{before:sha(original),after:expected});
  return {files,backendRelease:stable.release,gameplayRelease:spec.release};
}

// A replacement claims the previous inode, then exclusively links the new one.
// If another process creates the name in the meantime, its file is preserved.
function replace(target,bytes,expected){
  const old=read(target);
  assert(sha(old)===expected,'Concurrent edit: '+target);
  const mode=fs.statSync(target).mode&0o777, scratch=fs.mkdtempSync(path.join(path.dirname(target),'.gameplay-swap-'));
  const prior=path.join(scratch,'previous'),next=path.join(scratch,'next');
  let claimed=false,complete=false;
  try{
    fresh(next,bytes,mode);fs.chmodSync(next,mode);
    fs.renameSync(target,prior);claimed=true;
    assert(sha(read(prior))===expected,'Concurrent edit while claiming: '+target);
    fs.linkSync(next,target);complete=true;
  }finally{
    if(claimed&&!complete){
      // Exclusive restoration also retains the scratch copy on conflict.
      try{fs.linkSync(prior,target);}catch{throw Error('Concurrent replacement; inspect '+scratch+' and '+target);}
    }
    fs.rmSync(scratch,{recursive:true,force:true});
  }
}
async function snapshot(source,destination){
  assert(path.isAbsolute(source)&&fs.realpathSync(source)===source&&fs.statSync(source).isFile(),'Invalid database: '+source);
  assert(!fs.existsSync(destination),'Snapshot already exists');
  const db=new DatabaseSync(source,{readOnly:true});
  try{await backup(db,destination);}finally{db.close();}
  fs.chmodSync(destination,0o600);
  const saved=new DatabaseSync(destination,{readOnly:true});
  try{assert(saved.prepare('PRAGMA quick_check').get().quick_check==='ok','Invalid database snapshot: '+destination);}finally{saved.close();}
}
function listening(port){
  return new Promise((resolve,reject)=>{
    const socket=net.connect({host:'127.0.0.1',port});
    socket.setTimeout(1200);
    socket.once('connect',()=>{socket.destroy();resolve(true);});
    socket.once('timeout',()=>{socket.destroy();reject(Error('Ambiguous backend port state'));});
    socket.once('error',e=>{if(e.code==='ECONNREFUSED')resolve(false);else reject(e);});
  });
}

export async function promote({live,stage,bundle,timeoutMs=45000,signal}){
  live=fs.realpathSync(live);stage=fs.realpathSync(stage);bundle=fs.realpathSync(bundle);
  assert(!inside(live,stage)&&!inside(live,bundle),'Stage and bundle must be outside live service');
  const {files,backendRelease,gameplayRelease}=inventory(live,stage,bundle);
  const priv=path.join(live,'.private-runtime'),entry=path.join(live,'backend-main.mjs');
  const cfgFile=path.join(priv,'config.json'),configBytes=read(cfgFile),cfg=JSON.parse(configBytes);
  assert(cfg.mode==='mac-persistent'&&Number.isInteger(cfg.backendPort)&&cfg.backendPort>0&&cfg.backendPort<=65535&&
    path.isAbsolute(cfg.dataDir)&&path.isAbsolute(cfg.legacyDatabase),'Unexpected Mac service configuration');
  const origin='http://127.0.0.1:'+cfg.backendPort,entryHash=sha(read(entry));
  const dbFiles={'current-guests':path.join(cfg.dataDir,'city.sqlite'),'legacy-owners':cfg.legacyDatabase,boxing:path.join(live,'runtime/boxing/.private-current-guests/boxing.sqlite')};
  for(const source of Object.values(dbFiles))assert(fs.realpathSync(source)===source&&fs.statSync(source).isFile(),'Invalid live database: '+source);
  assert(new Set(Object.values(dbFiles)).size===3,'Expected three independent databases');
  const lock=path.join(priv,'gameplay-promote.lock'),maintenance=path.join(priv,'maintenance.json');
  const releaseRoot=path.join(priv,'releases');
  fs.mkdirSync(releaseRoot,{recursive:true,mode:0o700});assert(fs.realpathSync(releaseRoot)===releaseRoot,'Invalid releases directory');
  const release=fs.mkdtempSync(path.join(releaseRoot,'gameplay-')),token=randomUUID(),claim=JSON.stringify({token,release,pid:process.pid,gameplayRelease});
  const backupDir=path.join(release,'before'),stagedDir=path.join(release,'next');
  let marked=false,interrupted=false,stopAttempted=false,keepLock=false,supervisor,original;
  const changed=[];
  const state=p=>json(path.join(priv,p));
  function sameRuntime(){
    assert(read(cfgFile).equals(configBytes)&&sha(read(entry))===entryHash,'Service configuration or entrypoint changed');
  }
  function identity(){
    const sup=state('supervisor.json'),b=state('backend.json'),pid=sup.backendPid;
    assert(Number.isSafeInteger(pid)&&pid>1&&b.pid===pid&&b.origin===origin&&b.mode===cfg.mode,'Backend PID/origin records disagree');
    const command=ps(pid,'command'),ppid=Number(ps(pid,'ppid'));
    const executable=command.endsWith(' '+entry)?command.slice(0,-entry.length-1):'';
    assert(path.basename(executable)==='node'&&ppid>1,'Unexpected backend process');
    const start=ps(pid,'lstart');
    const parent={pid:ppid,command:ps(ppid,'command'),start:ps(ppid,'lstart')};
    const recorded=sup.supervisorPid??sup.pid;
    if(recorded!==undefined)assert(recorded===ppid,'Supervisor PID differs from backend parent');
    else{
      const prefix=' '+live+'/',offset=parent.command.indexOf(prefix);
      const script=offset<0?'':parent.command.slice(offset+1);
      assert(script&&/supervis[^/]*\.(?:m?js|cjs|sh)$/i.test(path.basename(script))&&
        fs.realpathSync(script)===script&&fs.statSync(script).isFile(),'Cannot verify live supervisor identity');
    }
    if(supervisor)assert(JSON.stringify(parent)===JSON.stringify(supervisor),'Supervisor changed');
    return {pid,start,parent};
  }
  function owns(file){return read(file).toString()===claim;}
  function mark(){assert(owns(lock),'Release lock changed');fresh(maintenance,claim);marked=true;}
  function unmark(){assert(marked&&owns(maintenance),'Maintenance marker changed');fs.unlinkSync(maintenance);marked=false;}
  function journal(step){fresh(path.join(release,step+'.json'),JSON.stringify({gameplayRelease,step,at:new Date().toISOString(),changed},null,2)+'\n');}
  function active(){
    assert(owns(lock)&&(!marked||owns(maintenance)),'Release or maintenance ownership changed');
    sameRuntime();
  }
  async function verify(which){
    const fetchLocal=async route=>fetch(origin+route,{redirect:'error',signal:AbortSignal.timeout(2000),headers:{'Cache-Control':'no-cache'}});
    const access=await fetchLocal('/api/access');
    assert(access.ok&&access.headers.get('x-city-release')===backendRelease&&typeof (await access.json()).guestRegistration==='boolean','Backend access check failed');
    for(const [file,sums] of files){
      if(!file.startsWith('public/'))continue;
      const res=await fetchLocal('/'+file.slice(7));
      assert(res.ok&&sha(Buffer.from(await res.arrayBuffer()))===sums[which],'Served asset differs: '+file);
    }
  }
  async function stopped(pid){
    if(pid)for(let i=0;i<200&&alive(pid);i++)await wait(100);
    if(pid)assert(!alive(pid),'Backend stop not confirmed');
    const children=execFileSync('/bin/ps',['-ww','-axo','ppid=,command='],{encoding:'utf8'}).split('\n');
    assert(!children.some(row=>{const match=row.trim().match(/^(\d+)\s+(.+)$/);return match&&Number(match[1])===supervisor.pid&&match[2].endsWith(' '+entry);}), 'Supervisor has a pending backend process');
    assert(!await listening(cfg.backendPort),'Backend port remains in use');
    const db=new DatabaseSync(dbFiles['current-guests'],{readOnly:true});
    try{assert(!db.prepare('SELECT pid FROM v42_runtime_lock WHERE id=1').get(),'City database writer lock is still held');}finally{db.close();}
  }
  async function stop(who){
    active();
    const current=identity();
    assert(who.pid===current.pid&&who.start===current.start,'Writer identity changed');
    stopAttempted=true;process.kill(who.pid,'SIGTERM');await stopped(who.pid);
  }
  async function restart(which){
    active();unmark();let failure;
    for(const until=Date.now()+timeoutMs;Date.now()<until;){
      try{active();const who=identity();assert(who.pid!==original.pid||who.start!==original.start,'Original process did not restart');await verify(which);return;}
      catch(e){failure=e;await wait(350);}
    }
    throw Error('Supervisor restart/readback failed: '+failure?.message);
  }
  function copyBytes(dir,file,src,expected){
    const dst=path.join(dir,file),bytes=read(src);
    assert(sha(bytes)===expected,'File changed: '+file);
    fs.mkdirSync(path.dirname(dst),{recursive:true,mode:0o700});fresh(dst,bytes);
  }
  function verifyCurrent(which){for(const [f,s] of files)assert(sha(read(path.join(live,f)))===s[which],'Live source differs: '+f);}
  fresh(lock,claim);
  try{
    assert(!fs.existsSync(maintenance),'Existing maintenance is active');
    original=identity();supervisor=original.parent;
    await verify('before');active();
    for(const [f,s] of files){copyBytes(backupDir,f,path.join(live,f),s.before);copyBytes(stagedDir,f,path.join(stage,f),s.after);}
    fresh(path.join(release,'inventory.json'),JSON.stringify(Object.fromEntries(files),null,2)+'\n');
    // A durable operator receipt exists before any signal or code replacement.
    fresh(path.join(release,'RECOVERY.txt'),'維護識別 '+token+'\n若中斷，先核對 .private-runtime/maintenance.json、gameplay-promote.lock、backend.json 及 supervisor.json 的程序與來源。確認後端停止且資料庫無寫入鎖，再比對 inventory.json 與逐檔雜湊，使用 before/ 回復受影響程式。保留新的存檔；資料庫備份僅供人工修復。驗證後由原監管程序重啟。\n');
    signal?.throwIfAborted();mark();await stop(original);interrupted=true;
    for(const [name,source] of Object.entries(dbFiles))await snapshot(source,path.join(release,name+'.sqlite'));
    verifyCurrent('before');await stopped();active();signal?.throwIfAborted();journal('prepared');
    for(const [f,s] of files){
      active();signal?.throwIfAborted();const bytes=read(path.join(stagedDir,f));
      assert(sha(bytes)===s.after,'Saved stage changed: '+f);
      replace(path.join(live,f),bytes,s.before);changed.push(f);
    }
    verifyCurrent('after');await restart('after');signal?.throwIfAborted();journal('promoted');
    return {status:'promoted',release:gameplayRelease,backups:release,files:changed.length,origin};
  }catch(error){
    try{
      if(stopAttempted&&!interrupted){keepLock=true;throw Error('Original stop was ambiguous');}
      if(interrupted){
        if(!marked){
          mark();
          // If a replacement started, only signal it after validating both PID files
          // and the original supervisor. A stale or half-started process needs review.
          const records=[state('supervisor.json').backendPid,state('backend.json').pid];
          if(records.some(p=>Number.isInteger(p)&&p>1&&alive(p)))await stop(identity());
        }
        await stopped();active();
        const modified=new Set(changed);
        for(const [f,sums] of files){
          assert(sha(read(path.join(live,f)))===(modified.has(f)?sums.after:sums.before),'Concurrent edit during rollback: '+f);
          assert(sha(read(path.join(backupDir,f)))===sums.before,'Backup changed: '+f);
        }
        for(const f of [...changed].reverse()){
          const sums=files.get(f),bytes=read(path.join(backupDir,f));
          assert(sha(bytes)===sums.before,'Backup changed: '+f);
          replace(path.join(live,f),bytes,sums.after);
        }
        verifyCurrent('before');await restart('before');journal('rolled-back');
      }else if(marked){unmark();}
    }catch(recovery){
      keepLock=true;
      if(!marked&&!fs.existsSync(maintenance)){try{mark();}catch{}}
      throw Error(error.message+'; recovery needs review: '+recovery.message+'; '+release);
    }
    throw Error(error.message+(interrupted?'; previous code restarted and read back':'')+'; '+release);
  }finally{if(!keepLock&&owns(lock))fs.unlinkSync(lock);}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const {values}=parseArgs({options:{live:{type:'string'},stage:{type:'string'},bundle:{type:'string'},apply:{type:'boolean'},help:{type:'boolean'}}});
    const usage='node promote.mjs --live <live-dir> --stage <stage-dir> [--bundle <bundle-dir>] --apply';
    if(values.help)console.log(usage);
    else{
      assert(values.apply&&values.live&&values.stage,usage);
      assert(process.platform==='darwin','Apply on the original Mac service host');
      const ctrl=new AbortController();
      for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>ctrl.abort(Error('Promotion cancelled')));
      console.log(JSON.stringify(await promote({...values,bundle:values.bundle||path.dirname(fileURLToPath(import.meta.url)),signal:ctrl.signal})));
    }
  }catch(e){console.error(e.message);process.exitCode=1;}
}
