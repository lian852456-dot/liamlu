/* Reviewed customer-facing data only; no slide text, source images or confidential file metadata. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MarketingPublic=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const KEY='north12b.marketing.reviewed.v1', SCHEMA='marketing-reviewed/v1';
const TYPES={purchase:'已含5G購機優惠',tradein:'舊換新加碼',loyalty:'老客戶續約',return:'回娘家',newfriend:'新朋友',upgrade:'升轉',upgrade4:'4G升5G',tst:'指定續約優惠'};
const SECTIONS={mobile:'門號／影音多',broadband:'好速／寬頻',insurance:'新復原者優惠',tradein:'舊換新'};
const int=(x,lo=0,hi=1000000)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
const iso=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function str(s,max=500){if(typeof s!=='string'||s.length>max||!s.trim())throw Error('欄位缺漏或過長');return s.trim();}
function nums(a){if(!Array.isArray(a)||a.length>20||a.some(x=>!int(x,1,100000)))throw Error('資費／約期格式不正確');return [...new Set(a)];}
function spec(s){s=String(s||'').normalize('NFKC');const pair=s.match(/(?:\(|_|\s)(\d{1,2})\s*G?B?\s*\/\s*(\d{2,4})\s*G?B?\)?/i);return {model:s.replace(/(?:\(|_|\s)\d{1,2}\s*G?B?\s*\/\s*\d{2,4}\s*G?B?\)?/i,'').replace(/\(含小升大\)|\(電信獨家\)|電信獨家/g,'').trim(),ram:pair?Number(pair[1]):null,capacity:pair?Number(pair[2]):null};}
function brand(s){s=String(s||'').toLowerCase();for(const [re,key] of [[/samsung|galaxy|三星/,'samsung'],[/google|pixel/,'google'],[/oppo|reno|find/,'oppo'],[/vivo/,'vivo'],[/sony|xperia/,'sony'],[/motorola|moto|razr|edge/,'motorola'],[/xiaomi|小米|紅米|redmi/,'xiaomi'],[/apple|iphone|macbook|mac mini/,'apple'],[/sharp|aquos/,'sharp'],[/lenovo|legion/,'lenovo']])if(re.test(s))return key;return ''; }
function canonical(s){const key=spec(s).model.toLowerCase().replace(/^(?:samsung\s*|google\s*|oppo\s*|vivo\s*|sony\s*|motorola\s*|moto\s*|小米\s*|xiaomi\s*|紅米\s*|sharp\s*)/i,'').replace(/^galaxy\s*/i,'').replace(/[^\p{L}\p{N}+]/gu,'');
 // Only the verified Galaxy A57 catalogue suffix is an alias. Keep other model codes distinct.
 return /^a57a576be(?:5g)?$/.test(key)?'a57':key;
}
function size(s){const m=String(s??'').match(/(\d+(?:\.\d+)?)\s*(TB|T|GB|G)?/i);return m?Number(m[1])*(/^T/i.test(m[2]||'')?1024:1):null;}
function validate(raw){
 if(!raw||raw.schema!==SCHEMA||!/^20\d\d-(0[1-9]|1[0-2])$/.test(raw.month)||!iso(raw.start)||!iso(raw.end)||raw.start>raw.end||raw.start.slice(0,7)!==raw.month||raw.end.slice(0,7)!==raw.month)throw Error('缺少有效月份與起訖日期');
 if(!Array.isArray(raw.offers)||raw.offers.length>500||!Array.isArray(raw.cards)||raw.cards.length>300||(!raw.offers.length&&!raw.cards.length))throw Error('沒有可更新的已核對資料');
 const ids=new Set();const id=x=>{let s=str(x,80);if(ids.has(s))throw Error('項目重複');ids.add(s);return s;};
 const offers=raw.offers.map(r=>{
  if(!Object.hasOwn(TYPES,r.type)||!int(r.amount,1)||!iso(r.start)||!iso(r.end)||r.start>r.end||!int(r.min,0,100000)||!int(r.max,r.min,100000)||r.ram!==null&&!int(r.ram,1,128)||r.capacity!==null&&!int(r.capacity,1,8192)||!['5g','cbg','any'].includes(r.plan)||!['','three','trade-loyalty','trade-upgrade','home'].includes(r.combo||'')||r.cap!==null&&!int(r.cap,0))throw Error('優惠試算條件不完整');
  if(r.type==='purchase'&&r.plan!=='5g')throw Error('已含購機優惠僅限5G');
  return {id:id(r.id),type:r.type,model:str(r.model,120),brand:r.brand?str(r.brand,80):'',ram:r.ram,capacity:r.capacity,amount:r.amount,start:r.start,end:r.end,min:r.min,max:r.max,rents:nums(r.rents),terms:nums(r.terms),plan:r.plan,exclude1399_48:r.exclude1399_48===true,condition:str(r.condition,380),combo:r.combo||'',cap:r.cap};
 });
 const cards=raw.cards.map(c=>{if(!Object.hasOwn(SECTIONS,c.section)||!Array.isArray(c.lines)||!c.lines.length||c.lines.length>15)throw Error('專案內容不完整');return {id:id(c.id),section:c.section,title:str(c.title,160),headline:str(c.headline,140),lines:c.lines.map(x=>str(x,350))};});
 return {schema:SCHEMA,month:raw.month,start:raw.start,end:raw.end,offers,cards};
}
function active(c,d=today()){return c&&c.start<=d&&d<=c.end;}
function readAll(storage){try{const raw=JSON.parse(storage.getItem(KEY)||'[]');return Array.isArray(raw)?raw.map(validate):[];}catch{return [];}}
function store(storage,c){const v=validate(c),all=readAll(storage).filter(x=>x.month!==v.month);all.push(v);all.sort((a,b)=>b.month.localeCompare(a.month));storage.setItem(KEY,JSON.stringify(all.slice(0,12)));return v;}
function current(storage,d=today()){return readAll(storage).find(c=>active(c,d))||null;}
// An XH retail price column does not prove CBG eligibility. It is only a
// candidate for a conditional quote, subject to staff confirmation.
function cbgMode(q){
 const plan=String(q.plan||'').normalize('NFKC');
 if(q.enterprise||/企客|企業|自由選|精選\s*T/i.test(plan))return '';
 if(/CBG/i.test(plan))return 'explicit';
 const project=String(q.project||'').normalize('NFKC').replace(/\s/g,'');
 const raw=String(q.raw||'').normalize('NFKC').replace(/\s/g,'');
 const m=raw.match(/^5G_XH\((\d+)\)-新申裝\/續約\/(\d+)H(?:_(?:VIP(?:加碼版)?|加碼版))?$/i);
 return project==='5G-新申裝/續約'&&m&&Number(m[1])===Number(q.term)&&Number(m[2])===Number(q.rent)?'conditional':'';
}
function matches(r,q,date){
 if(r.start>date||r.end<date)return false;const rb=brand(r.brand)||brand(r.model),qb=brand(q.brand)||brand(q.model);if(rb&&qb!==rb)return false;const rm=canonical(r.model),qm=canonical(q.model);if(rm!==qm&&rm+'5g'!==qm)return false;
 const a=spec(q.model);if(r.ram!==null&&r.ram!==(size(q.ram)||a.ram))return false;if(r.capacity!==null&&r.capacity!==(size(q.capacity)||a.capacity))return false;
 const rent=Number(q.rent),term=Number(q.term),plan=String(q.plan||'').normalize('NFKC');
 if(!int(rent,1,100000)||!int(term,1,120)||rent<r.min||rent>r.max||(r.rents.length&&!r.rents.includes(rent))||(r.terms.length&&!r.terms.includes(term))||r.exclude1399_48&&rent===1399&&term===48)return false;
 if(q.enterprise||/企客|企業|自由選|精選\s*T/i.test(plan))return false;
 if(r.plan==='cbg'&&!cbgMode(q))return false;
 if(r.plan==='5g'&&!/5\s*G|CBG/i.test(plan))return false;
 return true;
}
// Supervisor confirmed this exact 12/31-published price snapshot is the
// January 2027 official price table. Leave the original source date intact.
function priceMonth(snapshot){
 if(snapshot?.source_version_date==='2026-12-31'&&snapshot.snapshot_hash==='b919ea3e27f1e59fd49c1ed77536110e'&&snapshot.source_file_sha256==='a6e0647a2ec2cb19e97169cccf090579af23cae06f27f214ab1e402e06fe49d7')return '2027-01';
 return String(snapshot?.source_version_date||'').slice(0,7);
}
function eligible(c,q,d=today()){if(!active(c,d)||!q.versionDate||q.versionDate.slice(0,7)!==c.month)return [];return c.offers.filter(r=>matches(r,q,d));}
function compatible(rows){if(rows.length<2)return true;if(new Set(rows.map(r=>r.type)).size!==rows.length)return false;
 const types=rows.map(r=>r.type),groups=rows.map(r=>r.combo);
 if(groups.every(x=>x==='three'))return types.filter(x=>['return','newfriend','tst'].includes(x)).length<=1&&types.filter(x=>['upgrade','upgrade4'].includes(x)).length<=1&&types.every(x=>['tradein','return','newfriend','upgrade','upgrade4','tst'].includes(x));
 if(groups.includes('trade-loyalty')&&types.length===2&&types.includes('tradein')&&types.includes('loyalty'))return true;
 if(groups.includes('trade-upgrade')&&types.length===2&&types.includes('tradein')&&types.includes('upgrade'))return true;
 if(groups.includes('home')&&types.every(x=>['tradein','loyalty','return'].includes(x)))return types.includes('return');
 return false;
}
function quote(c,q,ids,confirmed,d=today()){
 if(!confirmed||!int(q.price,0))throw Error('請確認申辦資格及原價格未含額外優惠');
 const avail=eligible(c,q,d),selected=ids.map(id=>avail.find(x=>x.id===id));
 if(!selected.length||selected.some(x=>!x||x.type==='purchase')||new Set(ids).size!==ids.length)throw Error('所選優惠不可額外扣減');
 if(!compatible(selected))throw Error('這些優惠不可併用，或原表未確認併用');
 const sum=selected.reduce((n,r)=>n+r.amount,0),caps=selected.filter(r=>r.cap!==null).map(r=>r.cap),discount=selected.length>1&&caps.length?Math.min(sum,...caps):sum;
 if(discount>q.price)throw Error('折價超過原價格，請核對正式報價');
 return {base:q.price,discount,after:q.price-discount,capped:discount<sum};
}
return {KEY,SCHEMA,brand,TYPES,SECTIONS,spec,canonical,size,today,validate,active,readAll,store,current,matches,cbgMode,priceMonth,eligible,compatible,quote};
});
