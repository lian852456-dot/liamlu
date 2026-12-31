const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const P=require('../marketing-public-core.js');
const source=fs.readFileSync(require('node:path').join(__dirname,'../marketing-local-store.js'),'utf8');
function catalog(month,sections,phone=true){
 const start=month+'-01',end=month==='2027-02'?month+'-28':month+'-31';
 return P.validate({schema:P.SCHEMA,month,start,end,offers:phone?[{id:'test-phone',type:'purchase',model:'Synthetic model',brand:'',ram:null,capacity:null,amount:100,start,end,min:999,max:100000,rents:[],terms:[],plan:'5g',condition:'Synthetic only',combo:'',cap:null}]:[],cards:sections.map((section,i)=>({id:'test-'+i,section:section==='media'?'mobile':section,title:section==='media'?'影音多｜合成':'Synthetic '+section,headline:'Synthetic',lines:['Synthetic only']}))});
}
// Minimal IndexedDB double: reads occur asynchronously, writes commit as an
// atomic copy, and abort discards queued operations.
function runtime(initial=[],legacy=[]){
 let committed=new Map(initial.map(v=>[v.month,v]));
 function transaction(){
  const work=new Map(committed),tx={error:null},queue=[];let running=false,aborted=false;
  const pump=()=>{if(running||aborted)return;running=true;queueMicrotask(()=>{running=false;if(aborted)return;const fn=queue.shift();if(fn){fn();pump();}else{committed=work;tx.oncomplete?.();}});};
  function req(fn){const r={};queue.push(()=>{r.result=fn();r.onsuccess?.();});pump();return r;}
  tx.objectStore=()=>({getAll:()=>req(()=>[...work.values()]),getAllKeys:()=>req(()=>[...work.keys()]),get:k=>req(()=>work.get(k)),put:v=>req(()=>{work.set(v.month,v);return v.month;})});
  tx.abort=()=>{aborted=true;queueMicrotask(()=>tx.onabort?.());};
  return tx;
 }
 const db={transaction,close(){}};
 const ctx={MarketingPublic:P,indexedDB:{open(){const r={result:db};queueMicrotask(()=>r.onsuccess());return r;}},localStorage:{getItem:()=>JSON.stringify(legacy)},setTimeout,clearTimeout,Event:class{},document:{addEventListener(){}},addEventListener(){},dispatchEvent(){}};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(source,ctx);return ctx.MarketingLocalStore;
}
const all=['mobile','media','broadband','insurance','tradein'];
test('partial same-month file cannot erase five reviewed categories',async()=>{
 const jan=catalog('2027-01',all),dec=catalog('2026-12',['broadband']);
 const L=runtime([jan,dec]);await L.refresh();
 await assert.rejects(L.save(catalog('2027-01',[])),/門號、影音、好速、新復原者、舊換新/);
 assert.deepEqual(JSON.parse(JSON.stringify(await L.refresh())),[jan,dec]);
});
test('complete same-month correction and a different month are allowed',async()=>{
 const jan=catalog('2027-01',all),L=runtime([jan]);await L.refresh();
 const next=P.validate({...jan,cards:jan.cards.map(x=>({...x,headline:'Correction'}))});await L.save(next);
 const feb=catalog('2027-02',['mobile']);await L.save(feb);
 assert.deepEqual(JSON.parse(JSON.stringify(await L.refresh())),[feb,next]);
});
test('legacy richer reviewed copy prevents loss even if IndexedDB has partial version',async()=>{
 const jan=catalog('2027-01',all),partial=catalog('2027-01',[]);
 const L=runtime([partial],[jan]);await L.refresh();
 await assert.rejects(L.save(partial),/缺少既有分類/);
 await L.save(jan);
 assert.deepEqual(JSON.parse(JSON.stringify(await L.refresh())),[jan]);
});
test('partial update also protects separately reviewed phone offers',async()=>{
 const jan=catalog('2027-01',all),L=runtime([jan]);await L.refresh();
 await assert.rejects(L.save(catalog('2027-01',all,false)),/手機優惠/);
 assert.deepEqual(JSON.parse(JSON.stringify(await L.refresh())),[jan]);
});
