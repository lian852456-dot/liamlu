const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=path.join(__dirname,'..'),source=f=>fs.readFileSync(path.join(dir,f),'utf8'),P=require('../marketing-public-core.js');
const valid={schema:'marketing-draft-not-reviewed/v1',month:'2027-01',start:'2027-01-01',end:'2027-01-31',offers:[{id:'o1',type:'purchase',model:'Example',brand:'',ram:null,capacity:null,amount:100,start:'2027-01-01',end:'2027-01-31',min:999,max:100000,rents:[],terms:[],plan:'5g',condition:'Synthetic only',combo:'',cap:null},{id:'o2',type:'tradein',model:'Example',brand:'',ram:null,capacity:null,amount:100,start:'2027-01-01',end:'2027-01-31',min:999,max:100000,rents:[],terms:[],plan:'any',condition:'Synthetic only',combo:'',cap:null}],cards:[['mobile','mo幣多 999'],['mobile','影音多｜999'],['broadband','好速'],['insurance','新復原者']].map(([section,title],i)=>({id:'c'+i,section,title,headline:'Synthetic',lines:['Synthetic only']}))};
const candidate={schema:'marketing-candidate/v1',reviewNotes:['Must review'],skipped:['Synthetic omission'],draft:valid};
function runtime(approve=true,old=[]){
 const ids=[...source('marketing-offer-upload.html').matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]),nodes=new Map(ids.map(id=>[id,{hidden:false,value:'',textContent:'',innerHTML:'',checked:false,disabled:false,replaceChildren(){}}])),saves=[],confirms=[];
 const L={readAll:()=>old,refresh:async()=>old,state:()=> 'ready',save:async c=>{saves.push(c);return c},message:e=>e.message};
 const ctx={document:{getElementById:id=>nodes.get(id)},MarketingPublic:P,MarketingLocalStore:L,MarketingDM:{},addEventListener(){},confirm:s=>{confirms.push(s);return approve}};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(source('marketing-review-ui.js'),ctx);
 return {get:id=>nodes.get(id),saves,confirms,load:async raw=>{const e=nodes.get('candidateFile');e.files=[{size:100,text:async()=>JSON.stringify(raw)}];await e.onchange();}};
}
test('candidate local import starts unchecked, lists all categories, and saves only after review',async()=>{
 const ui=runtime();await ui.load(candidate);assert.match(ui.get('status').textContent,/尚未更新/);assert.equal(ui.get('verify').checked,false);assert.equal(ui.get('apply').disabled,true);assert.match(ui.get('coverage').textContent,/門號 0\/1.*影音 0\/1.*好速 0\/1.*新復原者 0\/1.*舊換新 0\/1/);
 ui.get('allCategories').onclick();assert.equal(ui.get('apply').disabled,true);assert.match(ui.get('coverage').textContent,/門號 1\/1.*影音 1\/1.*好速 1\/1.*新復原者 1\/1.*舊換新 1\/1/);
 ui.get('verify').checked=true;ui.get('verify').onchange();await ui.get('apply').onclick();assert.equal(ui.saves.length,1);assert.equal(ui.saves[0].cards.length,4);assert.equal(ui.saves[0].offers.length,2);
});
test('partial selection warning names missing categories and cancel preserves existing version',async()=>{
 const ui=runtime(false,[P.validate({...valid,schema:P.SCHEMA})]);await ui.load(candidate);ui.get('all').onclick();ui.get('verify').checked=true;ui.get('verify').onchange();await ui.get('apply').onclick();assert.equal(ui.saves.length,0);assert.match(ui.confirms[0],/門號、影音、好速、新復原者、舊換新/);assert.match(ui.get('result').textContent,/已取消/);
});
test('reject official-shaped or malformed candidate; no implicit approval',async()=>{
 const ui=runtime();await ui.load({...candidate,draft:{...valid,schema:P.SCHEMA}});assert.match(ui.get('status').textContent,/未能讀取候選資料/);assert.equal(ui.saves.length,0);await ui.load({...candidate,draft:{...valid,cards:[{id:'invalid'}]}});assert.match(ui.get('status').textContent,/未能讀取候選資料/);assert.equal(ui.saves.length,0);
});
