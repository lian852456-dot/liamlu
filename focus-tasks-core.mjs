const region = '北一二B';
export const tasks = ['iPhone 系列','Mac','充電多','AI 眼鏡套裝','vivo X500'];
export const additionalTasks = {
  eero:{label:'eero 6+ WiFi 路由器',fields:['上線數','動店目標','未動店']},
  gta6:{label:'GTA6',fields:['OP套裝','遊戲序號綁約','單購遊戲序號','合計']}
};
export const families = {i17:'iPhone 17',i18:'iPhone 18',mac:'Mac',S26:'Galaxy S26',pixel10:'Pixel 10',pixel11:'Pixel 11'};
const storesExpected = ['永吉','復興南','六張犁','酒泉','萬大','大稻埕','三創','杭州南','通化'];
const clean = v => String(v ?? '').replace(/\s/g,'');
function check(ok, message) { if (!ok) throw Error(message); }
function count(v) {
  check(Number.isSafeInteger(v) && v >= 0,'報表件數缺漏或格式錯誤');
  return v;
}
function rate(v) { return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null; }
function period(v) {
  const match = clean(v).match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})[~～](?:(\d{4})\/)?(\d{1,2})\/(\d{1,2})$/);
  check(match,'缺少報表期間');
  const [,y,m,d,ey,em,ed] = match;
  const iso = (year,month,day) => {
    const date = new Date(Date.UTC(+year,+month-1,+day));
    check(date.getUTCMonth()+1===+month && date.getUTCDate()===+day,'報表日期無效');
    return date.toISOString().slice(0,10);
  };
  const start=iso(y,m,d), end=iso(ey||y,em,ed);
  check(start<=end,'報表起訖日期不符');
  return [start,end];
}
function verifyHeader(row, fields) {
  for (const [i,label] of fields) check(clean(row?.[i])===label,'報表欄位異動，請核對「'+label+'」');
}
const groupKey = label => clean(label).normalize('NFKC').toLowerCase().replace(/\(\d{1,2}\/\d{1,2}~\)$/,'');
function taskGroups(row, firstColumn) {
  const groups = [];
  for (let col=firstColumn; col<row.length; col++) {
    if (clean(row[col])) groups.push({label:row[col], start:col});
  }
  return groups.map((group,i)=>({...group,end:groups[i+1]?.start??row.length}));
}
function taskGroup(groups, label, required=true) {
  const matches = groups.filter(group=>groupKey(group.label)===groupKey(label));
  check(matches.length===1 || (!required && !matches.length),'報表任務缺漏或重複，請核對「'+label+'」');
  return matches[0];
}
function additionalGroups(groups) {
  return Object.entries(additionalTasks).flatMap(([key,{label}])=>{
    const group = taskGroup(groups,label,false);
    return group ? [[key,group]] : [];
  });
}
function taskFields(row, group, labels) {
  const cells = row.slice(group.start,group.end).map(clean);
  return labels.map(label=>{
    const index = cells.indexOf(label);
    check(index>=0 && index===cells.lastIndexOf(label),'「'+group.label+'」欄位缺漏或重複，請核對「'+label+'」');
    return group.start+index;
  });
}
export function standing(idle) { return idle<=2 ? '優異' : idle>=4 ? '落後' : '一般'; }
export function parseFocus(book,XLSX) {
  function rows(sheet) {
    check(book.Sheets[sheet],'缺少工作表「'+sheet+'」');
    return XLSX.utils.sheet_to_json(book.Sheets[sheet],{header:1,blankrows:true,defval:null,raw:true});
  }
  const shops=rows('重點機款_店'), staff=rows('重點機款_個人');
  const sh=shops.findIndex(r=>r.includes('店點代碼')), ph=staff.findIndex(r=>r.includes('員編'));
  check(sh>0 && ph>0,'找不到門市或個人明細');
  const dates=period(shops[sh-1][2]);
  function samePeriod(v) { check(period(v).join()===dates.join(),'工作表期間不一致'); }
  samePeriod(staff[ph-1][4]);
  verifyHeader(shops[sh],[[2,'儲督'],[3,'店點代碼'],[4,'店點名稱']]);
  verifyHeader(staff[ph],[[1,'督導區'],[2,'代碼'],[5,'員編'],[6,'名字'],[8,'未動店項目數']]);
  const shopGroups = taskGroups(shops[sh-1],5);
  const shopMetrics = [
    ['iphone系列','合計','KPI目標'],
    ['Mac','合計','KPI目標'],
    ['充電多','上線數','業支目標'],
    ['AI眼鏡套裝','上線數','業支目標']
  ].map(([label,actual,target])=>taskFields(shops[sh],taskGroup(shopGroups,label),[actual,target,'進度達成率']));
  const [x500Actual,x500Target,x500Flag] = taskFields(
    shops[sh],taskGroup(shopGroups,'vivoX500系列'),['合計','動店目標','未動店']);
  const shopColumns = [...shopMetrics,[x500Actual,x500Target]];
  const additionalShopColumns = Object.fromEntries(additionalGroups(shopGroups).map(([key,group])=>
    [key,taskFields(shops[sh],group,additionalTasks[key].fields)]));
  const staffGroups = taskGroups(staff[ph-1],9);
  const [iphone,mac,...otherPrimary] = ['iphone系列','Mac','充電多','AI眼鏡套裝','vivoX500']
    .map(label=>taskGroup(staffGroups,label));
  const primary = [iphone,mac,...otherPrimary];
  const [iphoneActual,iphoneTotal] = taskFields(staff[ph+1],iphone,['i18','合計']);
  const [iphoneFlag] = taskFields(staff[ph],iphone,['i18未動店']);
  const auxiliaryFields = ['上線數','未動店'];
  const additionalStaffGroups = additionalGroups(staffGroups);
  const auxiliary = staffGroups.filter(group=>!primary.includes(group) && (
    additionalStaffGroups.some(([,known])=>known===group) ||
    staff[ph].slice(group.start,group.end).some(cell=>auxiliaryFields.includes(clean(cell)))));
  const sourceColumns = [
    [iphoneActual,iphoneFlag],
    taskFields(staff[ph],mac,['合計','未動店']),
    ...[...otherPrimary,...auxiliary].map(group=>taskFields(staff[ph],group,auxiliaryFields))
  ];
  const additionalStaffIndices = additionalStaffGroups.map(([key,group])=>[key,primary.length+auxiliary.indexOf(group)]);
  function progress(r,isArea=false) {
    const additional = {};
    if (additionalShopColumns.eero) {
      const [actual,target,flag] = additionalShopColumns.eero.map(col=>r[col]);
      check(isArea || ['Y','N'].includes(flag),'eero 門市未動店欄位有誤');
      additional.eero = [count(actual),target==null?null:count(target),isArea?count(flag):Number(flag==='N')];
    }
    if (additionalShopColumns.gta6) {
      const gta6 = additionalShopColumns.gta6.map(col=>count(r[col]));
      const [bundle,agreement,single,total] = gta6;
      check(bundle+agreement+single===total,'GTA6 分項與合計不一致');
      additional.gta6 = gta6;
    }
    return {actual:shopColumns.map(([actual])=>count(r[actual])),
      targets:shopColumns.map(([,target])=>r[target]==null?null:count(r[target])),
      rates:shopMetrics.map(([,,column])=>rate(r[column])),
      additional};
  }
  const district=shops.slice(0,sh).find(r=>r[2]===region);
  check(district && district[3]===9,'找不到北一二B九店區彙總');
  const stores=shops.slice(sh+1).filter(r=>r[2]===region).map(r=>{
    const name=storesExpected.find(n=>clean(r[4]).endsWith(n));
    check(name && r[3] && ['Y','N'].includes(r[x500Flag]),'門市名稱、代碼或動店欄位有誤');
    return {name,code:clean(r[3]),...progress(r),x500Met:r[x500Flag]==='Y',inventory:{}};
  });
  const byCode=new Map(stores.map(s=>[s.code,s]));
  check(stores.length===9 && byCode.size===9 && new Set(stores.map(s=>s.name)).size===9,'北一二B門市缺漏或重複');
  const area=progress(district,true);
  area.x500Missing=count(district[x500Flag]);
  check(area.actual.every((n,i)=>n===stores.reduce((a,s)=>a+s.actual[i],0)) &&
    area.x500Missing===stores.filter(s=>!s.x500Met).length,'九店與區彙總不一致');
  const additionalTotalMatches = (key,i)=>area.additional[key][i]===stores.reduce((sum,s)=>sum+s.additional[key][i],0);
  if (area.additional.eero) {
    check(additionalTotalMatches('eero',0) && additionalTotalMatches('eero',2),'eero 九店與區彙總不一致');
  }
  if (area.additional.gta6) {
    check(area.additional.gta6.every((_,i)=>additionalTotalMatches('gta6',i)),'GTA6 九店與區彙總不一致');
  }
  const ids=new Set();
  const staffRows=staff.slice(ph+2).filter(r=>r[1]===region);
  const people=staffRows.map(r=>{
    const code=clean(r[2]), id=clean(r[5]), rawName=clean(r[6]);
    check(byCode.has(code) && id && rawName && !ids.has(id),'同仁歸戶缺漏或員編重複');
    ids.add(id);
    const sourceActual=sourceColumns.map(([col])=>count(r[col]));
    const flags=sourceColumns.map(([,col])=>r[col]);
    check(flags.every((flag,i)=>flag===(sourceActual[i]>0?'Y':'N')) &&
      flags.filter(flag=>flag==='N').length===count(r[8]),'個人動店紀錄不一致');
    // The source total includes additional activities. The dashboard grades the five primary tasks.
    const actual=sourceActual.slice(0,primary.length);
    const idle=actual.filter(n=>n===0).length;
    const name=/[*＊○]/.test(rawName)?rawName:rawName[0]+'＊'+(rawName.length>2?rawName.slice(-1):'');
    const additional = Object.fromEntries(additionalStaffIndices.map(([key,i])=>[key,sourceActual[i]]));
    return {name,code,idle,iphone:count(r[iphoneTotal]),actual,additional};
  });
  const staffDistrict=staff.slice(0,ph).find(r=>r[4]===region);
  check(staffDistrict && people.length>0,'個人表缺少北一二B紀錄');
  const staffTotalMatches = col=>staffDistrict[col]===staffRows.reduce((sum,r)=>sum+r[col],0);
  check(staffTotalMatches(iphoneTotal) && sourceColumns.every(([actual,flag])=>
    staffTotalMatches(actual) && staffDistrict[flag]===staffRows.filter(r=>r[flag]==='N').length),'個人明細與個人區彙總不一致');
  for (const key of Object.keys(families)) {
    const data=rows(key), h=data.findIndex(r=>r.includes('店點代碼'));
    check(h>=2,'找不到機型明細 '+key);
    samePeriod(data[h-2][2]);
    const col=data[h-2].findIndex((v,i)=>v && data[h-1][i]==='合計' && data[h+1][i]==='庫存' && data[h+1][i+1]==='銷量');
    check(col>=0,'缺少系列庫存與銷量 '+key);
    for (const r of data.slice(h+2).filter(r=>r[2]===region)) {
      const s=byCode.get(clean(r[3]));
      check(s && !s.inventory[key],'機型明細門市有誤 '+key);
      s.inventory[key]=[count(r[col]),count(r[col+1]),rate(r[col+2])];
    }
    check(stores.every(s=>s.inventory[key]),'機型明細未涵蓋九店 '+key);
  }
  return {dates,area,stores,people};
}
