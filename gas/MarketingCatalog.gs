// Reviewed marketing catalogs: isolated private storage, append-only versions, employee B auth.
// No raw PPTX or customer/employee information may be uploaded to this module.
var North12BMarketingCatalog_=(function(){
 'use strict';
 const SCHEMA='marketing-reviewed/v1';
 const TYPES={purchase:1,tradein:1,loyalty:1,return:1,newfriend:1,upgrade:1,upgrade4:1,tst:1};
 const SECTIONS={mobile:1,broadband:1,insurance:1,tradein:1};
 const int=(x,lo=0,hi=1000000)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
 const iso=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 function str(s,max=500){if(typeof s!=='string'||s.length>max||!s.trim())throw Error('MARKETING_INPUT_INVALID');return s.trim();}
 function nums(a){if(!Array.isArray(a)||a.length>20||a.some(x=>!int(x,1,100000)))throw Error('MARKETING_INPUT_INVALID');return [...new Set(a)];}
 function validate(raw){
 if(!raw||raw.schema!==SCHEMA||!/^20\d\d-(0[1-9]|1[0-2])$/.test(raw.month)||!iso(raw.start)||!iso(raw.end)||raw.start>raw.end||raw.start.slice(0,7)!==raw.month||raw.end.slice(0,7)!==raw.month)throw Error('缺少有效月份與起訖日期');
 if(!Array.isArray(raw.offers)||raw.offers.length>500||!Array.isArray(raw.cards)||raw.cards.length>300||(!raw.offers.length&&!raw.cards.length))throw Error('沒有可更新的已核對資料');
 const ids=new Set();const id=x=>{let s=str(x,80);if(ids.has(s))throw Error('項目重複');ids.add(s);return s;};
 const offers=raw.offers.map(r=>{
  if(!Object.prototype.hasOwnProperty.call(TYPES,r.type)||!int(r.amount,1)||!iso(r.start)||!iso(r.end)||r.start>r.end||!int(r.min,0,100000)||!int(r.max,r.min,100000)||r.ram!==null&&!int(r.ram,1,128)||r.capacity!==null&&!int(r.capacity,1,8192)||!['5g','cbg','any'].includes(r.plan)||!['','three','trade-loyalty','trade-upgrade','home'].includes(r.combo||'')||r.cap!==null&&!int(r.cap,0))throw Error('優惠試算條件不完整');
  if(r.type==='purchase'&&r.plan!=='5g')throw Error('已含購機優惠僅限5G');
  return {id:id(r.id),type:r.type,model:str(r.model,120),brand:r.brand?str(r.brand,80):'',ram:r.ram,capacity:r.capacity,amount:r.amount,start:r.start,end:r.end,min:r.min,max:r.max,rents:nums(r.rents),terms:nums(r.terms),plan:r.plan,exclude1399_48:r.exclude1399_48===true,condition:str(r.condition,380),combo:r.combo||'',cap:r.cap};
 });
 const cards=raw.cards.map(c=>{if(!Object.prototype.hasOwnProperty.call(SECTIONS,c.section)||!Array.isArray(c.lines)||!c.lines.length||c.lines.length>15)throw Error('專案內容不完整');return {id:id(c.id),section:c.section,title:str(c.title,160),headline:str(c.headline,140),lines:c.lines.map(x=>str(x,350))};});
 return {schema:SCHEMA,month:raw.month,start:raw.start,end:raw.end,offers,cards};
}

 const month=s=>typeof s==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(s);
 const rev=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
 const FORBIDDEN=/(?:\bKPI\b|專案屬性|拉選|機密|待核對|待確認|內部|業績|獎金|員編|09\d{8})/i;
 function reviewed(raw){
   const value=validate(raw);
   for(const row of value.offers)if(FORBIDDEN.test([row.model,row.condition].join(' ')))throw Error('MARKETING_INPUT_INVALID');
   for(const row of value.cards)if(FORBIDDEN.test([row.title,row.headline,...row.lines].join(' ')))throw Error('MARKETING_INPUT_INVALID');
   return value;
 }
 function adapter(d){
   if(!d||typeof d.pointer!=='function'||typeof d.read!=='function'||typeof d.write!=='function'||typeof d.setPointer!=='function'||typeof d.digest!=='function')throw Error('MARKETING_STORAGE_UNAVAILABLE');
   function load(m){
     if(!month(m))throw Error('MARKETING_INPUT_INVALID');
     const ptr=d.pointer(m);if(!ptr)return null;
     const row=d.read(ptr);
     if(!row||row.schema!=='marketing-shared/v1'||!rev(row.revision)||row.catalog?.month!==m||!iso(row.sourceDate)||!Number.isSafeInteger(row.sourceVersion)||row.sourceVersion<1||typeof row.publishedAt!=='string')throw Error('MARKETING_DATA_INVALID');
     const catalog=reviewed(row.catalog);
     const expected=d.digest(JSON.stringify([catalog,row.sourceDate,row.sourceVersion]));
     if(expected!==row.revision)throw Error('MARKETING_DATA_INVALID');
     return {schema:row.schema,catalog,revision:row.revision,sourceDate:row.sourceDate,sourceVersion:row.sourceVersion,publishedAt:row.publishedAt};
   }
   function read(m,canPublish){
     const row=load(m);
     return {status:'ok',schema:'marketing-shared-read/v1',month:m,published:!!row,canPublish:canPublish===true,record:row};
   }
   function publish(input,canPublish){
     if(canPublish!==true)throw Error('B_AUTH_DENIED');
     if(input.confirmPublish!==true||!month(input.month)||!iso(input.sourceDate)||!Number.isSafeInteger(input.sourceVersion)||input.sourceVersion<1||input.sourceVersion>100000||!(input.expectedRevision===''||rev(input.expectedRevision)))throw Error('MARKETING_INPUT_INVALID');
     const catalog=reviewed(input.catalog);
     if(catalog.month!==input.month)throw Error('MARKETING_INPUT_INVALID');
     const prior=load(input.month),revision=d.digest(JSON.stringify([catalog,input.sourceDate,input.sourceVersion]));
     if(prior&&prior.revision===revision)return read(input.month,true);
     if((prior?.revision||'')!==input.expectedRevision)throw Error('MARKETING_VERSION_CONFLICT');
     if(prior&&(input.sourceDate<prior.sourceDate||input.sourceDate===prior.sourceDate&&input.sourceVersion<=prior.sourceVersion))throw Error('MARKETING_VERSION_CONFLICT');
     const row={schema:'marketing-shared/v1',catalog,revision,sourceDate:input.sourceDate,sourceVersion:input.sourceVersion,publishedAt:d.now()};
     const previousPointer=d.pointer(input.month);
     const key=d.write(input.month,row);
     const checked=d.read(key);
     if(JSON.stringify(checked)!==JSON.stringify(row))throw Error('MARKETING_READBACK_FAILED');
     if(typeof d.assertLease==='function')d.assertLease();
     try{
       d.setPointer(input.month,key);
       const result=read(input.month,true);
       if(result.record?.revision!==revision)throw Error('MARKETING_READBACK_FAILED');
       return result;
     }catch(error){
       if(d.pointer(input.month)===key)d.setPointer(input.month,previousPointer||null);
       throw error;
     }
   }
   return Object.freeze({read,publish});
 }
 return Object.freeze({adapter,reviewed});
})();
function marketingCatalogAdapter_(assertLease){
 const props=privateDashboardProperties(),folderId=String(props.getProperty('MARKETING_PRIVATE_FOLDER_ID')||'');
 if(!folderId)throw Error('MARKETING_STORAGE_UNAVAILABLE');
 const folder=DriveApp.getFolderById(folderId);
 if(folder.getName()!=='北一二B行銷專區（私有）'||folder.getSharingAccess()!==DriveApp.Access.PRIVATE||folder.getSharingPermission()!==DriveApp.Permission.NONE)throw Error('MARKETING_STORAGE_UNAVAILABLE');
 const prefix='MARKETING_REVIEWED_ACTIVE_V1_';
 function read(fileId){
   const file=DriveApp.getFileById(fileId),parents=file.getParents();
   let match=false;
   while(parents.hasNext())if(parents.next().getId()===folderId)match=true;
   if(!match||file.getSharingAccess()!==DriveApp.Access.PRIVATE||file.getSharingPermission()!==DriveApp.Permission.NONE)throw Error('MARKETING_STORAGE_UNAVAILABLE');
   const s=file.getBlob().getDataAsString('UTF-8');
   if(s.length>2000000)throw Error('MARKETING_INPUT_INVALID');
   return JSON.parse(s);
 }
 return North12BMarketingCatalog_.adapter({
   pointer:m=>props.getProperty(prefix+m),
   read,
   write:(m,row)=>folder.createFile('marketing-'+m+'-'+row.revision.slice(0,16)+'-'+Utilities.getUuid()+'.json',JSON.stringify(row),MimeType.PLAIN_TEXT).getId(),
   setPointer:(m,id)=>{if(id)props.setProperty(prefix+m,id);else props.deleteProperty(prefix+m);if((props.getProperty(prefix+m)||null)!==(id||null))throw Error('MARKETING_READBACK_FAILED');},
   assertLease,
   digest:s=>privateDashboardGasAuthDigest_(s),
   now:()=>new Date().toISOString()
 });
}
// Called only in the existing B session operation, while the roster transaction is locked.
function marketingCatalogOperation_(p,supervisor,assertLease){
 const api=marketingCatalogAdapter_(assertLease);
 if(p.action==='employee_marketing_read')return api.read(p.month,supervisor);
 if(p.action!=='employee_marketing_publish'||supervisor!==true)throw Error('B_AUTH_DENIED');
 if(typeof p.catalogJson!=='string'||p.catalogJson.length>1900000)throw Error('MARKETING_INPUT_INVALID');
 return api.publish({month:p.month,catalog:privateDashboardGasAuthParse_(p.catalogJson),sourceDate:p.sourceDate,sourceVersion:p.sourceVersion,expectedRevision:p.expectedRevision,confirmPublish:p.confirmPublish},true);
}
