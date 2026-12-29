/* Local, deterministic projection from the native PPTX draft. Every candidate requires review. */
(function(root,factory){const api=factory(root.MarketingPublic);if(typeof module==='object'&&module.exports)module.exports=api;root.MarketingPublicExtract=api;})(typeof globalThis!=='undefined'?globalThis:this,function(P){
'use strict';
const clean=s=>String(s??'').replace(/\uf024/g,'以下').replace(/\uf023/g,'以上').replace(/[\u0000-\u001f\uE000-\uF8FF]/g,' ').replace(/\s+/g,' ').trim();
const money=s=>{const m=String(s).match(/(?:\$|折(?:價)?\s*\$?)\s*([\d,]+)(?!\d)/);return m?Number(m[1].replace(/,/g,'')):null;};
const whole=s=>clean(s).match(/^\$\s*([\d,]+)$/)?.[1];
function models(s){const pair=clean(s).match(/^(.+?)\s*(\(\d+GB?\/\d+GB?\))\s*\/\s*(\(\d+GB?\/\d+GB?\))$/i);if(pair)return pair.slice(2).map(x=>P.spec(pair[1]+' '+x));
 const family=clean(s).match(/^(\w+)\s+.*系列\s*\((.+、.+)\)$/);if(family)return family[2].split('、').map(x=>P.spec(family[1]+' '+x.trim()));
 const names=clean(s).split(/[、，]/);const prefix=names[0].match(/^(?:Samsung\s+)?Galaxy\s+/i)?.[0]||'';return names.map((n,i)=>P.spec(i&&prefix&&!/^Galaxy|Samsung/i.test(n)?prefix+n:n));}
function make(catalog,serviceTables){
 const purchase=catalog.rows.filter(r=>r.type==='purchase'&&r.status!=='closed');if(!purchase.length)throw Error('未辨識當月購機折價期間，請核對原表。');
 const month=purchase[0].start.slice(0,7),start=month+'-01',end=month+'-'+new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate().toString().padStart(2,'0');
 let offers=[],cards=[],skipped=[],seq=0;
 const add=(r,s,type,amount,params={})=>{if(!(Number.isSafeInteger(amount)&&amount>0))return;offers.push({id:'o'+(++seq),type,...s,_sourceRow:r.sourceRow,brand:r.brand==='來源未註明'?'':r.brand,amount,start:r.start,end:r.end,min:0,max:100000,rents:[],terms:[],plan:'cbg',exclude1399_48:false,condition:'適用指定專案及申辦資格',combo:'',cap:null,...params});};
 for(const r of catalog.rows){
  if(r.status==='closed'||r.end<start||r.start>end)continue;
  const specs=models(r.model), raw=r.benefits.map(b=>b.condition).join(' '), cap=r.benefits.find(b=>b.kind==='stacked_cap')?.amount??null;
  const combo=/企客案、精選T案不適用.*疊加規則/.test(r.notes)&&/回娘家.*(?:新朋友|TST)/.test(r.notes)?'three':/不與其他優惠併用/.test(r.notes)?'':/與舊換新優惠併用/.test(r.notes)?'trade-upgrade':/可疊加舊換新折價.*可疊加老客戶折價/.test(r.notes)?'home':r.type==='tradein'&&/疊加老客戶/.test(raw)&&cap!==null?'trade-loyalty':r.type==='loyalty'&&/\+舊換新/.test(r.codes.join(' '))?'trade-loyalty':'';
  const pixelCombo=r.type==='tradein'&&cap!==null&&r.benefits.some(b=>b.kind==='stacked_cap'&&/回娘家.*升轉/.test(b.codes.join(' '))&&/新朋友/.test(b.codes.join(' ')))?'three':combo;
  for(const s of specs){
   let before=offers.length;
   if(r.type==='purchase'){
    for(const b of r.benefits){
     const high=/1399/.test(b.condition.split('：')[0]),limits=high?{min:1399}:{rents:[...new Set((b.condition.split('：')[0].match(/\b(?:999|1199)\b/g)||[]).map(Number))]};
     if(!high&&!limits.rents.length)continue;const desc=b.condition.split('：').slice(1).join('：'), chunks=[...desc.matchAll(/\$\s*([\d,]+)\s*\(適用([\d/]+)月\)/g)];
     if(chunks.length){for(const m of chunks)add(r,s,'purchase',+m[1].replace(/,/g,''),{...limits,terms:m[2].split('/').map(Number),plan:'5g',condition:'指定5G購機優惠已含於專案價；企客、自由選不適用'});}
     else if(b.amount!==null)add(r,s,'purchase',b.amount,{...limits,plan:'5g',exclude1399_48:/1399\(48\)除外/.test(desc),condition:'指定5G購機優惠已含於專案價；企客、自由選不適用'});
    }
   }else if(r.type==='tradein'){
    const b=r.benefits.find(b=>b.kind==='discount');
    const common={plan:/5G\s*1399/.test(r.plans)?'cbg':'any',condition:'申辦指定專案並符合舊機回收資格；舊機估價另計',combo:pixelCombo,cap};
    if(b?.amount!==null&&b?.amount!==undefined)add(r,s,r.type,b.amount,common);
    else if(b){const lo=b.condition.match(/1399[：:]\s*\$([\d,]+?)\s*1599以上/),hi=b.condition.match(/1599以上[：:]\s*\$([\d,]+)/);if(lo&&hi){add(r,s,r.type,+lo[1].replace(/,/g,''),{...common,plan:'cbg',rents:[1399]});add(r,s,r.type,+hi[1].replace(/,/g,''),{...common,plan:'cbg',min:1599});}}
   }else if(r.type==='upgrade'){
    const m=raw.match(/(\d+)\s*\(含\)以上折\s*\$?([\d,]+)\s*\1以下折\s*\$?([\d,]+)/);
    if(m&&!/24\/30\/36|48M/.test(raw)){
     for(const type of ['upgrade','upgrade4'])for(const [min,max,amount] of [[+m[1],100000,+m[2].replace(/,/g,'')],[0,+m[1]-1,+m[3].replace(/,/g,'')]])add(r,s,type,amount,{min,max,condition:type==='upgrade'?'符合指定升轉資格':'符合4G升5G資格',combo:pixelCombo});
    }else if(r.benefits[0]?.amount!==null&&!/4升5/.test(r.audience)){const rent=raw.match(/(\d+)\s*(?:\(含\))?以上/);add(r,s,'upgrade',r.benefits[0].amount,{min:rent?+rent[1]:0,condition:'符合指定升轉資格；企客、精選T不適用',combo:pixelCombo});}
   }else{
    const amount=r.benefits[0]?.amount;
    const condition=r.type==='loyalty'?'指定老客戶、租期5年以上且符合續約資格':r.type==='return'?'持指定品牌手機並符合續約資格':r.type==='newfriend'?'現持非指定品牌手機並符合續約資格':'符合指定續約資格';
    if(amount!==null&&amount!==undefined)add(r,s,r.type,amount,{condition,combo:pixelCombo});
   }
   if(offers.length===before)skipped.push(r.model+'｜'+r.type+'｜金額／條件未能安全轉為規則');
  }
 }
 let sourceRow='';const card=(section,title,headline,lines)=>{lines=[...new Set(lines.map(clean).filter(Boolean))];if(title&&headline&&lines.length)cards.push({id:'c'+(++seq),_sourceRow:sourceRow,section,title:clean(title),headline:clean(headline),lines:lines.slice(0,15)});};
 const guardianGift=serviceTables.flatMap(t=>t.rows.flat()).find(x=>/500\s*(?:Mbps|M).*C6.*守護家.*12/i.test(x));
 const field=(k,v)=>v&&clean(v)!=='-'&&clean(v)!=='無'?clean(k)+'：'+clean(v):'';
 for(const t of serviceTables){
  sourceRow='第'+t.page+'頁表'+t.table;const v=t.rows.map(r=>r.map(clean)),h=v[0]||[],title=clean(t.title);
  if(/mo幣多門號/.test(title)&&v[1]?.some(x=>/mo幣多/.test(x))){
   for(let j=1;j<v[1].length;j++){if(!/mo幣多/.test(v[1][j]))continue;const lines=v.slice(2).filter(r=>/^(適用對象|上網傳輸量|熱點分享|網內|網外|基本回饋\s*mo幣|加值服務)$/.test(r[0])).map(r=>field(r[0],r[j]));const n=v[1][j].match(/(\d+)S\((\d+)\)/);if(n)lines.unshift('合約：'+n[2]+'個月');card('mobile',v[1][j],n?'$'+n[1]+'／月':v[1][j],lines);}
  }else if(/影音多.*門號/.test(title)&&v.some(r=>r[0]==='月租費總計')){
   const plan=v.find(r=>r[0]==='月租費'),kind=v.find(r=>r[0]==='專案'),total=v.find(r=>r[0]==='月租費總計');
   for(let j=1;j<plan.length;j++){const keys=/^(上網傳輸量|熱點分享|網內|網外|影音服務|影音服務優惠|其他優惠|備註)$/;const lines=v.filter((r,i)=>keys.test(r[0])||!r[0]&&/量到/.test(r[j])).map(r=>field(r[0]||'上網傳輸量',r[j]));lines.unshift('方案：'+kind[j],'門號月租：'+plan[j]);lines.push('申辦資格：'+(/限升轉/.test(v[1][j])?'符合指定續約升轉資格':'新申辦／攜碼／符合續約資格'));card('mobile',kind[j]+'｜'+plan[j],'合計 '+total[j]+'／月',lines);}
  }else if(/網路守護家/.test(title)&&h[0]?.includes('單租用專案')){
   const cost=v.find(r=>r[0]?.includes('月租費'))?.[1];card('broadband','網路守護家',cost,[...v.filter(r=>/適用資格|單租用專案內容/.test(r[0])).map(r=>field(r[0],r[1])),'限符合供裝區及指定設備資格',guardianGift?'指定好速500Mbps以上搭K/T C6設備享12個月贈送，須依所選專案核對':'']);
  }else if(/新復原者/.test(title)&&h[0]?.includes('特定機款')){
   for(const r of v.slice(1)){const m=r[0].match(/^(.*?)\s*\(加碼回饋用戶\s*\$([\d,]+)\)/);if(m&&r[1]?.includes('回饋電信帳單'))card('insurance',m[1].replace(/^新增/,''),'帳單回饋 NT$ '+m[2],[r[1].replace(/^活動內容[:：]\s*/,''),'實際回饋時間依用戶帳單週期']);}
  }else if(/好速/.test(title)&&h.some(x=>/Mbps|Gbps|5G\s*\d/.test(x))&&v.some(r=>r[0]==='月租費'||r[0]==='總月租費')){
   const price=v.find(r=>/^(月租費|總月租費)$/.test(r[0]));
   const fiber=/全光速/.test(title),addon=/加掛/.test(h[0]);
   const family=fiber?(addon?'全光速加掛':'全光速成雙'):'一般好速成雙';
   for(let j=1;j<h.length;j++){
    if(!/Mbps|Gbps|[45]G\s*\d|WiFi/i.test(h[j])||!price[j]||h[j]===h[j-1])continue;
    const idx=[j];while(j+idx.length<h.length&&h[j+idx.length]===h[j])idx.push(j+idx.length);
    const lines=[],plan=h[j].match(/^([45]G)\s*(\d+)\s*\+\s*(.+)/);
    if(plan)lines.push('寬頻速率：'+plan[3]);
    if(/24\/36/.test(h[0])||/24\/36/.test(v[1][j]))lines.push('合約：24／36 個月');
    for(const r of v.slice(1)){
     if(r===price||r[0]===h[0])continue;
     let key=r[0].replace(/\s/g,'');
     if(key==='行動語音')key=r[1];
     if(key==='36M')key='36個月贈 '+r[2];
     if(/擇一/.test(key))key+='・'+r[1];
     if(!/^(行動上網|網內|網外|熱點|36|專案優惠|加值服務|憑寬頻帳單優惠|加贈5G)/.test(key))continue;
     let vals=[...new Set(idx.map(k=>r[k]).filter(Boolean))];
     if(!vals.length)continue;
     if(vals.length>1){skipped.push(h[j]+' 同一資費有多個'+key+'欄位，請核對後補入');continue;}
     lines.push(field(/數位頻道/.test(vals[0])?'其他服務':key,vals[0]));
    }
    if(/花蓮/.test(price[j]))skipped.push('區域限定月租另有期限，僅帶入一般月租，請另核對。');
    card('broadband',family+'｜'+(plan?plan[1]+' '+plan[2]:h[j]),price[j].split('花蓮')[0].trim()+'／月',lines);
   }
  }else if(/好速加掛自由選.*Mac/i.test(title)&&/MacBook|Mac mini/.test(h[0])&&v[1]?.some(x=>/\d+G/.test(x))){
   for(let i=2;i<v.length;i++)for(let j=1;j<v[i].length;j++)if(/^\$[\d,]+$/.test(v[i][j])&&v[1][j])card('broadband',h[0]+'｜'+v[1][j],v[i][j]+' 專案價',['好速加掛指定資費，綁約36個月','寬頻速率：'+v[i][0],'需符合申辦資格與供裝區']);
  }else if(/好速加掛/.test(title)&&h.some(x=>/月租費/.test(x))){
   const pi=h.findIndex(x=>/月租費/.test(x)),di=h.findIndex(x=>/傳輸量/.test(x)),vi=h.findIndex(x=>/^加值服務$/.test(x)),bi=h.findIndex(x=>/憑帳優惠/.test(x));
   for(const r of v.slice(1)){if(!r[pi]||!r.slice(0,pi).some(x=>/Mbps|Gbps|[135]\s*G|[35]00M/.test(x)))continue;const name=[...new Set(r.slice(0,pi).filter(Boolean))].join(' ');card('broadband',title+'｜'+name,r[pi]+'／月',['合約36個月',field('加贈5G傳輸量',r[di]),field('加值服務',r[vi]),field('新申辦帳單優惠',r[bi]),'限符合申辦資格與供裝區；其他指定贈品請向門市確認',...(/影音雙享組/.test(title)?(t.publicShapes||[]).filter(x=>/^\d+個月請你看/.test(x)).map(x=>'影音雙享組限新客：'+x):[])]);}
   if(/自由選/.test(title))for(const x of t.publicShapes||[]){const m=x.match(/^(【[^】]+】.*?)\s*專案價\s*(\$[\d,]+)/);if(m)card('broadband',m[1],m[2]+' 專案價',['指定'+title+'；家電好禮擇一','須符合申辦資格，綁約36個月']);}
  }else if(/好速加掛/.test(title)&&h[0]?.includes('單BB')){
   for(const r of v.slice(3)){
    if(!/^\d+/.test(r[0]))continue;
    const lines=[];
    for(let j=1;j<=5;j++){
     const tier=clean(t.rows[2][j].replace(/\uf024/g,'以下').replace(/\uf023/g,'以上'));
     if(r[j])lines.push(field(v[1][j]+'・'+tier,r[j].replace(/BB\s*AQ/g,'寬頻新申辦')));
    }
    card('broadband','一般好速加掛｜'+r[0],'依行動資費計價',[...lines,field('加贈5G傳輸量',r[6]),field('加碼服務',r[7])]);
   }
  }
 }
 cards=cards.filter((c,i)=>cards.findIndex(x=>x.section===c.section&&x.title===c.title&&x.headline===c.headline&&JSON.stringify(x.lines)===JSON.stringify(c.lines))===i);
 if(!cards.length)skipped.push('未辨識門號、好速、新復原者原生表格');
 return {draft:{schema:P.SCHEMA,month,start,end,offers,cards},skipped};
}
return {make};
});
