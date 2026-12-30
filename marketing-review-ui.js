(function(root){
'use strict';
const P=root.MarketingPublic,L=root.MarketingLocalStore,D=root.MarketingDM,$=id=>document.getElementById(id),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let draft=null,selected=new Set(),filter='purchase',ticket=0,saving=false;
const filters={purchase:P.TYPES.purchase,extra:'手機額外優惠',...P.SECTIONS};
const group=r=>r.type?r.type==='purchase'?'purchase':r.type==='tradein'?'tradein':'extra':r.section;
const entries=()=>draft?[...draft.offers,...draft.cards]:[];
const current=()=>entries().filter(r=>group(r)===filter&&JSON.stringify(r).toLowerCase().includes($('search').value.trim().toLowerCase()));
const field=(name,label,value,type='text')=>'<label class="field">'+label+'<input type="'+type+'" data-field="'+name+'" value="'+E(value??'')+'"></label>';
const area=(name,label,value)=>'<label class="field">'+label+'<textarea data-field="'+name+'">'+E(value)+'</textarea></label>';
const select=(name,label,v,opts)=>'<label class="field">'+label+'<select data-field="'+name+'">'+Object.entries(opts).map(([k,t])=>'<option value="'+E(k)+'" '+(k===v?'selected':'')+'>'+E(t)+'</option>').join('')+'</select></label>';
function coverage(rows){
 const counts={mobile:0,media:0,broadband:0,insurance:0,tradein:0,phone:0};
 for(const r of rows){if(r.type){counts[r.type==='tradein'?'tradein':'phone']++;continue;}
 const k=r.section==='mobile'&&(/影音多/.test(r.title)||r.lines.some(x=>/^方案：.*影音多/.test(x)))?'media':r.section;
 if(Object.hasOwn(counts,k))counts[k]++;
 }return counts;
}
const coverageLabels={mobile:'門號',media:'影音',broadband:'好速',insurance:'新復原者',tradein:'舊換新',phone:'其他手機優惠'};
function coverageText(c){return Object.entries(coverageLabels).map(([k,v])=>v+' '+c[k]).join('／');}
function buttons(){const yes=draft&&selected.size&&$('verify').checked;$('apply').disabled=!yes||saving;['export','dm'].forEach(z=>$(z).disabled=!yes);$('count').textContent=draft?'已辨識 '+draft.offers.length+' 筆手機折價規則、'+draft.cards.length+' 筆對客專案；已勾選 '+selected.size+' 筆。':'';const a=coverage(entries()),b=coverage(entries().filter(r=>selected.has(r.id)));$('coverage').textContent=draft?'已選／候選：'+Object.entries(coverageLabels).map(([k,v])=>v+' '+b[k]+'/'+a[k]).join('／'):'';}
function changed(){ $('verify').checked=false;buttons();$('result').textContent='';}
function render(){if(!draft)return;$('filters').innerHTML=Object.entries(filters).map(([k,v])=>'<button class="secondary" data-filter="'+k+'" aria-pressed="'+(filter===k)+'">'+E(v)+' · '+entries().filter(r=>group(r)===k).length+'</button>').join('');
 $('reviewList').innerHTML=current().map(r=>'<tr data-id="'+E(r.id)+'"><td><input type="checkbox" data-choose '+(selected.has(r.id)?'checked':'')+' aria-label="納入"></td>'+ (r.type?
  '<td>'+field('model','機款',r.model)+field('brand','品牌',r.brand)+'<div class="review-grid">'+field('ram','RAM GB',r.ram,'number')+field('capacity','容量 GB',r.capacity,'number')+'</div><small>'+E(P.TYPES[r.type]+'｜'+(r._sourceRow||''))+'</small></td><td>'+field('amount','折價金額',r.amount,'number')+'<small>'+E(r.start+'～'+r.end)+'</small></td><td>'+select('plan','適用資費類型',r.plan,{'5g':'指定5G','cbg':'5G CBG','any':'指定專案（資格另核）'})+'<div class="review-grid">'+field('min','月租最低',r.min,'number')+field('max','月租最高',r.max,'number')+'</div>'+field('rents','限定資費（逗號分隔）',r.rents.join(','))+field('terms','限定約期（逗號分隔）',r.terms.join(','))+'<label><input type="checkbox" data-field="exclude1399_48" '+(r.exclude1399_48?'checked':'')+'> 排除1399(48)</label></td><td>'+area('condition','對客資格',r.condition)+select('combo','已核對併用規則',r.combo,{'':'不得自動疊加','three':'舊換新＋回娘家/新朋友擇一＋升轉/4升5擇一','trade-loyalty':'舊換新＋老客戶','trade-upgrade':'舊換新＋升轉','home':'回娘家＋舊換新／老客戶'})+field('cap','組合總額上限（非額外折價）',r.cap,'number')+'</td>':
  '<td>'+field('title','對客專案',r.title)+'<small>'+E(r._sourceRow||'')+'</small></td><td>'+field('headline','對客主標',r.headline)+'</td><td colspan="2">'+area('lines','對客內容（每行一項）',r.lines.join('\n'))+'</td>')+'</tr>').join('')||'<tr><td colspan="5" class="empty">此篩選沒有資料。</td></tr>';buttons();}
function preview(){const rows=entries().filter(r=>selected.has(r.id));return P.validate({...draft,start:$('start').value,end:$('end').value,offers:rows.filter(r=>r.type),cards:rows.filter(r=>!r.type)});}
function stored(){const rows=L.readAll();$('stored').textContent=L.state()==='loading'?'正在讀取本機核對資料…':L.state()==='error'?'本機核對資料讀取失敗：'+L.error():rows.length?'此瀏覽器已有核對資料：'+rows.map(r=>r.month+'（'+(r.offers.length+r.cards.length)+'筆）').join('、'):'此瀏覽器尚無核對後資料。';}
function clear(){ticket++;draft=null;selected.clear();$('review').hidden=true;$('file').value='';$('candidateFile').value='';$('status').textContent='已清除本次原檔與草稿（已核對版本不受影響）。';$('reviewList').replaceChildren();$('issues').textContent='';$('verify').checked=false;}
$('file').onchange=async()=>{const file=$('file').files[0];if(!file)return;const t=++ticket;draft=null;selected.clear();$('review').hidden=true;$('status').textContent='在本機讀取簡報…';try{const parsed=await root.MarketingOfferLocalImport.parse(file,(a,b)=>{if(t===ticket)$('status').textContent='本機讀取 '+a+'／'+b+' 頁';});if(t!==ticket)return;const result=root.MarketingPublicExtract.make(parsed.catalog,parsed.serviceTables);draft=result.draft;$('month').value=draft.month;$('start').value=draft.start;$('end').value=draft.end;$('issues').textContent=[...parsed.issues,...result.skipped,'只讀原生文字；圖片式贈品與未能安全辨識之條件未納入，須核對原表。'].join('\n');$('status').textContent='已讀取 '+parsed.pages+' 頁。請逐類核對擷取結果；原始檔不會寫入儲存。';$('review').hidden=false;filter='purchase';$('search').value='';changed();render();}catch(e){if(t===ticket)$('status').textContent='未能讀取：'+e.message;}finally{if(t===ticket)$('file').value='';}};
function candidate(raw){
 if(!raw||raw.schema!=='marketing-candidate/v1'||raw.draft?.schema!=='marketing-draft-not-reviewed/v1')throw Error('請選擇尚待督導核對的行銷候選 JSON，不是正式交流檔。');
 const data=P.validate({...raw.draft,schema:P.SCHEMA});
 const source=new Map([...raw.draft.offers,...raw.draft.cards].map(r=>[r.id,r._sourceRow]));
 // Keep only short source-row labels in this local review view. preview() strips them before any save/export.
 for(const r of [...data.offers,...data.cards])if(typeof source.get(r.id)==='string')r._sourceRow=source.get(r.id).slice(0,120);
 return data;
}
$('candidateFile').onchange=async()=>{const f=$('candidateFile').files[0];if(!f)return;
 const t=++ticket;draft=null;selected.clear();$('review').hidden=true;$('status').textContent='在本機讀取候選資料…';
 try{if(f.size>2*1024*1024)throw Error('候選檔過大');const raw=JSON.parse(await f.text()),data=candidate(raw);if(t!==ticket)return;draft=data;
 $('month').value=draft.month;$('start').value=draft.start;$('end').value=draft.end;
 $('issues').textContent=[...(Array.isArray(raw.reviewNotes)?raw.reviewNotes:[]),...(Array.isArray(raw.skipped)?raw.skipped:[])].join('\n');$('issuesPanel').open=true;
 $('status').textContent='已載入 '+draft.month+' 候選資料，尚未更新。請核對各分類及未辨識項目。';
 $('review').hidden=false;filter='purchase';$('search').value='';changed();render();
 }catch(e){if(t===ticket)$('status').textContent='未能讀取候選資料：'+e.message;}finally{if(t===ticket)$('candidateFile').value='';}
};
$('allCategories').onclick=()=>{entries().forEach(r=>selected.add(r.id));changed();render();};
$('clear').onclick=clear;$('filters').onclick=e=>{const b=e.target.closest('[data-filter]');if(b){filter=b.dataset.filter;render();}};$('search').oninput=render;
$('reviewList').onchange=e=>{const tr=e.target.closest('tr[data-id]');if(!tr)return;const r=entries().find(x=>x.id===tr.dataset.id),el=e.target;if(el.hasAttribute('data-choose')){if(el.checked)selected.add(r.id);else selected.delete(r.id);}else if(el.dataset.field){const k=el.dataset.field;let v=el.value;if(el.type==='checkbox')v=el.checked;else if(el.type==='number')v=v===''?null:Number(v);else if(['terms','rents'].includes(k))v=v.split(/[,，/\s]+/).filter(Boolean).map(Number);else if(k==='lines')v=v.split('\n').map(x=>x.trim()).filter(Boolean);r[k]=v;}changed();};
$('all').onclick=()=>{current().forEach(r=>selected.add(r.id));changed();render();};$('none').onclick=()=>{current().forEach(r=>selected.delete(r.id));changed();render();};$('start').onchange=changed;$('end').onchange=changed;$('verify').onchange=buttons;
$('apply').onclick=async()=>{if(saving)return;saving=true;buttons();try{const c=preview();$('result').textContent='正在更新本機資料庫並讀回核對…';const existing=await L.refresh();if(!existing)throw Error(L.error()||'本機核對資料讀取失敗');const previous=existing.find(x=>x.month===c.month),actual=coverage([...c.offers,...c.cards]),available=coverage(entries()),prior=previous?coverage([...previous.offers,...previous.cards]):{};
 const missing=Object.keys(coverageLabels).filter(k=>!actual[k]&&(available[k]||prior[k]));
 if((previous||missing.length)&&!confirm((previous?'同一月份已有核對資料，本次將取代該月。\n':'')+'本次寫入：'+coverageText(actual)+(missing.length?'\n注意：'+missing.map(k=>coverageLabels[k]).join('、')+' 沒有選取資料，更新後會是空白分類。':'')+'\n確定更新？')){$('result').textContent='已取消，本機資料保持不變。';return;}await L.save(c);stored();$('result').textContent='已更新並讀回 '+c.month+'：手機優惠 '+c.offers.length+' 筆、對客專案 '+c.cards.length+' 筆。分類：'+coverageText(actual)+'。'+(P.active(c)?'本月已生效。':'將於 '+c.start+' 生效。');}catch(e){$('result').textContent='未完成更新：'+L.message(e)+'。本次核對內容仍可下載交流檔。';}finally{saving=false;buttons();}};
$('export').onclick=()=>{try{const c=preview();D.download(new Blob([JSON.stringify(c,null,2)],{type:'application/json'}),c.month+'_行銷核對交流檔.json');}catch(e){$('result').textContent=e.message;}};
$('backup').onclick=()=>{const c=L.readAll()[0];if(!c){$('status').textContent='尚無核對資料可下載。';return;}D.download(new Blob([JSON.stringify(c,null,2)],{type:'application/json'}),c.month+'_行銷核對交流檔.json');};
$('dm').onclick=async()=>{try{const c=preview(),groups=[c.offers.filter(x=>['purchase','tradein'].includes(x.type)),c.offers.filter(x=>!['purchase','tradein'].includes(x.type))];const featured=[...groups[0].filter(r=>r.type==='purchase').slice(0,3),...groups[0].filter(r=>r.type==='tradein').slice(0,3)];const cards=[[...new Set([...featured,...groups[0]])].slice(0,6).map(D.offerCard),[...new Set([...Object.keys(P.TYPES).flatMap(t=>groups[1].filter(r=>r.type===t).slice(0,1)),...groups[1]])].slice(0,6).map(D.offerCard)];if(!cards[0].length&&!cards[1].length)cards[0]=c.cards.slice(0,6);for(let i=0;i<cards.length;i++)if(cards[i].length)await D.make(cards[i],{title:i?'續約資格優惠｜重點摘要':'行銷優惠｜重點摘要',period:c.start+' ～ '+c.end,internal:true,name:c.month+'_內部重點DM_'+(i+1)+'.png'});$('result').textContent='已產生重點DM（每張最多6筆，完整資料仍在核對交流檔）。';}catch(e){$('result').textContent='未產生：'+e.message;}};
root.addEventListener('marketing:updated',stored);root.addEventListener('pagehide',clear);root.addEventListener('north12b:logout',clear);stored();
})(window);

