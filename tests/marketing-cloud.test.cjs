const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync(require.resolve('../gas/MarketingCatalog.gs'),'utf8'),ctx);
const P=require('../marketing-public-core.js');
const catalog=P.validate({schema:P.SCHEMA,month:'2027-01',start:'2027-01-01',end:'2027-01-31',offers:[],cards:[{id:'fake',section:'mobile',title:'合成門號方案',headline:'合成資費',lines:['合成資格']}]});
const clone=x=>JSON.parse(JSON.stringify(x));
function fixture(){
 const rows=new Map(),ptr=new Map(),d={pointer:m=>ptr.get(m)||null,read:key=>clone(rows.get(key)),write:(m,row)=>{const k='file'+rows.size;rows.set(k,clone(row));return k;},setPointer:(m,k)=>{if(k)ptr.set(m,k);else ptr.delete(m);},digest:s=>crypto.createHash('sha256').update(s).digest('hex'),now:()=> '2026-12-30T05:00:00Z'};
 return {api:ctx.North12BMarketingCatalog_.adapter(d),rows,ptr,d};
}
const input=(p={})=>({month:catalog.month,catalog,sourceDate:'2026-12-29',sourceVersion:1,expectedRevision:'',confirmPublish:true,...p});
test('deny normal staff publish; permit exact month read with no data or validated private package',()=>{
 const {api,rows}=fixture();assert.equal(api.read(catalog.month,false).published,false);
 assert.throws(()=>api.publish(input(),false),/B_AUTH_DENIED/);assert.equal(rows.size,0);
 const result=api.publish(input(),true);assert.equal(result.published,true);
 assert.deepEqual(clone(api.read(catalog.month,false).record.catalog),catalog);
 assert.equal(api.read(catalog.month,false).canPublish,false);assert.equal(api.read('2026-12',false).published,false);
});
test('CAS prevents overwrite from older or conflicting source; identical retry deduplicates; versions retained',()=>{
 const {api,rows}=fixture(),a=api.publish(input(),true);
 assert.equal(api.publish(input(),true).record.revision,a.record.revision);assert.equal(rows.size,1);
 assert.throws(()=>api.publish(input({sourceVersion:2}),true),/MARKETING_VERSION_CONFLICT/);
 assert.throws(()=>api.publish(input({sourceDate:'2026-12-28',sourceVersion:3,expectedRevision:a.record.revision}),true),/MARKETING_VERSION_CONFLICT/);
 const b=api.publish(input({sourceVersion:2,expectedRevision:a.record.revision}),true);
 assert.equal(rows.size,2);assert.notEqual(b.record.revision,a.record.revision);
});
test('raw metadata is projected away, disallowed internal content rejected, and failed readback preserves prior',()=>{
 const {api,d,rows,ptr}=fixture();
 assert.throws(()=>api.publish(input({catalog:{...catalog,cards:[{...catalog.cards[0],lines:['機密內部 KPI']}]}}),true),/MARKETING_INPUT_INVALID/);
 const a=api.publish(input({catalog:{...catalog,rawSlides:'not-allowed'}}),true);
 assert.equal(Object.hasOwn(a.record.catalog,'rawSlides'),false);
 const old=ptr.get(catalog.month),original=d.read;
 d.read=k=>{const row=original(k);if(k!==old)row.sourceVersion=999;return row;};
 assert.throws(()=>api.publish(input({sourceVersion:2,expectedRevision:a.record.revision}),true),/MARKETING_READBACK_FAILED/);assert.equal(ptr.get(catalog.month),old);
});
test('lease is enforced before pointer switch',()=>{
 const {api,d,ptr}=fixture();d.assertLease=()=>{throw Error('B_SESSION_DENIED');};assert.throws(()=>api.publish(input(),true),/B_SESSION_DENIED/);assert.equal(ptr.size,0);
});
test('all marketing routes remain inside verified employee B session gate',()=>{
 const code=fs.readFileSync(require.resolve('../gas/Code.gs'),'utf8'),client=fs.readFileSync(require.resolve('../GasBClient.js'),'utf8');
 assert.match(code,/employee_marketing_read:\['action','deviceId','token','month'\]/);
 assert.match(code,/privateDashboardIsTrustedEmployee\(s.employee\)&&user.role==='督導'/);
 assert.match(code,/p.action==='employee_marketing_publish'&&!supervisor\)throw Error\('B_AUTH_DENIED'\)/);
 assert.match(client,/marketingCatalogRead:month=>protectedPost\('employee_marketing_read'/);
 assert.match(client,/marketingCatalogPublish:.*protectedPost\('employee_marketing_publish'/);
});

test('cloud transport refuses missing session, validates read month, and independently reads back after publish',async()=>{
 const code=fs.readFileSync(require.resolve('../marketing-cloud-store.js'),'utf8');
 let lease=false,readCount=0,published=false,expiry=Date.now()+60000;
 const rev='a'.repeat(64),record={schema:'marketing-shared/v1',catalog,revision:rev,sourceDate:'2026-12-29',sourceVersion:1,publishedAt:'2026-12-30T05:00:00Z'};
 const result=m=>({status:'ok',schema:'marketing-shared-read/v1',month:m,published,canPublish:true,record:published?record:null});
 const fake={MarketingPublic:P,localStorage:{getItem:k=>k==='north12b_private_dashboard_device_id'?'synthetic-device':null},sessionStorage:{},createDashboardBClient:()=>({restore:()=>lease?{expiresAt:expiry}:null,marketingCatalogRead:async m=>{readCount++;return result(m);},marketingCatalogPublish:async p=>{published=true;return result(p.month);}}),dispatchEvent(){},addEventListener(){},Event:function(){},setTimeout:()=>0,clearTimeout(){}};
 fake.window=fake;vm.createContext(fake);vm.runInContext(code,fake);
 const C=fake.MarketingCloudStore;
 assert.equal(await C.refresh(catalog.month),null);assert.equal(readCount,0);assert.equal(C.status(catalog.month),'login');
 lease=true;assert.equal((await C.refresh(catalog.month,true)).canPublish,true);assert.equal(readCount,1);
 const response=await C.publish(catalog,'2026-12-29',1,'');assert.equal(response.revision,rev);assert.equal(readCount,2);
 assert.deepEqual(clone(C.get(catalog.month).record.catalog),catalog);
 lease=false;await C.refresh(catalog.month,true);assert.equal(C.get(catalog.month),null);
});
