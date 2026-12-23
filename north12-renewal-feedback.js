(function(root){
  'use strict';
  const C=root.North12OfficerCore,T=root.North12Trends;
  const reasons=['月租或總費用','購機預算','用量或網路需求','機型／庫存不符','續約資格或合約限制','需考慮／等家人決定','暫無續約意願','已考慮其他業者','其他'];
  const $=id=>document.getElementById(id);
  const option=(value,label=value)=>new Option(label,value);
  const keys=['time','surname','tail','type','trade','offer','cause','staff'];
  const headers=['項次','接待日期','時間','用戶姓氏','末3碼','符合資格類型','舊機回收','推薦內容','未成交主因','服務同仁'];
  const blank=()=>Object.fromEntries([...keys,'plan'].map(k=>[k,'']));
  const limit=120;
  const mmdd=day=>day.slice(5).replace('-','');
  const family='需與家人討論';
  // Keep the original plan and reason for TOP 5. The v1 API accepts a 180-character note.
  function unpack(row){
    if(row.note.startsWith('R2:')){
      try{
        const data=JSON.parse(row.note.slice(3));
        if(Array.isArray(data)&&data.length===keys.length&&data.every(v=>typeof v==='string'))
          return {plan:row.plan,...Object.fromEntries(keys.map((k,i)=>[k,data[i]]))};
      }catch{} // Free text from an earlier version.
    }
    return {...row,legacy:true};
  }
  function pack(row){
    if(row.legacy)return {plan:row.plan.trim(),reason:row.reason,note:row.note.trim()};
    const cause=row.cause.trim();
    return {plan:row.plan.trim(),reason:cause===family?reasons[5]:reasons.includes(cause)?cause:'其他',
      note:'R2:'+JSON.stringify(keys.map(k=>row[k].trim()))};
  }
  function exportCsv(date, storeName, records, draft=false) {
    const lines=[headers,...records.map((record,i)=>{
      const row=unpack(record);
      const fields=row.legacy?['','','','','','', [row.reason,row.note].filter(Boolean).join('／'),'']:keys.map(k=>row[k]);
      return [i+1,mmdd(date),...fields];
    })];
    const cell=value=>{
      const raw=String(value??'');
      const safe=/^\s*[=+@-]/.test(raw)?"'"+raw:raw;
      return '"'+safe.replace(/"/g,'""')+'"';
    };
    const blob=new Blob(['\uFEFF'+lines.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=(draft?'未上傳草稿_':'')+'未締結原因_'+storeName+'_'+date+'.csv';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function mount({send,valid,change,requireVerifiedScope=false}){
    if(!$('renewalFeedback')||!valid())return null;
    const store=$('feedbackStore'),date=$('feedbackDate'),editor=$('feedbackEditor'),status=$('feedbackStatus');
    let response=null, entries=[], dirty=false, busy=false, active=null, reportHistory=new Map();
    let snapshot=null;
    const analysis=$('feedbackAnalysis');
    const say=text=>{status.textContent=text;};
    store.replaceChildren(option('','我的門市'));
    date.value=date.max=T.taipeiDay();
    $('renewalFeedback').hidden=false;
    if($('feedbackLink'))$('feedbackLink').hidden=false;

    $('feedbackReasons').replaceChildren(...[family,...reasons].map(v=>option(v)));
    $('feedbackPick').onclick=()=>{store.focus();try{store.showPicker?.();}catch{}};
    function render(){
      const container=$('feedbackRows');
      container.replaceChildren();
      editor.hidden=!active;
      $('feedbackPick').hidden=busy||!response||!!active;
      const record=active&&reportHistory.get(T.first(response.day)+'北一二B')?.records
        .find(r=>r.store===response.store&&r.date===response.day);
      $('feedbackReference').textContent=record?'所選日正式 RT 未締結 '+(record.rt_d-record.rt_n)+' 人次。可依需要回填。':'';
      for(const [i,row] of entries.entries()){
        const field=document.createElement('div');field.className='feedback-row';
        const label=(caption,input,key)=>{
          const el=document.createElement('label');input.setAttribute('aria-label',caption);el.append(caption,input);
          input.value=row[key];input.disabled=busy;
          input.oninput=()=>{row[key]=input.value.replace(/[\r\n\t]+/g,' ');dirty=true;buttons();};
          field.append(el);
        };
        const input=(caption,key,placeholder,maxLength,type='text')=>{
          const el=document.createElement('input');
          Object.assign(el,{type,placeholder,maxLength,autocomplete:'off'});
          label(caption,el,key);
          return el;
        };
        const title=document.createElement('strong');
        title.textContent='項次 '+(i+1)+'　接待日期 '+mmdd(response.day)+(row.legacy?'　舊版紀錄':'');
        field.append(title);
        if(row.legacy){
          input('原專案','plan','',500).setAttribute('list','feedbackPlans');
          const select=document.createElement('select');
          select.replaceChildren(...reasons.map(r=>option(r)));
          label('未成交主因',select,'reason');
          input('補充說明','note','',180);
        }else{
          input('時間','time','',5,'time');
          input('用戶姓氏','surname','例：陳S',3);
          input('末3碼','tail','例：008',3).inputMode='numeric';
          input('符合資格類型','type','例：特惟用戶',24);
          const trade=document.createElement('select');
          trade.replaceChildren(option('','請選擇'),option('Y'),option('N'));
          label('舊機回收',trade,'trade');
          const offer=document.createElement('textarea');
          offer.rows=2;offer.maxLength=145;offer.placeholder='活動、機型、回收金額與加碼優惠';
          label('推薦內容',offer,'offer');
          offer.parentElement.className='offer';
          input('未成交主因','cause',family,40).setAttribute('list','feedbackReasons');
          input('服務同仁','staff','同仁姓名',20);
          input('原專案（選填，供 TOP 5 比對）','plan','選擇或輸入原專案',500).setAttribute('list','feedbackPlans');
        }
        const remove=document.createElement('button');remove.type='button';remove.textContent='移除';
        remove.disabled=busy;
        remove.onclick=()=>{entries.splice(i,1);dirty=true;render();};
        field.append(remove);container.append(field);
      }
      buttons();
    }
    function buttons(){
      store.disabled=busy;date.disabled=busy;$('feedbackLoad').disabled=busy;
      $('feedbackAdd').disabled=busy||!active||entries.length>=limit;
      $('feedbackSave').disabled=busy||!active||!dirty;
      $('feedbackSave').textContent=active?.draft?'讀取雲端並合併草稿':'儲存回填';
      $('feedbackExport').disabled=busy||!(dirty?entries.length:active?.rows.length);
      $('feedbackExport').textContent=dirty?'匯出草稿 CSV':'一鍵匯出 CSV';
      if(analysis)analysis.disabled=busy||dirty||!response||response.localOnly||
        !response.batches.some(b=>b.date<=response.day&&b.rows.length);

    }
    function accept(value,previous,day){
      response=value;
      const selected=value.store||(!previous?value.home:'');
      store.replaceChildren(...(value.supervisor?[option('*','全區（檢視）')]:[]),...value.stores.map(s=>option(s.code,s.name)));
      store.value=selected||'*';
      date.value=day;
      active=value.store?value.batches.find(b=>b.store===value.store&&b.date===day)||{rows:[],version:0}:null;
      entries=active?active.rows.map(unpack):[];
      dirty=false;
      const total=value.batches.filter(b=>b.date===day).reduce((sum,b)=>sum+b.rows.length,0);
      say(active?(active.rows.length?'已讀取 '+active.rows.length+' 筆回填。':'這一天尚無回填。'):('已讀取全區這一天 '+total+' 筆回填。全區僅供檢視，請先選擇單一門市。'));
      render();
      try{change();}catch{say(status.textContent+'　分析圖表未能同步，仍可回填。');}
    }
    // The verified read already contains the permitted stores for the month.
    // Reuse it on selection. Never derive a store from the unverified report filters.
    function project(source,code,day){
      if(!code)return source;
      if(code==='*'&&source.supervisor&&!source.store)return {...source,day};
      if(!source.stores.some(s=>s.code===code)||source.store&&source.store!==code)throw Error('B_AUTH_DENIED');
      return {...source,day,store:code,batches:source.batches.filter(b=>b.store===code)};
    }
    // Local labels never authorize a cloud read or save. Recheck server scope before merging.
    function openDraft(code,day,reason){
      const core=root.ReadonlyDashboardCore;
      if(!response){
        if(requireVerifiedScope)return false;
        const home=core?.storeId(root.frameElement?.dataset?.feedbackHome||'');
        const stores=(core?.STORES||[]).filter(s=>!home||s.id===home).map(s=>({code:s.id,name:s.short}));
        if(!stores.length)return false;
        code=home||'';
        response={localOnly:true,stores,batches:[],day,store:code};
        store.replaceChildren(...(home?[]:[option('','請選擇門市')]),...stores.map(s=>option(s.code,s.name)));
      }
      if(code&&!response.stores.some(s=>s.code===code))return false;
      response={...response,day,store:code,batches:[]};
      store.value=code;date.value=day;
      active=code?{rows:[],draft:true}:null;entries=[];dirty=false;
      say(reason+(code?'按「新增一筆」填寫草稿。':'請選門市填寫草稿。')+'尚未上傳，離開前請先匯出。');
      render();return true;
    }
    function readError(error){
      if(error?.message==='B_AUTH_DENIED')return '回填驗證未通過（AUTH）。';
      if(error?.message==='B_TIMEOUT')return '回填讀取逾時。';
      if(error?.message==='B_NETWORK_UNAVAILABLE')return '無法連線至回填服務。';
      return '雲端回填讀取失敗。';
    }
    async function load(selecting=false){
      if(busy||!valid())return;
      const requested=store.value,day=date.value;
      const same=response&&requested===(response.store||'*')&&day===response.day;
      const restore=()=>{store.value=response?(response.store||(response.localOnly?'':'*')):'';date.value=response?.day||T.taipeiDay();};
      if(!day||!date.validity.valid){restore();say('請選擇有效的接待日期。');return;}
      const draft=same&&active?.draft&&dirty?entries:null;
      if(dirty&&!draft&&!root.confirm('尚有未儲存的回填。確定放棄輸入並重新讀取？')){
        restore();return;
      }
      if(selecting&&response?.localOnly){
        openDraft(requested,day,'雲端尚未連線。');return;
      }
      if(selecting&&snapshot&&snapshot.day.slice(0,7)===day.slice(0,7)&&
         (!snapshot.store||snapshot.store===requested)){
        accept(project(snapshot,requested,day),requested,day);
        return;
      }
      busy=true;render();say('正在讀取回填…');
      try{
        const scope=response?.localOnly?'':response?.supervisor?'*':requested;
        const value=await send('read',{store:scope,day});
        if(!valid())return;
        if(value.day!==day||!Array.isArray(value.stores)||!Array.isArray(value.batches))throw Error('B_RESPONSE_INVALID');
        const view=project(value,requested,day);
        if(draft&&(!view.store||view.store!==requested))throw Error('B_AUTH_DENIED');
        snapshot=value;
        accept(view,requested,day);
        if(draft){
          entries.push(...draft);dirty=true;
          say('已讀取雲端 '+active.rows.length+' 筆，另附草稿 '+draft.length+' 筆。請核對後按「儲存回填」。');
        }
      }catch(error){
        if(!valid())return;
        const reason=readError(error);
        if(same&&active){
          say(reason+(active.draft?'草稿尚未上傳，請先匯出留存。':'已保留目前內容。'));
        }else if(!openDraft(requested,day,reason)){
          restore();say(reason+'請按「讀取回填」重試。');
        }
      }finally{busy=false;if(valid())render();}
    }
    async function save(){
      if(busy||!active||!dirty||!valid())return;
      if(active.draft)return load();
      if(entries.length>limit)return say('合併後超過 120 筆，請先核對重複紀錄。');
      const rows=entries.map(pack);
      for(const [i,row] of entries.entries()){
        const fail=msg=>say('第 '+(i+1)+' 筆：'+msg);
        if(!row.legacy){
          const missing=keys.findIndex(k=>!row[k].trim());
          if(missing>=0)return fail('請填寫'+headers[missing+2]+'。');
          if(!/^\d{3}$/.test(row.tail))return fail('末3碼限三位數字。');
          if(!/^[\p{Script=Han}]{1,2}[a-zA-Z]?$|^[a-zA-Z]{1,3}$/u.test(row.surname.trim()))return fail('請只填姓氏或簡稱，例如陳S。');
          if(rows[i].note.length>180)return fail('請將內容縮短 '+(rows[i].note.length-180)+' 字。');
        }else if(row.reason==='其他'&&!rows[i].note)return fail('請補充說明。');
        if([rows[i].plan,rows[i].note].some(v=>/09\d{8}/.test(v.replace(/[\s-]/g,''))))return fail('請移除完整門號。');
      }
      if(JSON.stringify(rows).length>45000)return say('當日資料超過容量，請縮短內容。');
      if(!rows.length&&!root.confirm('確定清空這家門市當天的回填？'))return;
      const code=response.store,day=response.day;busy=true;render();say('正在儲存回填…');
      try{
        const value=await send('save',{store:code,day,version:active.version,rows});
        if(valid()){
          const saved=value.batches.find(b=>b.store===code&&b.date===day);
          if(value.store!==code||value.day!==day||!saved||saved.rows.length!==rows.length||rows.some((row,i)=>['plan','note','reason'].some(k=>row[k]!==saved.rows[i][k])))throw Error('B_RESPONSE_INVALID');
          if(snapshot&&!snapshot.store&&snapshot.day.slice(0,7)===day.slice(0,7)){
            snapshot={...snapshot,batches:[...snapshot.batches.filter(b=>b.store!==code),...value.batches]};
          }else snapshot=value;
          accept(value,code,day);say('雲端已儲存 '+rows.length+' 筆回填。');}
      }catch(error){
        if(valid())say(error.message==='RENEWAL_VERSION_CONFLICT'
          ?'另一裝置已更新這一天的回填。目前輸入仍保留。請先留存，再讀取最新資料。'
          :error.message==='RENEWAL_LOGIN_EXPIRED'?'回填登入已到期。請先留存目前輸入，再重新登入後儲存。'
          :'雲端儲存尚未確認。目前輸入仍保留，可以重試。');
      }finally{busy=false;if(valid())render();}
    }
    $('feedbackLoad').onclick=()=>load();
    $('feedbackSave').onclick=save;
    store.onchange=date.onchange=()=>load(true);
    $('feedbackAdd').onclick=()=>{entries.push(blank());dirty=true;render();$('feedbackRows').lastElementChild.querySelector('input').focus();};
    $('feedbackExport').onclick=()=>{
      if(!valid()||busy||!active)return;
      const data=dirty?entries.map(pack):active.rows;
      if(data.length)exportCsv(response.day,response.stores.find(s=>s.code===response.store).name,data,dirty);
    };
    if(analysis)analysis.onclick=()=>{
      if(!valid()||busy||dirty||!response||response.localOnly)return;
      try{
        const result=root.RenewalFeedbackAnalysis.download(response,response.day,root.XLSX);
        say('已匯出 '+result.scope+' '+result.start+'～'+result.end+' 共 '+result.total+' 筆已儲存回填的分析。');
      }catch{say('分析匯出失敗，請重新讀取回填後重試。');}
    };
    // Opening the report alone must not read feedback or replace an existing draft.
    const begin=()=>{if(!response)return load();};
    if($('feedbackLink'))$('feedbackLink').onclick=begin;
    store.onfocus=begin;
    say('按「讀取回填」取得可用門市與當日紀錄。');
    render();
    return {
      hasDraft:()=>dirty,
      destroy(){
        response=null;snapshot=null;entries=[];active=null;dirty=false;
        $('renewalFeedback').hidden=true;
        $('feedbackRows').replaceChildren();
        for(const id of ['feedbackLoad','feedbackSave','feedbackAdd','feedbackExport','feedbackAnalysis','feedbackLink','feedbackPick']){
          const element=$(id);if(element)element.onclick=null;
        }
        store.onchange=store.onfocus=date.onchange=null;
      },
      rows(model){
        if(!valid()||!response)return [];
        return response.batches.filter(b=>b.date>=model.month&&b.date<=model.end&&
          (b.store===model.scope||model.scope==='北一二B'||model.scope===T.ALL)).flatMap(b=>b.rows);
      },
      report(model,history){
        if(reportHistory===history&&store.dataset.reportScope===model.scope&&store.dataset.reportMonth===model.month)return;
        reportHistory=history;store.dataset.reportScope=model.scope;store.dataset.reportMonth=model.month;
        const part=history.get(model.month+'北一二B');
        const plans=T.unique((part?.plans||[]).filter(r=>r.plan!=='方案描述未提供').map(r=>r.plan)).sort((a,b)=>a.localeCompare(b,'zh-TW'));
        $('feedbackPlans').replaceChildren(...plans.map(plan=>option(plan)));
        if(!dirty)render();
      }
    };
  }
  root.North12RenewalFeedback={mount};
})(globalThis);
