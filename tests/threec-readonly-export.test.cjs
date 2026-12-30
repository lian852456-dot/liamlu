const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const E=require('../threec-readonly-export.js'),A=require('../threec-readonly-assets.js'),H=require('../offline-html.js'),F=require('./threec-search-fixture.cjs'),Q=require('../quote-reference-core.js'),R=require('./tradein-reference-full-fixture.cjs');
test('exports every source row and original condition with scoped data and the existing offline profile',()=>{
 for(const kind of ['shopping','tradein']){
  const response=F[kind]();response.token='DO_NOT_EXPORT';response.registry={secret:'DO_NOT_EXPORT'};response.snapshot.secret='DO_NOT_EXPORT';response.snapshot.rows[0].employeeId='DO_NOT_EXPORT';const before=JSON.stringify(response);
  const projected=E.project(kind,response),html=E.build(kind,{shopping:kind==='shopping'?response:F.shopping(),tradein:kind==='tradein'?response:F.tradein()},A);
  assert.equal(projected.response.snapshot.rows.length,response.snapshot.rows.length);assert.equal(JSON.stringify(response),before);
  if(kind==='shopping')assert.deepEqual(projected.response.snapshot.rows.map(r=>r.project_prices),response.snapshot.rows.map(r=>r.project_prices));
  else assert.deepEqual(projected.response.snapshot.rows.map(r=>r.quotes),response.snapshot.rows.map(r=>r.quotes));
  assert.ok(html.startsWith('<!doctype html>\n'));assert.ok(html.includes(H.CSP));assert.ok(html.includes(H.PROFILE));
  assert.doesNotMatch(html,/DO_NOT_EXPORT|script\.google|<script[^>]*src=|<link[^>]*href=|<iframe|<form|type="module"|type="file"|localStorage|sessionStorage|fetch\(/);
  new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
 }
});
test('untrusted price text cannot escape the JSON script and incomplete sources fail closed',()=>{
 const r=F.shopping();r.snapshot.rows[0].model='</script><img src=x onerror=alert(1)>';const html=E.build('shopping',{shopping:r,tradein:F.tradein()},A);assert.ok(!html.includes('</script><img'));assert.ok(html.includes('\\u003c/script>'));
 assert.throws(()=>E.project('shopping',{status:'ok',snapshot:null}));
 assert.throws(()=>E.project('shopping',{...r,snapshot:{...r.snapshot,row_count:1}}),/筆數/);
 assert.throws(()=>E.project('tradein',r),/來源/);
 assert.throws(()=>E.project('shopping',{...r,snapshot:{...r.snapshot,source_version_date:''}}),/日期/);
});
test('local reference retains zero-as-pending, source validity, part numbers and Mac grade definitions',()=>{
 const raw={standard:{'機款主檔':[{'機款ID':'D1','系列':'合成新機','容量':'256G','品牌':'Test'}]},prices:{fields:['id','project','tariff','term','rent','price','retail'],dicts:[['D1'],['5G_XH(24)-新申裝/續約'],['999H'],[24],[999],[0],[29900]],rows:[[0,0,0,0,0,0,0]]},priceSource:{file:'synthetic.xls',date:'2026-11-02'},recycle:R.fixture()};
 const reference=Q.convert(raw,'a'.repeat(64));const exported=E.project('tradein',reference.tradein).response;
 assert.deepEqual(exported.referenceCatalog,reference.tradein.referenceCatalog);assert.equal(exported.localReference,true);assert.equal(exported.referenceCatalog.devices.find(d=>d.id==='zero').variants[0].items[0].price,0);
 const html=E.build('tradein',reference,A);assert.ok(html.includes('合成A等條件'));assert.ok(html.includes('2026-11-30'));assert.ok(html.includes('MAC-A'));
});
test('generated display assets stay in sync with the approved page and runtime sources',()=>{
 const before=fs.readFileSync(require.resolve('../threec-readonly-assets.js'),'utf8');require('node:child_process').execFileSync(process.execPath,['scripts/build-threec-readonly-assets.mjs'],{cwd:require('node:path').resolve(__dirname,'..')});assert.equal(fs.readFileSync(require.resolve('../threec-readonly-assets.js'),'utf8'),before);
});
test('integrated export requires both catalogs and never mixes official with reference sources',()=>{
 assert.throws(()=>E.build('shopping',{shopping:F.shopping(),tradein:null},A),/完整讀取/);
 assert.throws(()=>E.projectPair({shopping:{...F.shopping(),localReference:true},tradein:F.tradein()}),/來源不同/);
 const sources={shopping:F.shopping(),tradein:F.tradein()},payload=E.projectPair(sources),html=E.build('shopping',sources,A);
 assert.equal(payload.shopping.snapshot.rows.length,sources.shopping.snapshot.rows.length);assert.equal(payload.tradein.snapshot.rows.length,sources.tradein.snapshot.rows.length);
 assert.match(html,/手機專案與舊換新查價/);assert.match(html,/手機專案查詢<\/button>/);assert.match(html,/舊換新回收價<\/button>/);
});
test('one-click export preserves reviewed January offers, source hash/date and exact month gate',()=>{
 const P=require('../marketing-public-core.js'),sources={shopping:F.shopping(),tradein:F.tradein()};
 sources.shopping.snapshot.source_version_date='2026-12-31';
 const offer={id:'t',type:'tradein',model:'Test Phone',brand:'',ram:null,capacity:null,amount:2000,start:'2027-01-01',end:'2027-01-31',min:0,max:100000,rents:[1399],terms:[24],plan:'5g',exclude1399_48:false,condition:'合成資格',combo:'',cap:null,rawSlide:'DO_NOT_EXPORT_RAW'};
 const catalog={schema:P.SCHEMA,month:'2027-01',start:'2027-01-01',end:'2027-01-31',offers:[offer,{...offer,id:'p',type:'purchase'}],cards:[],secret:'DO_NOT_EXPORT_RAW'};
 assert.throws(()=>E.build('shopping',sources,A,catalog),/月份不符/);
 assert.throws(()=>E.marketingProjection({...sources.shopping.snapshot,source_version_date:'2026-12-30'},catalog,'2027-01'),/月份不符/);
 assert.throws(()=>E.marketingProjection(sources.shopping.snapshot,{...catalog,schema:'marketing-draft-not-reviewed/v1'},'2027-01'));
 const pack=E.marketingProjection(sources.shopping.snapshot,catalog,'2027-01');
 assert.equal(pack.priceDate,'2026-12-31');assert.equal(pack.priceMonth,'2027-01');assert.equal(pack.priceHash,sources.shopping.snapshot.snapshot_hash);assert.equal(pack.catalog.offers.length,2);
 const q={model:'Test Phone',brand:'',price:10000,rent:1399,term:24,plan:'5G',versionDate:pack.priceMonth+'-01'};
 assert.equal(P.eligible(pack.catalog,q,'2026-12-31').length,0);
 assert.equal(P.eligible(pack.catalog,q,'2027-01-01').length,2);
 assert.throws(()=>P.quote(pack.catalog,q,['p'],true,'2027-01-01'));
 assert.equal(P.quote(pack.catalog,q,['t'],true,'2027-01-01').after,8000);
 assert.equal(P.eligible(pack.catalog,q,'2027-02-01').length,0);
 const html=E.build('shopping',sources,A,catalog,'2027-01');
 assert.match(html,/2027-01 已核對手機優惠 2 項/);
 assert.match(html,/核對優惠明細/);
 assert.doesNotMatch(html,/DO_NOT_EXPORT_RAW|script\.google|<script[^>]*src=|<link[^>]*href=|<iframe|<form|type="file"|localStorage|sessionStorage|fetch\(/);
 new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
});
test('exact supervisor-confirmed 12/31 official snapshot binds January automatically; other 12/31 snapshots do not',()=>{
 const P=require('../marketing-public-core.js'), exact={source_version_date:'2026-12-31',snapshot_hash:'b919ea3e27f1e59fd49c1ed77536110e',source_file_sha256:'a6e0647a2ec2cb19e97169cccf090579af23cae06f27f214ab1e402e06fe49d7'};
 assert.equal(P.priceMonth(exact),'2027-01');assert.equal(P.priceMonth({...exact,snapshot_hash:'other'}),'2026-12');
 assert.equal(P.priceMonth({...exact,source_file_sha256:'other'}),'2026-12');
});
