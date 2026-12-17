(function(root){
  'use strict';
  const C=root.North12OfficerCore,T=root.North12Trends;
  const reasons=['月租或總費用','購機預算','用量或網路需求','機型／庫存不符','續約資格或合約限制','需考慮／等家人決定','暫無續約意願','已考慮其他業者','其他'];
  const $=id=>document.getElementById(id);
  const option=(value,label=value)=>new Option(label,value);
  const blank=()=>({plan:'',reason:'',note:''});
  const limit=120;

  function exportCsv(date, storeName, records) {
    const totals=new Map();
    for(const row of records)totals.set(row.reason,(totals.get(row.reason)||0)+1);
    const lines=[['日期','門市','序號','原專案','未締結原因','補充說明'],
      ...records.map((row,i)=>[date,storeName,i+1,row.plan,row.reason,row.note]),
      [],['未締結原因','件數'],...totals];
    const cell=value=>{
      const raw=String(value??'');
      const safe=/^\s*[=+@-]/.test(raw)?"'"+raw:raw;
      return '"'+safe.replace(/"/g,'""')+'"';
    };
    const blob=new Blob(['\uFEFF'+lines.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='未締結原因_'+storeName+'_'+date+'.csv';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function mount({send,valid,change}){
    if(!$('renewalFeedback')||!valid())return null;
    const store=$('feedbackStore'),date=$('feedbackDate'),editor=$('feedbackEditor'),status=$('feedbackStatus');
    let response=null, entries=[], dirty=false, busy=false, active=null, reportHistory=new Map();
    const say=text=>{status.textContent=text;};
    store.replaceChildren(option('','我的門市'));
    date.value=date.max=T.taipeiDay();
    $('renewalFeedback').hidden=false;
    $('feedbackLink').hidden=false;

    function render(){
      const container=$('feedbackRows');
      container.replaceChildren();
      editor.hidden=!active;
      const record=active&&reportHistory.get(T.first(response.day)+'北一二B')?.records
        .find(r=>r.store===response.store&&r.date===response.day);
      $('feedbackReference').textContent=record?'所選日正式 RT 未締結 '+(record.rt_d-record.rt_n)+' 人次。可依需要回填。':'';
      for(const [i,row] of entries.entries()){
        const field=document.createElement('div');field.className='feedback-row';
        const label=(caption,input,key)=>{
          const el=document.createElement('label');el.append(caption,input);
          input.value=row[key];input.disabled=busy;
          input.oninput=()=>{row[key]=input.value;dirty=true;buttons();};
          field.append(el);
        };
        const plan=document.createElement('input');plan.type='text';plan.maxLength=500;plan.setAttribute('list','feedbackPlans');
        const reason=document.createElement('select');reason.replaceChildren(option('','請選擇'),...reasons.map(r=>option(r)));
        const note=document.createElement('input');note.type='text';note.maxLength=180;
        label((i+1)+'．原專案（可留空）',plan,'plan');
        label('未締結原因',reason,'reason');
        label('補充說明（選填）',note,'note');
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
      $('feedbackExport').disabled=busy||dirty||!active?.rows.length;
    }
    function accept(value,previous,day){
      response=value;
      const selected=value.store||(!previous?value.home:'');
      store.replaceChildren(...(value.supervisor?[option('*','全區（檢視）')]:[]),...value.stores.map(s=>option(s.code,s.name)));
      store.value=selected||'*';
      date.value=day;
      active=value.store?value.batches.find(b=>b.store===value.store&&b.date===day)||{rows:[],version:0}:null;
      entries=active?active.rows.map(r=>({...r})):[];
      dirty=false;
      const total=value.batches.filter(b=>b.date===day).reduce((sum,b)=>sum+b.rows.length,0);
      say(active?(active.rows.length?'已讀取 '+active.rows.length+' 筆回填。':'這一天尚無回填。'):('已讀取全區這一天 '+total+' 筆回填。請選門市查看明細。'));
      render();change();
    }
    async function load(){
      if(busy||!valid()||!date.value||!date.validity.valid)return;
      if(dirty&&!root.confirm('目前有未儲存的回填。確定改讀所選日期或門市？')){
        store.value=response?.store||'*';date.value=response?.day||T.taipeiDay();return;
      }
      const requested=store.value,day=date.value;busy=true;render();say('正在讀取回填…');
      try{
        const value=await send('read',{store:requested,day});
        if(valid())accept(value,requested,day);
      }catch{
        if(valid()){
          store.value=response?(response.store||'*'):'';
          date.value=response?.day||day;
          say('目前無法讀取雲端回填。請確認登入及連線後按「讀取回填」。');
        }
      }finally{busy=false;if(valid())render();}
    }
    async function save(){
      if(busy||!active||!dirty||!valid())return;
      const rows=entries.map(row=>({plan:row.plan.trim(),reason:row.reason,note:row.note.trim()}));
      const incomplete=rows.findIndex(row=>!row.reason||row.reason==='其他'&&!row.note);
      if(incomplete>=0){say('請確認第 '+(incomplete+1)+' 筆原因。選「其他」時請補充說明。');return;}
      if(!rows.length&&!root.confirm('確定清空這家門市當天的回填？'))return;
      const code=response.store,day=response.day;busy=true;render();say('正在儲存回填…');
      try{
        const value=await send('save',{store:code,day,version:active.version,rows});
        if(valid()){accept(value,code,day);say('雲端已儲存 '+rows.length+' 筆回填。');}
      }catch(error){
        if(valid())say(error.message==='RENEWAL_VERSION_CONFLICT'
          ?'另一裝置已更新這一天的回填。目前輸入仍保留。請先留存，再讀取最新資料。'
          :error.message==='RENEWAL_LOGIN_EXPIRED'?'回填登入已到期。請先留存目前輸入，再重新登入後儲存。'
          :'雲端儲存尚未確認。目前輸入仍保留，可以重試。');
      }finally{busy=false;if(valid())render();}
    }
    $('feedbackLoad').onclick=load;
    $('feedbackSave').onclick=save;
    store.onchange=load;date.onchange=load;
    $('feedbackAdd').onclick=()=>{entries.push(blank());dirty=true;render();$('feedbackRows').lastElementChild.querySelector('input').focus();};
    $('feedbackExport').onclick=()=>{
      if(valid()&&!dirty&&active?.rows.length)exportCsv(response.day,response.stores.find(s=>s.code===response.store).name,active.rows);
    };
    void load();
    return {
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
