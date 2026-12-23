const {test}=require('node:test');
const assert=require('node:assert/strict');
const K=require('../kpi-battle-controller.js');

const stores=['酒泉','永吉','復興南','杭州南','萬大','通化','大稻埕','三創','六張犁'];
function bundle(rank=20, matched=true){
  const profile={store:'台北酒泉',role:'employee'};
  const data={meta:{month:'2026-12',monthDays:31,snapshotDay:22,period:'2026/12/01 ~ 12/22',sourceFile:'1223.xlsx'},
    items:[],aggregateRates:{},stores:stores.map((name,i)=>({code:'SYN'+i,name:'台北'+name,official:1.1,items:{}})),persons:[]};
  const snapshot={kpiBattle:{report_date:'2026-12-22',data_as_of_date:'2026-12-22',source_file:matched?'1223.xlsx':'1222.xlsx',
    aggregate:{company_rank:rank},stores:stores.map((name,i)=>({store:'台北'+name,company_rank:rank+i+1})),personal:[]}};
  return {privateResult:{status:'ok',profile,snapshot},kpiResult:{status:'ok',profile,data}};
}
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function harness(){
  const nodes=new Map();
  function element(tag='div'){
    return {tag,children:[],childNodes:[],style:{},dataset:{},attributes:{},classList:{add(){},toggle(){}},disabled:false,textContent:'',innerHTML:'',
      setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];if(k==='disabled')this.disabled=false;},
      replaceChildren(...items){this.children=items;},append(...items){this.children.push(...items);},
      after(node){nodes.set(node.id,node);},before(node){nodes.set(node.id,node);},addEventListener(){}};
  }
  const toolbar=element('button'),content=element(),source=element(),employee=element('input');
  employee.value='SYNTHETIC';employee.offsetParent={};
  nodes.set('kpiBattleContent',content);nodes.set('kpiBattleSourceNote',source);
  const document={getElementById:id=>nodes.get(id)||null,createElement:element,addEventListener(){},
    querySelector(sel){return sel==='.compact-refresh'?toolbar:sel==='#privateEmployeeId'?employee:null;},
    querySelectorAll(sel){return sel==='#privateEmployeeId'?[employee]:[];}};
  const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)||'',setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
  const win={document,localStorage:storage(),sessionStorage:storage(),crypto:{randomUUID:()=> 'synthetic-device'},setTimeout};
  let post=()=>{throw Error('unexpected legacy action');};
  const controller=K.create({compactOverview:true,window:win,document,post:p=>post(p),retryDelaysMs:[],logger:{warn(){},info(){},error(){}}});
  return {win,controller,toolbar,content,nodes,setPost:fn=>{post=fn;}};
}
function state(h,label,busy,disabled){
  assert.equal(h.toolbar.textContent,label);
  assert.equal(h.toolbar.attributes['aria-busy'],String(busy));
  assert.equal(h.toolbar.disabled,disabled);
}
function ranks(h,rank){
  const values=[rank,...stores.map((_,i)=>rank+i+1)];
  assert.deepEqual([h.controller.getData().aggregate.company_rank,...h.controller.getData().stores.map(s=>s.company_rank)],values);
  const body=h.content.innerHTML.match(/class="compact-matrix"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/)[1];
  assert.deepEqual([...body.matchAll(/<\/th><td>(\d+)<\/td>/g)].map(m=>Number(m[1])),values);
}
test('protected manual refresh shows progress, blocks duplicate clicks and repaints ten formal rank cells',async()=>{
  const h=harness(),pending=deferred();let calls=0;
  h.controller.acceptB(bundle());
  ranks(h,20);state(h,'重新讀取',false,false);
  h.win.DashboardB={active:()=>true,refresh:async(...args)=>{assert.deepEqual(args,[true,true]);calls++;await pending.promise;h.controller.acceptB(bundle(30));return true;}};
  const request=h.controller.login({refresh:true});
  state(h,'讀取中…',true,true);ranks(h,20);
  await h.controller.login({refresh:true});assert.equal(calls,1);
  pending.resolve();assert.equal(await request,true);
  state(h,'已讀取・重新讀取',false,false);ranks(h,30);
  assert.match(h.toolbar.title,/讀取完成/);
});
test('protected transport failure preserves exact previous render and enables successful retry',async()=>{
  const h=harness();h.controller.acceptB(bundle());const old=h.controller.getData(),html=h.content.innerHTML;
  let calls=0;
  h.win.DashboardB={active:()=>true,refresh:async()=>{calls++;if(calls===1)return false;if(calls===2)throw Error('synthetic network');h.controller.acceptB(bundle(30));return true;}};
  for(let i=0;i<2;i++){
    assert.equal(await h.controller.login({refresh:true}),false);
    state(h,'讀取未完成・重試',false,false);
    assert.equal(h.controller.getData(),old);assert.equal(h.content.innerHTML,html);
    assert.match(h.toolbar.title,/仍顯示上次資料/);
  }
  assert.equal(await h.controller.login({refresh:true}),true);state(h,'已讀取・重新讀取',false,false);ranks(h,30);
});
test('late refresh after revocation cannot overwrite new authorized toolbar or expose old data',async()=>{
  const h=harness(),pending=deferred();h.controller.acceptB(bundle());
  h.win.DashboardB={active:()=>true,refresh:()=>pending.promise};
  const request=h.controller.login({refresh:true});state(h,'讀取中…',true,true);
  h.controller.failClosed('登入已到期');
  assert.equal(h.controller.getData(),null);state(h,'重新讀取',false,true);
  assert.doesNotMatch(h.content.innerHTML,/compact-matrix/);
  h.controller.acceptB(bundle(50));ranks(h,50);state(h,'重新讀取',false,false);
  pending.resolve(false);await request;
  ranks(h,50);state(h,'重新讀取',false,false);
});
test('source mismatch never borrows company ranks from stale snapshot',async()=>{
  const h=harness();h.controller.acceptB(bundle());
  h.win.DashboardB={active:()=>true,refresh:async()=>{h.controller.acceptB(bundle(90,false));return true;}};
  await h.controller.login({refresh:true});
  assert.equal(h.controller.getData().supplement_synced,false);
  assert.equal(h.controller.getData().aggregate.company_rank,null);
  assert.ok(h.controller.getData().stores.every(s=>s.company_rank===null));
  const body=h.content.innerHTML.match(/class="compact-matrix"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/)[1];
  assert.equal([...body.matchAll(/<\/th><td>—<\/td>/g)].length,10);
});
test('legacy refresh re-enables toolbar after success or transient failure and retries without losing ranks',async()=>{
  const h=harness();let mode=0,calls=0;h.win.sessionStorage.setItem('north12b_private_dashboard_employee_id','SYNTHETIC');
  h.setPost(async p=>{calls++;if(p.action==='private_access')return bundle(20+mode*10).privateResult;if(mode===1)throw Object.assign(Error('503'),{kind:'http',httpStatus:503});return bundle(20+mode*10).kpiResult;});
  await h.controller.login({refresh:true});state(h,'已讀取・重新讀取',false,false);ranks(h,20);
  mode=1;const previous=h.controller.getData();
  await h.controller.login({refresh:true});state(h,'讀取未完成・重試',false,false);assert.equal(h.controller.getData(),previous);
  mode=2;await h.controller.login({refresh:true});state(h,'已讀取・重新讀取',false,false);ranks(h,40);assert.equal(calls,6);
});
