import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as wait} from 'node:timers/promises';
import {promote} from '../tools/promote.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const backend=`import fs from 'node:fs';import http from 'node:http';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';
const live=path.dirname(process.argv[1]),priv=path.join(live,'.private-runtime');
if(fs.existsSync(path.join(priv,'maintenance.json')))process.exit(1);
const cfg=JSON.parse(fs.readFileSync(path.join(priv,'config.json')));
const db=new DatabaseSync(path.join(cfg.dataDir,'city.sqlite'));
db.prepare('INSERT INTO v42_runtime_lock VALUES(1,?)').run(process.pid);
const server=http.createServer((req,res)=>{
 res.setHeader('x-city-release','original');if(req.url==='/api/access')return res.end(JSON.stringify({guestRegistration:true}));
 const file=path.join(live,'public',req.url.slice(1));if(fs.existsSync(file)){
 const bytes=fs.readFileSync(file);if(bytes.toString().includes('concurrent')){fs.writeFileSync(file,'newer edit');return res.end('invalid');}return res.end(bytes.toString().includes('rejected')?'invalid browser asset':bytes);
 }res.writeHead(404).end();
});
server.listen(cfg.backendPort,'127.0.0.1',()=>fs.writeFileSync(path.join(priv,'backend.json'),JSON.stringify({pid:process.pid,origin:'http://127.0.0.1:'+cfg.backendPort,mode:cfg.mode})));
process.on('SIGTERM',()=>{db.exec('DELETE FROM v42_runtime_lock');db.close();server.closeAllConnections();server.close(()=>process.exit());});
`;
const supervisor=`import fs from 'node:fs';import path from 'node:path';import {spawn} from 'node:child_process';
const live=path.dirname(process.argv[1]),priv=path.join(live,'.private-runtime');let child,closing=false;
setInterval(()=>{if(child||closing||fs.existsSync(path.join(priv,'maintenance.json')))return;
 child=spawn(process.execPath,[path.join(live,'backend-main.mjs')],{stdio:'ignore'});
 fs.writeFileSync(path.join(priv,'supervisor.json'),JSON.stringify({backendPid:child.pid,supervisorPid:process.pid}));
 child.once('exit',()=>{child=null;if(closing)process.exit();});},50);
process.on('SIGTERM',()=>{closing=true;if(child)child.kill('SIGTERM');else process.exit();});
`;
for(const outcome of ['accept','reject','concurrent']){
  const rejected=outcome==='reject',concurrent=outcome==='concurrent';
  test(concurrent?'a concurrent live edit is preserved with maintenance held':rejected?'asset readback failure restores only previous code and brings backend back':'promotion uses existing supervisor, snapshots all databases, preserves other files',async()=>{
    const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'promote-')),live=path.join(root,'live'),stage=path.join(root,'stage'),bundle=path.join(root,'bundle'),priv=path.join(live,'.private-runtime'),dbDir=path.join(root,'data'),box=path.join(live,'runtime/boxing/.private-current-guests');
    const asset='public/game.js',before='let city=1;\n',after=concurrent?'let concurrent=true;\n':rejected?'let city="rejected";\n':'let city=2;\n';
    const server=net.createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;await new Promise(r=>server.close(r));
    const legacy=path.join(dbDir,'legacy.sqlite'),dbs=[path.join(dbDir,'city.sqlite'),legacy,path.join(box,'boxing.sqlite')];
    for(const dir of [priv,box,dbDir,path.join(live,'public'),path.join(stage,'public'),bundle])fs.mkdirSync(dir,{recursive:true});
    for(const source of dbs){const db=new DatabaseSync(source);db.exec('CREATE TABLE progress(value);INSERT INTO progress VALUES(42);CREATE TABLE v42_runtime_lock(id,pid)');db.close();}
    const write=(file,data)=>fs.writeFileSync(file,typeof data==='string'?data:JSON.stringify(data,null,2)+'\n');
    write(path.join(priv,'config.json'),{dataDir:dbDir,legacyDatabase:legacy,backendPort:port,mode:'mac-persistent'});
    write(path.join(live,'backend-main.mjs'),backend);write(path.join(live,'supervisor.mjs'),supervisor);
    write(path.join(live,asset),before);write(path.join(stage,asset),after);
    const stable={release:'original',latestOwnerRepair:'keep',records:[{file:asset,sha256:sha(before)}]};
    write(path.join(live,'stable-manifest.json'),stable);
    const patch='illustrative fixture',patchSha256=sha(patch);write(path.join(bundle,'gameplay.patch'),patch);
    write(path.join(bundle,'manifest.json'),{release:'new',patchSha256,files:[{path:asset,beforeSha256:sha(before),afterSha256:sha(after)}]});
    stable.records[0].sha256=sha(after);stable.gameplayRelease={release:'new',patchSha256};write(path.join(stage,'stable-manifest.json'),stable);
    const supervisorProcess=spawn(process.execPath,[path.join(live,'supervisor.mjs')],{stdio:'ignore'});
    try{
      for(let i=0;i<100&&!fs.existsSync(path.join(priv,'backend.json'));i++)await wait(50);
      const promotion=promote({live,stage,bundle,timeoutMs:2500});
      if(concurrent)await assert.rejects(promotion,/Concurrent edit during rollback/);
      else if(rejected)await assert.rejects(promotion,/previous code restarted and read back/);
      else assert.equal((await promotion).status,'promoted');
      assert.equal(fs.readFileSync(path.join(live,asset),'utf8'),concurrent?'newer edit':rejected?before:after);
      assert.equal(fs.existsSync(path.join(priv,'maintenance.json')),concurrent);
      const [release]=fs.readdirSync(path.join(priv,'releases'));
      for(const file of ['current-guests.sqlite','legacy-owners.sqlite','boxing.sqlite']){const db=new DatabaseSync(path.join(priv,'releases',release,file),{readOnly:true});assert.equal(db.prepare('SELECT value FROM progress').get().value,42);db.close();}
      for(const file of dbs){const db=new DatabaseSync(file,{readOnly:true});assert.equal(db.prepare('SELECT value FROM progress').get().value,42);db.close();}
      if(!rejected&&!concurrent)await assert.rejects(promote({live,stage,bundle}),/Live source differs/);
    }finally{const exited=once(supervisorProcess,'exit');supervisorProcess.kill('SIGTERM');await exited;fs.rmSync(root,{recursive:true,force:true});}
  });
}
