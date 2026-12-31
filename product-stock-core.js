(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./phone-stock-core.js'):root.PhoneStockCore);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ProductStockCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Base){
'use strict';
const stores=Base.STORE_NAMES;
const text=v=>String(v??'').normalize('NFKC').trim();
const norm=v=>text(v).replace(/[\s_／/()（）:：-]/g,'').toUpperCase();
const qty=v=>{
  if(v===null||v===undefined||text(v)==='')return null;
  const s=text(v).replace(/,/g,'');return /^-?\d+(?:\.0+)?$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;
};
const date=v=>Base.normalizeDate(v);
const add=Base.addDays;
const aliases={
  store:['SIM_Bc_Nm','店點名稱','門市名稱','營業點名稱','營業據點','據點名稱','店點','門市','營業點'],
  model:['料號名稱','品名','商品名稱','商品型號','手機型號','產品名稱','機型','型號','商品'],
  sale:['銷售數','銷售量','銷售台數','銷量','成交台數','實銷','申裝數','數量','銷貨數量','筆數'],
  stock:['庫存合計','庫存數','庫存','庫存台數','總庫存','現有庫存','可售庫存','可用庫存','盤點數','數量','台數'],
  saleDate:['統計日期','銷貨日期','銷售日期','交易日期','成交日期','申裝日期','日期','銷售日'],
  stockDate:['庫存日期','盤點日期','資料日期','日期','盤點日'],
  onHand:['現貨','現貨庫存','現貨數','實體庫存','可售現貨','現貨台數'],
  transit:['在途','在途庫存','在途數','在途台數'],
  reserved:['保留','保留庫存','保留數','保留台數'],
  channel:['資料來源註記','銷售類型','銷售管道','交易類型','申裝類型','業務類型','業務別','交易別','業務類別','AQ/RT/POS','通路類別'],
  warehouse:['倉別','庫別'],warehouseQuantity:['數量','庫存數量'],region:['業務分區','區域名稱'],itemCode:['料號','商品料號'],
  status:['申裝狀態','交易狀態','NP狀態','狀態'],
  capacity:['容量','儲存容量','ROM'],color:['顏色','色系','色彩'],brand:['品牌','廠牌']
};
function index(headers,key){const normalized=headers.map(norm);for(const alias of aliases[key]){const i=normalized.indexOf(norm(alias));if(i>=0)return i;}return -1;}
function plain(v){return text(v).replace(/\s+/g,' ').slice(0,150);}
function sku(model,capacity,color,brand){
  const raw=plain(model);let clean=raw.replace(/^APPLE\s*/i,'').trim();
  // 僅識別可辨認的 Apple 裝置，此階段排除配件及非 Apple 手機，不推測品牌。
  if(/保護殼|保貼|包膜|保險|轉接器|充電器|充電線|配件|支架|鏡頭貼|適用|for\s+iphone|SwitchEasy|手機殼|case\b/i.test(clean))return null;
  let m=clean.match(/^iPhone\s*(\d+\s*(?:Pro\s*Max|Pro|Plus|Mini|e)?|Duo|Air|SE(?:\s*\d+)?)(?=\s*(?:[_\-(]|\d+\s*(?:G|TB)|$))/i);
  if(!m)return null;
  const family='iPhone '+m[1].trim().replace(/\s+/g,' ').replace(/pro\s*max/i,'Pro Max').replace(/\bpro\b/i,'Pro').replace(/\bduo\b/i,'Duo').replace(/\bair\b/i,'Air').replace(/\bplus\b/i,'Plus').replace(/\bmini\b/i,'Mini');
  const remaining=clean.slice(m[0].length);
  const capMatch=text(capacity).match(/^(\d+)\s*(GB?|TB)$/i)||remaining.match(/(?:^|[^\d])(\d+)\s*(GB?|TB)(?=[^\w]|$)/i);
  const cap=capMatch?capMatch[1]+(capMatch[2].toUpperCase()==='TB'?'TB':'G'):'未提供';
  const c=plain(color)||((remaining.match(/\(([^)]+)\)/g)||[]).map(s=>s.slice(1,-1)).find(s=>!/^(?:5G|4G|\d+\s*(?:GB?|TB))$/i.test(s))||'');
  // 不把不明顏色合併成具名規格；來源未列時獨立顯示。
  return {brand:'Apple',family,capacity:cap,color:c||'未提供',raw};
}
const keyFor=s=>s?JSON.stringify([s.brand,s.family,s.capacity,s.color,...(s.capacity==='未提供'||s.color==='未提供'?[norm(s.raw)]:[])]):'';
function channel(value,status){
  const v=norm(value),s=norm(status);
  if(v.includes('NP')||/移入|攜碼/.test(text(value))){
    const combined=text(value)+' '+text(status);
    return /已申請|已完成|已生效|成功|核准/.test(combined)&&!/未|取消|待|申請中|備用/.test(combined)?'AQ':'待確認NP';
  }
  if(/NP/.test(v)&&/申請中|備用|待|未/.test(text(value)+' '+text(status)))return '待確認NP';
  if(v==='AQ'||/新申裝|新辦|新租/.test(text(value)))return 'AQ';
  if(v==='RT'||/續約/.test(text(value)))return 'RT';
  if(v==='POS'||/單機|現銷|零售/.test(text(value)))return 'POS';
  return '未分渠道';
}
function identify(matrix,type,asOf){
  let best;
  for(let n=0;n<Math.min(matrix.length,60);n++){
    const h=matrix[n]||[]; const map=Object.fromEntries(Object.keys(aliases).map(k=>[k,index(h,k)]));
    const wide=type==='sales'&&map.saleDate<0?h.map((v,i)=>({i,date:Base.dateFromHeader(v,asOf)})).filter(x=>x.date):[];
    const usable=map.store>=0&&map.model>=0&&(type==='sales'?((map.sale>=0&&map.saleDate>=0)||wide.length):(map.stock>=0||['onHand','transit','reserved'].every(k=>map[k]>=0)));
    if(!usable)continue;
    const score=100+(type==='sales'?wide.length:0)+Object.values(map).filter(v=>v>=0).length-n/100;
    if(!best||score>best.score)best={n,map,wide,score};
  }
  return best;
}
function parse(matrix,type,asOf){
  const d=identify(matrix,type,asOf);
  // 沿用既有 SAR26 表頭位移契約；不能將未能辨識的類型推作 AQ／RT。
  const legacy=type==='sales'?Base.detectHeader(matrix,'sales',asOf):null;
  if(legacy?.map?.dataMap){
    const normal=parseMatrixLegacy(matrix,asOf);
    if(normal.rows.length)return normal;
  }
  if(!d)return {rows:[],errors:['找不到可驗證表頭，需要店點、機型、日期與數量；庫存可用總數或完整現貨／在途／保留。'],warnings:[]};
  const result=[],issues=[];let unknown=0,other=0,bad=0;
  const warehouseReport=type==='stock'&&d.map.warehouse>=0&&d.map.warehouseQuantity>=0&&norm(matrix[d.n][d.map.stock])==='庫存合計';
  const officialSales=type==='sales'&&norm(matrix[d.n][d.map.store])==='SIMBCNM'&&norm(matrix[d.n][d.map.sale])==='筆數';
  let footerTotal=null,reportTotal=0,footerSeen=false;
  const warehouseKeys=new Set();
  const missingOfficialCodes=new Set();
  const push=(store,sd,payload,sp)=>{result.push({store,date:sd,product:sp,key:keyFor(sp),...payload});if(!sp)other++;};
  for(let i=d.n+1;i<matrix.length;i++){
    const row=matrix[i]||[],get=k=>d.map[k]>=0?row[d.map[k]]:undefined;
    const store=Base.canonicalStore(get('store')),raw=plain(get('model'));
    const region=text(get('region'));
    if(warehouseReport&&!store&&row.some(v=>/^合計[:：]?$/.test(text(v)))){
      if(footerSeen){bad++;continue;}footerSeen=true;footerTotal=qty(get('stock'));if(footerTotal===null)bad++;continue;
    }
    if(warehouseReport&&raw){const q=qty(get('warehouseQuantity'));if(q!==null)reportTotal+=q;}
    if(!store||(region&&norm(region)!=='北一二B')){if(raw)unknown++;continue;}
    // 公司的全機款報表會附列無商品名的好速或附掛營收；只保留店日覆蓋，不計入手機銷量。
    if(!raw){
      if(officialSales&&/^(好速案銷售數|配件及其他營收)$/.test(text(get('channel')))){
        const sd=date(get('saleDate')),q=qty(get('sale'));
        if(!sd||q===null){bad++;continue;}push(store,sd,{quantity:q,channel:'未分渠道'},null);continue;
      }
      if(officialSales||warehouseReport)bad++;
      continue;
    }
    // INVRC101 的顏色欄是商用色系，品名的括號色名才與銷售明細一致。
    const fromName=warehouseReport?sku(raw,get('capacity'),'',get('brand')):null;
    const sp=fromName&&fromName.color!=='未提供'?fromName:sku(raw,get('capacity'),get('color'),get('brand'));
    if(type==='sales'){
      const ch=channel(get('channel'),get('status'));
      const cells=d.wide.length?d.wide.map(x=>[x.date,qty(row[x.i])]):[[date(get('saleDate')),qty(get('sale'))]];
      for(const [sd,q] of cells){if(!sd||q===null){bad++;continue;}push(store,sd,{quantity:q,channel:ch},sp);}
    }else{
      const sd=d.map.stockDate<0?date(asOf):date(get('stockDate'));
      if(warehouseReport){
        const category=norm(get('warehouse')),q=qty(get('warehouseQuantity')),total=qty(get('stock'));
        const wh={'新品倉':'onHand','現貨倉':'onHand','在途倉':'transit','保留倉':'reserved'}[category];
        // 分倉明細各列的庫存合計須等於本列數量；不能把重覆商品總庫存加總。
        if(!sd||q===null||q<0||total!==q||!wh){bad++;continue;}
        const code=text(get('itemCode')).replace(/^="([^"]+)"$/,'$1');
        if(!code&&sp)missingOfficialCodes.add(store+'|'+sd);
        const lineKey=code?JSON.stringify([store,sd,code,category]):null;
        if(lineKey&&warehouseKeys.has(lineKey)){bad++;continue;}if(lineKey)warehouseKeys.add(lineKey);
        const parts={onHand:0,transit:0,reserved:0};parts[wh]=q;
        push(store,sd,{quantity:q,...parts},sp);continue;
      }
      const onHand=qty(get('onHand')),transit=qty(get('transit')),reserved=qty(get('reserved')),parts=[onHand,transit,reserved];
      const explicit=qty(get('stock')),complete=parts.every(v=>v!==null);
      const total=explicit!==null?explicit:complete?parts.reduce((a,b)=>a+b,0):null;
      if(!sd||total===null||total<0||parts.some(v=>v!==null&&v<0)||(complete&&explicit!==null&&parts.reduce((a,b)=>a+b,0)!==explicit)){bad++;continue;}
      push(store,sd,{quantity:total,onHand,transit,reserved},sp);
    }
  }
  if(warehouseReport){
    if(footerSeen&&footerTotal!==null&&reportTotal!==footerTotal){bad++;issues.push('庫存明細數量合計與原報表末列合計不符，須查核。');}
    if(missingOfficialCodes.size){bad+=missingOfficialCodes.size;issues.push('分倉明細缺料號，無法完整驗證重複列。');}
    issues.push('已辨識 INVRC 分倉格式：新品倉／在途倉／保留倉按明細數量加總，顏色以品名為準。');
  }
  if(officialSales)issues.push('已辨識全機款銷售明細：統計日期與筆數（含退貨負數），資料來源註記對應 AQ／RT／POS／NP；未列店日不補零。');
  if(unknown)issues.push('略過 '+unknown+' 列非北一二B店點（未納入區資料）。');
  if(other)issues.push(other+' 列未識別為 Apple iPhone，不列入商品金額或銷量；僅用於已核對報表覆蓋檢查。');
  if(bad)issues.push(bad+' 列數量、日期或總數不一致，已排除；此來源不可確認為完整。');
  if(!result.length)return {rows:[],errors:['未找到有效的九店資料列。'],warnings:issues,invalid:bad};
  const declaredDate=type==='stock'&&d.map.stockDate<0;
  if(declaredDate)issues.push('原檔無庫存日期；採手動指定庫存日期 '+asOf+'。');
  return {rows:result,errors:[],warnings:issues,invalid:bad,dateDeclared:declaredDate};
}
function parseMatrixLegacy(matrix,asOf){
  const p=Base.parseMatrix(matrix,'sales',asOf);
  const rows=p.rows.filter(r=>stores.includes(r.store)&&date(r.date)===r.date&&qty(r.quantity)!==null).map(r=>{const product=sku(r.model);return {store:r.store,date:r.date,quantity:r.quantity,product,key:keyFor(product),channel:'未分渠道'};});
  // 舊格式警告不能被人工核對自動清除，避免把無法辨識的列當作零。
  const invalid=p.rows.length-rows.length+(p.warnings.some(w=>/無法辨識|銷售日期/.test(w))?1:0);
  return {rows,errors:p.errors,warnings:[...p.warnings,'使用既有 SAR26 明細相容器；此格式未提供可靠渠道時標記為未分渠道。'],invalid};
}
function chooseSheet(sheets,type,asOf){
  let best=null;
  for(const sheet of sheets){const parsed=parse(sheet.rows,type,asOf);if(parsed.errors.length)continue;
    const score=parsed.rows.length;if(!best||score>best.score)best={name:sheet.name,parsed,score};}
  return best;
}
function dayRange(start,end){if(!start||!end||start>end||!date(start)||!date(end))return [];const out=[];for(let d=start;d<=end&&out.length<367;d=add(d,1))out.push(d);return out;}
const rate=(sales,stock)=>sales===null||stock===null||sales<0||stock<0||sales+stock<=0?null:sales/(sales+stock);
function buckets(versions,type){
  const map=new Map();
  for(const v of versions.filter(v=>v.type===type&&v.active!==false)){
    const grouped=new Map();
    for(const r of v.rows){const k=r.store+'|'+r.date;if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(r);}
    for(const [k,rows] of grouped)map.set(k,{rows,complete:v.complete===true&&!v.invalid,version:v.id});
  }return map;
}
function datesFor(versions,type){return [...new Set(versions.filter(v=>v.type===type&&v.active!==false).flatMap(v=>v.rows.map(r=>r.date)))].sort();}
function stockDate(dates,end,selected,basis){if(basis==='same')return dates.includes(end)?end:'';if(basis==='fixed')return dates.includes(selected)?selected:'';return dates.includes(end)?end:dates.includes(selected)?selected:'';}
function catalog(versions){const m=new Map();for(const v of versions.filter(v=>v.active!==false))for(const r of v.rows)if(r.product)m.set(r.key,r.product);return [...m].map(([key,p])=>({key,...p})).sort((a,b)=>a.family.localeCompare(b.family,'en',{numeric:true})||a.capacity.localeCompare(b.capacity,'en',{numeric:true})||a.color.localeCompare(b.color,'zh-Hant'));}
const matches=(p,filter)=>!!p&&(!filter.family||p.family===filter.family)&&(!filter.capacity||p.capacity===filter.capacity)&&(!filter.color||p.color===filter.color)&&(!filter.key||keyFor(p)===filter.key);
function summarize(versions,opts){
  const days=dayRange(opts.start,opts.end), salesMap=buckets(versions,'sales'), stockMap=buckets(versions,'stock');
  const sd=stockDate(datesFor(versions,'stock'),opts.end,opts.stockDate,opts.basis||'prefer');
  const filter=opts.filter||{};
  const rows=(opts.stores||stores).map(store=>{
    let sales=0,knownSales=0,unclassified=false,stock=null,components={onHand:null,transit:null,reserved:null},n=0;
    const channels={AQ:0,RT:0,POS:0,'待確認NP':0,'未分渠道':0};const daily={};
    for(const d of days){
      const b=salesMap.get(store+'|'+d);const rs=(b?.rows||[]).filter(r=>matches(r.product,filter));
      // 已核對店日缺商品才能視為零；未核對來源，即使有列也只能顯示部分實績。
      const measured=rs.length>0||b?.complete===true;
      let net=null;if(measured){net=rs.filter(r=>r.channel!=='待確認NP').reduce((a,r)=>a+r.quantity,0);knownSales++;sales+=net;for(const r of rs){channels[r.channel]+=r.quantity;if(r.channel==='未分渠道')unclassified=true;}}
      if(b?.complete===true)n++;
      daily[d]={value:net,complete:b?.complete===true};
    }
    const sb=sd?stockMap.get(store+'|'+sd):null;const sr=(sb?.rows||[]).filter(r=>matches(r.product,filter));
    if(sr.length||sb?.complete){stock=sr.reduce((a,r)=>a+r.quantity,0);for(const k of Object.keys(components))components[k]=sr.length&&sr.every(x=>x[k]!==null)?sr.reduce((a,r)=>a+r[k],0):sb?.complete&&!sr.length&&sb.rows.every(x=>x[k]!==null)?0:null;}
    const saleValue=knownSales?sales:null;
    const salesComplete=days.length>0&&n===days.length;
    const stockComplete=!!sb?.complete;
    return {store,sales:saleValue,stock,rate:salesComplete&&stockComplete?rate(saleValue,stock):null,salesComplete,stockComplete,knownSales,coveredDays:n,days:days.length,channels,unclassified,daily,...components};
  });
  const sum=k=>rows.some(r=>r[k]!==null)?rows.reduce((a,r)=>a+(r[k]??0),0):null;
  const total={sales:sum('sales'),stock:sum('stock'),salesComplete:rows.every(r=>r.salesComplete),stockComplete:rows.every(r=>r.stockComplete),onHand:sum('onHand'),transit:sum('transit'),reserved:sum('reserved')};total.rate=total.salesComplete&&total.stockComplete?rate(total.sales,total.stock):null;
  return {rows,total,days,stockDate:sd,crossDate:!!sd&&sd!==opts.end,salesDates:datesFor(versions,'sales'),stockDates:datesFor(versions,'stock')};
}
function alerts(versions,opts,threshold,lowRate=.2){
  const cats=catalog(versions).filter(p=>matches(p,opts.filter||{}));const list=[];
  for(const p of cats){
    const s=summarize(versions,{...opts,filter:{key:p.key}});const good=s.rows.filter(r=>r.salesComplete&&r.stockComplete);
    for(const r of good){
      if(r.stock>0&&r.sales===0)list.push({store:r.store,product:p,kind:r.stock>=threshold?'高庫存未售':'有貨未售',stock:r.stock,sales:r.sales,rate:r.rate});
      if(r.stock===0&&r.sales>0)list.push({store:r.store,product:p,kind:'售出後無庫存',stock:r.stock,sales:r.sales,rate:r.rate});
      if(r.stock>=threshold&&r.sales>0&&r.rate!==null&&r.rate<lowRate)list.push({store:r.store,product:p,kind:'高庫存低去化',stock:r.stock,sales:r.sales,rate:r.rate});
    }
  }return list;
}
return Object.freeze({stores,sku,keyFor,qty,channel,parse,chooseSheet,dayRange,rate,buckets,datesFor,stockDate,catalog,summarize,alerts});
});
