const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('../marketing-public-core.js');
const month='2099-01',start=month+'-01',end=month+'-31',model='Test Phone Alpha',base={model,brand:'',ram:12,capacity:256,amount:1000,start,end,min:0,max:100000,rents:[],terms:[24,30,36,48],plan:'5g',exclude1399_48:false,condition:'合成資格',combo:'',cap:null};
const offer=(id,type,patch={})=>({...base,id,type,...patch});
const catalog=(offers,cards=[])=>P.validate({schema:P.SCHEMA,month,start,end,offers,cards});
const q={model,brand:'',ram:'12GB',capacity:'256GB',price:21800,rent:1399,term:48,plan:'5G CBG',versionDate:start};
test('included discount is displayed but never subtracted, extra quote preserves base price',()=>{const c=catalog([offer('i','purchase'),offer('t','tradein',{amount:2000})]);assert.equal(P.eligible(c,q,start).length,2);assert.throws(()=>P.quote(c,q,['i'],true,start));assert.deepEqual(P.quote(c,q,['t'],true,start),{base:21800,discount:2000,after:19800,capped:false});assert.equal(q.price,21800);});
test('exact model/spec/plan/term and price month gating',()=>{const c=catalog([offer('i','purchase',{rents:[1399],exclude1399_48:true})]);assert.equal(P.eligible(c,q,start).length,0);assert.equal(P.eligible(c,{...q,term:30},start).length,1);for(const p of [{model:model+' Pro'},{capacity:'512GB'},{ram:'8GB'},{plan:'企業5G'},{plan:'4G'},{rent:999},{versionDate:'2098-12-28'},{enterprise:true}])assert.equal(P.eligible(c,{...q,term:30,...p},start).length,0);assert.equal(P.eligible(c,{...q,term:30},'2099-02-01').length,0);});
test('explicit three-way stack permits trade-in, one loyalty-brand group and one upgrade group; cap is total',()=>{const c=catalog([offer('t','tradein',{amount:2000,combo:'three',cap:4500}),offer('r','return',{combo:'three',amount:2000}),offer('n','newfriend',{combo:'three',amount:1000}),offer('u','upgrade',{combo:'three',amount:4000}),offer('v','upgrade4',{combo:'three',amount:4000})]);assert.equal(P.quote(c,q,['t','r','u'],true,start).discount,4500);assert.equal(P.quote(c,q,['t','r','u'],true,start).capped,true);assert.throws(()=>P.quote(c,q,['r','n'],true,start));assert.throws(()=>P.quote(c,q,['u','v'],true,start));});
test('unknown compatibility is rejected; eligibility confirmation mandatory; excessive discount blocked',()=>{const c=catalog([offer('t','tradein'),offer('u','upgrade')]);assert.throws(()=>P.quote(c,q,['t','u'],true,start));assert.throws(()=>P.quote(c,q,['t'],false,start));assert.throws(()=>P.quote(c,{...q,price:500},['t'],true,start));});
test('atomic local update retains other months; drops confidential extra fields and rejects invalid package',()=>{let x;const s={setItem(k,v){x=v;},getItem(){return x;}};const raw={schema:P.SCHEMA,month,start,end,offers:[{...offer('t','tradein'),sourceFile:'never retained',code:'internal'}],cards:[{id:'c',section:'mobile',title:'合成專案',headline:'測試月租',lines:['測試條件'],rawSlide:'never retained'}],secret:'confidential'};P.store(s,raw);assert.equal(P.readAll(s).length,1);assert.equal(P.current(s,start).offers[0].amount,1000);assert.doesNotMatch(x,/never retained|internal|confidential|rawSlide/);const previous=x;assert.throws(()=>P.store(s,{...raw,offers:[{...raw.offers[0],amount:null}]}));assert.equal(previous,x);});
test('legacy price quote never subtracts included purchase',()=>{const C=require('../promotion-catalog-core.js'),r={type:'purchase',start,end,status:'new',benefits:[{kind:'discount',amount:1000}]};assert.throws(()=>C.quote(2000,r,r.benefits[0],start,true),/已含/);});
test('Galaxy A57 verified product code matches only the right model, memory and month',()=>{
 const row={...q,model:'Samsung Galaxy A57 A576BE (5G)',brand:'Samsung',capacity:'512GB'};
 const c=catalog([offer('a','purchase',{brand:'Samsung',model:'Galaxy A57',capacity:512})]);
 assert.equal(P.eligible(c,row,start).length,1);
 for(const patch of [{model:'Galaxy A57 Pro A576BE (5G)'},{model:'Galaxy A57 A576BX (5G)'},{brand:'Google'},{capacity:'256GB'},{versionDate:'2098-12-15'}])assert.equal(P.eligible(c,{...row,...patch},start).length,0);
});
test('ordinary 5G XH headings offer conditional CBG choices without changing date or eligibility guards',()=>{
 const c=catalog(['tradein','return','newfriend','upgrade','upgrade4'].map((type,i)=>offer('alias'+i,type,{plan:i?'cbg':'any',combo:'three',min:i>=3?1399:0,amount:(i+1)*100})));
 const row=(rent,term,suffix='')=>({...q,rent,term,project:'5G-新申裝/續約',raw:'5G_XH('+term+')-新申裝/續約／'+rent+'H'+suffix,plan:'5G-新申裝/續約'});
 for(const term of [24,30,36,48]){
  assert.equal(P.cbgMode(row(1399,term)),'conditional');
  assert.equal(P.eligible(c,row(1399,term),start).length,5);
  assert.equal(P.eligible(c,row(999,term),start).length,3);
 }
 for(const suffix of ['_VIP','_加碼版','_VIP加碼版'])assert.equal(P.eligible(c,row(1399,48,suffix),start).length,5);
 const selected=['alias0','alias1','alias3'];const r=row(1399,48);
 assert.throws(()=>P.quote(c,r,selected,false,start));
 assert.equal(P.quote(c,r,selected,true,start).after,21100);
 assert.throws(()=>P.quote(c,r,['alias1','alias2'],true,start));
 assert.throws(()=>P.quote(c,r,['alias3','alias4'],true,start));
 for(const patch of [{enterprise:true},{plan:'企客 5G'},{plan:'精選T專案'},{project:'其他5G'},{raw:'5G_XH(24)-新申裝/續約／1399H'},{raw:'5G_XH(48)-新申裝/續約／999H'},{raw:'5G_XH(48)-新申裝/續約／1399H_其他'}]){
  assert.equal(P.cbgMode({...r,...patch}),'');
  assert.equal(P.eligible(c,{...r,...patch},start).filter(x=>x.plan==='cbg').length,0);
 }
 assert.equal(P.eligible(c,{...r,versionDate:'2098-12-01'},start).length,0);
 assert.equal(P.eligible(c,r,'2099-02-01').length,0);
});
