(function(root){
'use strict';
const amount=n=>'NT$ '+n.toLocaleString('en-US');
const clean=x=>String(x||'').replace(/AQ\s*\/\s*NP\s*\/\s*RT/g,'新申辦／攜碼／續約').replace(/BB\s*AQ/g,'寬頻新申辦').replace(/\*\s*(\d+)M\b/g,' $1個月').replace(/好速成双/g,'好速成雙').replace(/\+\s*\+/g,'＋').trim();
function project(c){
 const t=clean(c.title),f=t.split('｜')[0];
 if(c.section==='mobile')return /mo幣多/i.test(t)?'mo幣多':/影音多/.test(t)||c.lines.some(x=>/^方案：.*影音多/.test(x))?'影音多':f;
 if(c.section==='insurance')return '新復原者';
 if(c.section==='tradein')return '舊換新';
 if(/網路守護家/.test(f))return '網路守護家';
 if(/全光速/.test(f))return /加掛/.test(f)||c.lines.some(x=>x.includes('加贈5G'))?'全光速加掛':'全光速成雙';
 if(/成雙/.test(f))return '一般好速成雙';
 if(/影音雙享/.test(f))return '加掛影音雙享組';
 if(/^Mac/i.test(t))return 'Mac 選購價';
 if(/Mac/i.test(f))return '加掛自由選・Mac';
 if(/^【/.test(t))return c.lines.some(x=>x.includes('300Mbps自由選'))?'300M 家電選購價':'高速家電選購價';
 if(/自由選/.test(f))return /300Mbps/.test(f)?'加掛自由選・300M':'加掛自由選・高速';
 return '一般好速加掛';
}
function trades(offers,date){
 const result=new Map();
 for(const o of offers.filter(o=>o.type==='tradein'&&o.start<=date&&date<=o.end)){
  const title=o.model+(o.ram?' '+o.ram+'G/':' ')+(o.capacity?o.capacity+'G':'');
  const tier=[o.plan==='cbg'?'5G CBG':o.plan==='5g'?'5G':'',o.rents.length?o.rents.join('／'):o.min?o.min+'以上':'',o.max<100000?o.max+'以下':'',o.terms.length?o.terms.join('／')+'個月':''].filter(Boolean).join(' ');
  const key=JSON.stringify([title,o.condition,o.cap,o.start,o.end]);
  if(!result.has(key))result.set(key,{title:title.trim(),section:'tradein',id:o.id,headline:'',lines:[o.condition],brand:o.brand});
  const item=result.get(key);
  item.headline+=(item.headline?'\n':'')+(tier?tier+'　':'')+'最高折 '+amount(o.amount);
  if(o.cap!=null&&!item.lines.some(x=>x.includes('併用上限')))item.lines.push('併用上限：'+amount(o.cap)+'（含本項）');
  if(!item.lines.includes(o.start+'～'+o.end))item.lines.push(o.start+'～'+o.end);
 }
 return [...result.values()];
}
function groups(c,date){
 const out=new Map();
 for(const item of [...c.cards,...trades(c.offers,date)]){const k=project(item);if(!out.has(k))out.set(k,[]);out.get(k).push(item);}
 const cost=c=>Number(c.title.match(/(\d{3,4})S/)?.[1]||0);
 for(const [k,v] of out)if(v[0].section==='mobile')v.sort((a,b)=>cost(a)-cost(b));else if(['新復原者','舊換新'].includes(k))v.sort((a,b)=>a.title.localeCompare(b.title,'zh-Hant',{numeric:true}));
 return out;
}
function matrix(name,items){
 const vertical=['新復原者','舊換新'].includes(name)||name.includes('選購價');
 if(vertical){
  const insurance=name==='新復原者',trade=name==='舊換新';
  const common=items[0].lines.filter(x=>items.length>1&&items.every(v=>v.lines.includes(x))&&!x.includes('併用上限'));
  const rows=items.map(c=>[c.title,c.headline,c.lines.filter(x=>!common.includes(x)).map(clean).join('\n')||'見共同條件']);
  return {vertical,head:[trade||insurance?'適用機款／規格':'商品／規格',trade?'適用資費與加碼':insurance?'電信帳單回饋':'專案價',trade?'資格與併用限制':insurance?'申辦與回饋時間':'申辦條件'],rows,common:common.map(clean)};
 }
 const common=[],keys=new Set(),fields=items.map(c=>{
  const d=new Map(),push=(k,v)=>{if(!v)return;keys.add(k);d.set(k,[...new Set([...(d.get(k)||[]),clean(v)])]);};
  if(!c.headline.includes('依行動資費'))push(name==='影音多'?'每月合計':'月租費',c.headline.replace(/^合計\s*/,''));
  for(const raw of c.lines){
   const l=clean(raw),i=l.indexOf('：');let k=i>0&&i<32?l.slice(0,i):'申辦說明',v=k==='申辦說明'?l:l.slice(i+1);
   if(k==='門號月租'&&c.title.includes(v))continue;
   if(/^合約\d/.test(l)){k='合約';v=l.slice(2);}
   if(k==='備註'&&name==='影音多'){const tag=c.title.includes('4G')?'4G':'5G';const note=tag+'｜'+v;if(!common.includes(note))common.push(note);continue;}
   if(k==='活動內容')k='優惠';
   push(k,v);
  }
  return d;
 });
 const head=['比較項目',...items.map(c=>name==='mo幣多'?c.title.replace(/mo幣多\s*/i,'').replace(/\(\d+\)/,''):c.title.split('｜').slice(1).join('｜')||c.title)];
 const rows=[];
 for(const key of keys){
  const vals=fields.map(d=>(d.get(key)||[]).join('\n')||'—');
  if(items.length>1&&new Set(vals).size===1&&!/月租|合計/.test(key))common.push(key+'｜'+vals[0]);else rows.push([key,...vals]);
 }
 return {vertical,head,rows,common};
}
root.MarketingMatrix={groups,matrix,project};
})(globalThis);

