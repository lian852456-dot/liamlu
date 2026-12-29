/* Local-only native PPTX offer import. Never sends selected file or rows over a network. */
(function(root){
'use strict';
const $=s=>document.querySelector(s), clean=s=>String(s??'').replace(/\s+/g,' ').trim(), all=(n,name)=>Array.from(n.getElementsByTagNameNS('*',name)), kids=(n,name)=>Array.from(n.children).filter(e=>e.localName===name);
const MAX=100*1024*1024, XML_MAX=3*1024*1024;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function xml(v){if(/<!DOCTYPE|<!ENTITY/i.test(v))throw Error('拒絕含外部實體的 XML');const d=new DOMParser().parseFromString(v,'application/xml');if(d.querySelector('parsererror'))throw Error('簡報 XML 無法解析');return d;}
function text(n){const ps=all(n,'p');return clean((ps.length?ps.map(p=>all(p,'t').map(e=>e.textContent).join('')):all(n,'t').map(e=>e.textContent)).join(' '));}
function relPath(path,target){const a=target.startsWith('/')?[]:path.split('/').slice(0,-1);for(const p of target.replace(/^\//,'').split('/')){if(p==='..')a.pop();else if(p!=='.')a.push(p);}return a.join('/');}
function table(t){const rs=kids(t,'tr'), out=rs.map(r=>kids(r,'tc').map(c=>text(c))); for(let i=0;i<rs.length;i++){for(const [j,c] of kids(rs[i],'tc').entries()){if(c.getAttribute('vMerge')==='1'||c.getAttribute('hMerge')==='1')continue; const h=Number(c.getAttribute('rowSpan'))||1,w=Number(c.getAttribute('gridSpan'))||1;if(h>rs.length||w>out[i].length)throw Error('表格合併範圍不合法');for(let a=i;a<i+h;a++)for(let b=j;b<j+w;b++)if(out[a]&&b<out[a].length)out[a][b]=out[i][j];}}return out;}
const matchDate=s=>{const a=/\b(?:Y)?(20\d\d|1\d\d|\d\d)\s*[/年.\-]\s*(\d{1,2})\s*[/月.\-]\s*(\d{1,2})/.exec(s);if(!a)return null;const conv=y=>y<100?2000+y:y<1900?1911+y:y;const y=conv(+a[1]), m=+a[2],d=+a[3];const z=s.slice(a.index+a[0].length).match(/\s*(?:[~～—–－-]|至)\s*(?:Y)?(?:(20\d\d|1\d\d|\d\d)\s*[/年.\-])?(\d{1,2})\s*[/月.\-]\s*(\d{1,2})/);if(!z)return null;let ey=z[1]?conv(+z[1]):y,em=+z[2],ed=+z[3];if(!z[1]&&em<m)ey+=1;const iso=(yy,mm,dd)=>String(yy).padStart(4,'0')+'-'+String(mm).padStart(2,'0')+'-'+String(dd).padStart(2,'0');const st=iso(y,m,d),en=iso(ey,em,ed),valid=x=>/^20\d\d-\d\d-\d\d$/.test(x)&&!isNaN(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;return valid(st)&&valid(en)&&st<=en?[st,en]:null;};
function brand(m){for(const [p,b] of [[/iPhone|MacBook|Mac mini/i,'Apple'],[/Samsung|Galaxy/i,'Samsung'],[/Google|Pixel/i,'Google'],[/OPPO|Reno|Find/i,'OPPO'],[/vivo/i,'vivo'],[/SONY|Xperia/i,'SONY'],[/MOTO|razr|edge 70|pad 70/i,'Motorola'],[/小米|Xiaomi|REDMI|紅米/i,'小米'],[/Lenovo/i,'Lenovo'],[/SHARP|AQUOS/i,'SHARP']])if(p.test(m))return b;return '來源未註明';}
function status(s){return s.includes('關閉')?'closed':s.includes('新增')?'new':s.includes('展延')?'continued':s.includes('異動')?'changed':'unspecified';}
function codes(s){return s&&s!=='無'?[s]:[];}
function money(s){const a=Array.from(s.matchAll(/\$\s*([\d,]+)|折\s*([\d,]+)/g),v=>Number((v[1]||v[2]).replace(/,/g,'')));const n=[...new Set(a)];return n.length===1&&Number.isSafeInteger(n[0])?n[0]:null;}
function benefit(s,cond,code='',kind='discount'){return {kind,amount:money(s),condition:cond||s||'待核對金額',codes:codes(code)};}
function classify(title,h){if(h.some(x=>/5G.*折價金額/i.test(x))&&h.some(x=>/機型|機款/.test(x)))return 'purchase';if(h.some(x=>/舊換新最高折價/.test(x)))return 'tradein';if(!h.some(x=>/優惠內容/.test(x))||!h.some(x=>/適用機型/.test(x)))return null;if(/老客戶/.test(title))return 'loyalty';if(/回娘家/.test(title))return 'return';if(/新朋友/.test(title))return 'newfriend';if(/升轉|4升5/.test(title))return 'upgrade';if(/TST/i.test(title))return 'tst';return null;}
async function parse(file,progress=()=>{}){
 if(!/\.pptx$/i.test(file.name)||!file.size||file.size>MAX)throw Error('請選取未加密、100 MiB 以下的 PPTX（更大檔案請依章節另存）。');
 const bytes=await file.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 const zip=await JSZip.loadAsync(bytes);const entries=Object.values(zip.files);if(entries.length>10000||entries.some(e=>/vbaProject\.bin|activeX\//i.test(e.name)))throw Error('不支援含巨集或過多內部項目的簡報');
 const get=async path=>{const e=zip.file(path);if(!e)throw Error('簡報缺少必要頁面');if(e._data?.uncompressedSize>XML_MAX)throw Error('單一 XML 過大');const v=await e.async('string');if(v.length>XML_MAX)throw Error('單一 XML 過大');return xml(v);};
 const p=await get('ppt/presentation.xml'), rel=await get('ppt/_rels/presentation.xml.rels'), paths=new Map(all(rel,'Relationship').filter(x=>x.getAttribute('TargetMode')!=='External').map(x=>[x.getAttribute('Id'),relPath('ppt/presentation.xml',x.getAttribute('Target'))]));
 const presentation=kids(p,'presentation')[0];const main=kids(presentation,'sldIdLst')[0];const ids=main?kids(main,'sldId'):[];if(!ids.length||ids.length>200)throw Error('請選取 1–200 頁簡報');
 const rows=[],sources=[],issues=[],coverage=[];let tableCount=0;
 for(let idx=0;idx<ids.length;idx++){
  const page=idx+1,path=paths.get(ids[idx].getAttribute('r:id'));progress(page,ids.length);
  if(!path||!/^ppt\/slides\/slide\d+\.xml$/.test(path)){issues.push('第'+page+'頁連結無法核對');continue;}
  let doc;try{doc=await get(path);}catch(e){issues.push('第'+page+'頁 '+e.message);continue;}
  const shapeText=all(doc,'sp').map(text).filter(Boolean), title=shapeText.find(x=>/折價促案|專享活動|折價優惠|購機享折價/.test(x))||shapeText[0]||'原表'; 
  for(const [ti,t] of all(doc,'tbl').entries()){
   const v=table(t),h=v[0]||[],ty=classify(title,h);if(!ty)continue;
   if(sources.length>=20)throw Error('辨識來源超過20張表，請分批匯入。');
   tableCount++;const id='p'+page+'t'+(ti+1),sourcerows=[];
   const col=re=>h.findIndex(x=>re.test(x));const value=(r,re)=>r[col(re)]||'';
   const pageDate=matchDate(shapeText.join(' '));const seen=new Map();let defaultPlan='';
   for(const [ri,r] of v.slice(1).entries()){
    const sourceRow='第'+page+'頁表'+(ti+1)+'資料列'+(ri+1);
    let m=value(r,ty==='purchase'?/^機型$|^機款$/:ty==='tradein'?/^機款$|^機型$/:/適用機型/);
    if(!m||r.every(x=>x===r[0])){if(/5G.*專案/.test(r[0]||''))defaultPlan=r[0];continue;}
    const dt=matchDate(value(r,/活動.*期間/))||pageDate;
    if(!dt){issues.push(sourceRow+'：缺活動起訖，未匯入');continue;}
    let b=value(r,/^品牌$/)||brand(m),audience=value(r,/適用.?對象/),note=value(r,/備註/),plan=defaultPlan||'依原表與正式公告核對',benefits=[], code='';
    const channels=/全通路/.test(shapeText.join(' '))?['全通路']:/DS\/FS\/CS/.test(shapeText.join(' '))?['DS','FS','CS']:/DS\/FS/.test(shapeText.join(' '))?['DS','FS']:[];
    const statusText=value(r,/狀態|是否展延|展延\/新增\/異動/);const band=value(r,/頻寬/);
    if(ty==='purchase'){for(const [j,k] of h.entries())if(/5G.*折價金額/.test(k)&&r[j])benefits.push(benefit(r[j],k+'：'+r[j]));audience=shapeText.find(x=>/適用對象/.test(x))||'';plan=shapeText.find(x=>/適用專案/.test(x))||plan;note='請核對原專案價是否已含本折價；'+shapeText.filter(x=>/不適用/.test(x)).join(' ');}
    else if(ty==='tradein'){code=value(r,/舊換新需拉選/);const a=value(r,/舊換新最高折價/),cap=value(r,/疊加折價最高金額/),cc=value(r,/疊加折價需拉選/);if(a)benefits.push(benefit(a,a,code));if(cap&&cap!=='無')benefits.push(benefit(cap,cap+'；組合總折價上限，非另加',cc,'stacked_cap'));audience=shapeText.find(x=>/適用對象/.test(x))||'';note='舊換新加碼與回收估價不同；組合上限須核對資格及屬性。';}
    else{code=value(r,/專案屬性/);const offer=value(r,/優惠內容/);if(offer)benefits.push(benefit(offer,offer,code));if(ty==='return'&&/用戶/.test(m)&&audience&&!/用戶/.test(audience)){const tmp=m;m=audience;audience=tmp;b=brand(m);note=(note+'；原表欄位疑似對調，請核對').trim();}if(!audience)audience=shapeText.find(x=>/適用對象/.test(x))||'';}
    if(!benefits.length){issues.push(sourceRow+'：未辨識金額，未匯入');continue;}
    if(!audience)issues.push(sourceRow+'：原表對象未辨識，需核對');
    if(benefits.some(x=>x.amount===null))issues.push(sourceRow+'：多重或未確認金額，保留原文、不自動試算');
    const row={id:id+'r'+(ri+1),type:ty,status:status(statusText),brand:b,model:m,start:dt[0],end:dt[1],sourceId:id,sourceRow,band100:band.startsWith('V')?'yes':band.startsWith('X')?'no':'unknown',channels,audience:audience||'原表未註明，請核對',plans:plan,codes:codes(code),notes:note||'原表未明列併用，請核對。',benefits};
    if(ty==='tradein'&&seen.has(m)){const old=seen.get(m);for(const b of benefits)if(!old.benefits.some(x=>JSON.stringify(x)===JSON.stringify(b)))old.benefits.push(b);old.notes+=' 多列合併，組合條件須核對。';}
    else{sourcerows.push(row);seen.set(m,row);}
   }
   if(sourcerows.length){sources.push({id,title:'第'+page+'頁｜'+title.slice(0,230),fileName:file.name,sha256:hash});rows.push(...sourcerows);}
  }
 }
 if(!rows.length)throw Error('找不到支援的原生優惠表格；圖片頁請先人工核對或提供可編輯簡報。');
 const reviewDate=PromotionCatalogCore.taipeiDate();
 coverage.push('原始簡報 '+ids.length+' 頁；辨識 '+tableCount+' 張優惠表格。僅擷取原生表格，不執行 OCR。','金額、多重條件、資格及疊加限制須人工核對；未知金額不自動計價。',...issues.slice(0,27));
 return {catalog:PromotionCatalogCore.normalize({schema:PromotionCatalogCore.SCHEMA,title:'手機行銷優惠｜本機預覽',version:'本機匯入 '+reviewDate,reviewDate,coverageNotes:coverage,sources,rows}),issues,pages:ids.length};
}
root.MarketingOfferLocalImport={parse,matchDate};
let bundle=null,selection=new Set(),ticket=0;
function clear(){ticket++;bundle=null;selection=new Set();$('#status').textContent='請選取當月 PPTX。';$('#list').replaceChildren();$('#verify').checked=false;$('#verify').disabled=true;$('#export').disabled=true;$('#dm').disabled=true;$('#count').textContent='';$('#issues').textContent='';$('#file').value='';}
function render(){
 const rows=bundle.catalog.rows;$('#count').textContent='已辨識 '+rows.length+' 筆｜原檔 '+bundle.pages+' 頁｜勾選 '+selection.size+' 筆供匯出／DM';
 $('#issues').textContent=bundle.issues.length?bundle.issues.join('\n'):'無解析缺口；仍須人工核對原表。';
 $('#list').innerHTML=rows.map((r,i)=>'<tr><td><input type="checkbox" data-row="'+i+'" '+(selection.has(r.id)?'checked':'')+' aria-label="選取優惠"></td><td>'+esc(r.model)+'<small>'+esc(r.sourceRow)+'</small></td><td>'+esc(PromotionCatalogCore.TYPES[r.type])+'<small>'+esc(r.start+' ～ '+r.end)+'</small></td><td>'+r.benefits.map(b=>'<strong>'+esc(PromotionCatalogCore.amountLabel(b))+'</strong><small>'+esc(b.condition)+'</small>').join('')+'</td><td>'+esc(r.audience)+'<small>'+esc(r.plans)+'</small><small>'+esc(r.notes)+'</small></td><td>'+esc(PromotionCatalogCore.STATUSES[r.status])+'</td></tr>').join('');
 $('#verify').disabled=false;buttons();
}
function buttons(){const ready=bundle&&selection.size&&$('#verify').checked;$('#export').disabled=!ready;$('#dm').disabled=!ready;}
function selectedCatalog(){const rows=bundle.catalog.rows.filter(r=>selection.has(r.id)),sourceSet=new Set(rows.map(r=>r.sourceId));const sources=bundle.catalog.sources.filter(s=>sourceSet.has(s.id)).map(({image,...s})=>image?{...s,image}:s);return {...bundle.catalog,rows,sources};}
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
function exportDm(){
 const cat=selectedCatalog(),groups=[cat.rows.filter(r=>['purchase','tradein'].includes(r.type)),cat.rows.filter(r=>!['purchase','tradein'].includes(r.type))];
 // 6 rows per card. Extra selected rows remain in the JSON; no hidden or invented offers.
 for(const [i,group] of groups.entries()){const active=group.filter(r=>r.status!=='closed'&&r.benefits.some(b=>b.amount!==null&&b.kind==='discount'));if(!active.length)continue;const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;const c=canvas.getContext('2d');c.fillStyle='white';c.fillRect(0,0,1920,1080);c.fillStyle='#F06423';c.fillRect(0,0,1920,15);c.font='bold 35px Microsoft YaHei, Noto Sans TC, sans-serif';c.fillText('北一二B｜內部核對',55,70);c.fillStyle='#25323D';c.font='bold 54px Microsoft YaHei, Noto Sans TC, sans-serif';c.fillText(i?'續約資格加碼｜重點優惠':'購機折價 × 舊換新｜重點優惠',55,145);c.font='28px Microsoft YaHei, Noto Sans TC, sans-serif';c.fillText('依本次勾選資料｜請對照最新正式公告',55,195);
 const wrap=(s,x,y,w,step,limit)=>{let line='',lines=[];for(const char of s){if(c.measureText(line+char).width>w){lines.push(line);line=char;}else line+=char;}if(line)lines.push(line);for(const [j,l] of lines.slice(0,limit).entries())c.fillText(j===limit-1&&lines.length>limit?l.slice(0,-1)+'…':l,x,y+j*step);};
 const preferred=i===0?[...active.filter(r=>r.type==='purchase').slice(0,3),...active.filter(r=>r.type==='tradein').slice(0,3)]:Object.keys(PromotionCatalogCore.TYPES).flatMap(type=>active.filter(r=>r.type===type).slice(0,1));const featured=[...new Set([...preferred,...active])].slice(0,6);for(const [j,r] of featured.entries()){const y=234+j*118;c.fillStyle=j%2?'#FFF4E8':'#F4F6F8';c.fillRect(55,y,1810,110);const b=r.benefits.find(b=>b.kind==='discount'&&b.amount!==null);c.fillStyle='#202A35';c.font='bold 32px Microsoft YaHei, Noto Sans TC, sans-serif';wrap(r.model,80,y+38,680,35,1);c.font='24px Microsoft YaHei, Noto Sans TC, sans-serif';wrap(PromotionCatalogCore.TYPES[r.type]+'｜'+r.start+'～'+r.end,80,y+79,710,28,1);c.fillStyle='#EA641B';c.font='bold 40px Microsoft YaHei, Noto Sans TC, sans-serif';c.fillText('折價上限 '+b.amount.toLocaleString('en-US'),765,y+45);c.fillStyle='#344054';c.font='23px Microsoft YaHei, Noto Sans TC, sans-serif';wrap(b.condition,1120,y+35,710,30,2);}
 c.fillStyle='#A53B27';c.font='24px Microsoft YaHei, Noto Sans TC, sans-serif';c.fillText('僅重點摘要（最多6筆／張）；金額依活動資格，疊加上限非額外折價，未顯示者查完整資料。',55,1015);canvas.toBlob(blob=>download(blob,'行銷優惠重點DM_'+(i+1)+'.png'),'image/png');
 }
}
function init(){if(!$('#file'))return;$('#file').addEventListener('change',async()=>{const file=$('#file').files[0];if(!file)return;const current=++ticket;bundle=null;selection.clear();$('#verify').checked=false;$('#verify').disabled=true;buttons();$('#list').replaceChildren();try{$('#status').textContent='正在本機讀取簡報，不上傳原檔…';const result=await parse(file,(a,b)=>{if(current===ticket)$('#status').textContent='讀取原生表格 '+a+'／'+b+' 頁';});if(current!==ticket)return;bundle=result;selection=new Set(result.catalog.rows.filter(r=>r.status!=='closed').map(r=>r.id));$('#status').textContent='本機讀取完成。請核對原表、勾選資料列後才匯出。';render();}catch(e){if(current===ticket)$('#status').textContent='未讀取：'+e.message;}});$('#clear').onclick=clear;$('#selectAll').onclick=()=>{if(bundle){selection=new Set(bundle.catalog.rows.filter(r=>r.status!=='closed').map(r=>r.id));$('#verify').checked=false;render();}};$('#selectNone').onclick=()=>{if(bundle){selection.clear();$('#verify').checked=false;render();}};$('#list').addEventListener('change',e=>{if(!e.target.matches('[data-row]'))return;const r=bundle.catalog.rows[+e.target.dataset.row];if(e.target.checked)selection.add(r.id);else selection.delete(r.id);$('#verify').checked=false;$('#count').textContent='已辨識 '+bundle.catalog.rows.length+' 筆｜勾選 '+selection.size+' 筆';buttons();});$('#verify').onchange=buttons;$('#export').onclick=()=>download(new Blob([JSON.stringify(selectedCatalog(),null,2)],{type:'application/json'}),'行銷優惠本機匯入.json');$('#dm').onclick=exportDm;root.addEventListener('pagehide',clear);root.addEventListener('north12b:logout',clear);}
document.addEventListener('DOMContentLoaded',init);
})(window);
