const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function setup(){
  const source=fs.readFileSync('gas/Code.gs','utf8');
  const code=source.slice(source.indexOf('const RENEWAL_FEEDBACK_SHEET_'),source.indexOf('// Bound request bodies'));
  const cells=[];
  let exists=false;
  const sheet={
    getRange(row,col,numRows=1,numCols=1){
      return {
        getValues:()=>Array.from({length:numRows},(_,i)=>cells[row+i-1]?.slice(col-1,col-1+numCols)||[]),
        setValues(values){values.forEach((r,i)=>{cells[row+i-1]??=[];r.forEach((v,j)=>cells[row+i-1][col+j-1]=v);});},
        setNumberFormat(){},
        createTextFinder(regex){
          return {useRegularExpression:()=>({findAll:()=>cells.flatMap((r,i)=>new RegExp(regex).test(r[0])?[{getRow:()=>i+1}]:[])})};
        },
      };
    },
    getLastRow:()=>cells.length,
    getMaxRows:()=>1000,
  };
  const stores=[['DNB10440','六張犁'],['DNB10062','酒泉']];
  const context=vm.createContext({
    SPREADSHEET_ID:'synthetic',Utilities:{formatDate:()=> '2026-12-17'},
    SpreadsheetApp:{openById:()=>({getSheetByName:()=>exists?sheet:null,insertSheet:()=>{exists=true;return sheet;}})},
    ReadonlyDashboardCore:{STORES:stores.map(([id,short])=>({id,short}))},
    privateDashboardBShape_:(obj,keys)=>assert.deepEqual(Object.keys(obj).sort(),[...keys].sort()),
    privateDashboardBInt_:(n,min)=>assert(Number.isSafeInteger(n)&&n>=min),
  });
  vm.runInContext(code,context);
  return (mode,viewer,data)=>JSON.parse(JSON.stringify(context.renewalFeedbackOperation_({
    action:'employee_renewal_feedback_'+mode,day:'2026-12-17',store:'',...data,
  },viewer)));
}

test('store feedback is optional, isolated by verified store, and available to supervisor',()=>{
  const act=setup(),store={store:'六張犁',supervisor:false},other={store:'酒泉',supervisor:false},lead={supervisor:true};
  assert.deepEqual(act('read',store).batches,[]);
  const rows=[{plan:'5G 1399',reason:'月租或總費用',note:''}];
  assert.throws(()=>act('save',other,{store:'DNB10440',rows,version:0}),/B_ELIGIBILITY_DENIED/);
  const saved=act('save',store,{rows,version:0});
  assert.deepEqual(saved.batches[0].rows,rows);
  assert.equal(saved.batches[0].version,1);
  assert.deepEqual(act('read',other).batches,[]);
  assert.equal(act('read',lead,{store:'*'}).batches.length,1);
  assert.throws(()=>act('read',store,{store:'*'}),/B_ELIGIBILITY_DENIED/);
  assert.equal(act('save',store,{rows,version:0}).batches[0].version,1);
  assert.throws(()=>act('save',store,{rows:[],version:0}),/RENEWAL_VERSION_CONFLICT/);
  assert.equal(act('save',store,{rows:[],version:1}).batches[0].version,2);
  assert.deepEqual(act('read',store).batches[0].rows,[]);
  assert.throws(()=>act('save',store,{rows:[{...rows[0],note:'0912-345-678'}],version:2}),/B_REQUEST_INVALID/);
});

test('single-store register saves and reloads the ten-column CSV with leading zeroes',async()=>{
  const act=setup(),viewer={supervisor:true},store='DNB10440';
  const old={plan:'4G',reason:'購機預算',note:'考慮中'};
  act('save',viewer,{store,version:0,rows:[old]});
  class Element{
    children=[];value='';validity={valid:true};
    append(...items){this.children.push(...items);items.filter(x=>typeof x==='object').forEach(x=>x.parentElement=this);}
    replaceChildren(...items){this.children=items;}
    get lastElementChild(){return this.children.at(-1);}
    querySelector(){return this;}
    focus(){} setAttribute(){} click(){}
  }
  const elements={},get=id=>elements[id]??=new Element();
  let blob;
  const ctx=vm.createContext({
    document:{getElementById:get,createElement:()=>new Element()},Option:Element,
    North12Trends:{taipeiDay:()=> '2026-12-17',first:()=>''},
    URL:{createObjectURL:b=>{blob=b;}},Blob,setTimeout:()=>{},
  });
  vm.runInContext(fs.readFileSync('north12-renewal-feedback.js','utf8'),ctx);
  let offline=false,reads=0;
  ctx.North12RenewalFeedback.mount({valid:()=>true,change:()=>{},send:(mode,data)=>{
    if(mode==='read')reads++;
    if(offline)throw Error('B_NETWORK_UNAVAILABLE');
    return act(mode,viewer,data);
  }});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(get('feedbackEditor').hidden,true);
  offline=true;
  for(const code of ['DNB10440','DNB10062','*']){
    get('feedbackStore').value=code;
    await get('feedbackStore').onchange();
    assert.equal(get('feedbackEditor').hidden,code==='*');
    assert.equal(get('feedbackAdd').disabled,code==='*');
    assert.equal(get('feedbackStore').value,code);
  }
  assert.equal(reads,1);
  offline=false;
  get('feedbackStore').value=store;
  await get('feedbackStore').onchange();
  assert.equal(get('feedbackEditor').hidden,false);
  get('feedbackAdd').onclick();
  const inputs=()=>get('feedbackRows').lastElementChild.children.slice(1,-1).map(el=>el.lastElementChild);
  const values=['12:54','陳S','008','特惟用戶','Y','雙12舊換新,加碼2000','需與家人討論','測試員',''];
  inputs().forEach((el,i)=>{el.value=values[i];el.oninput();});
  await get('feedbackSave').onclick();
  assert.match(get('feedbackStatus').textContent,/雲端已儲存/);
  await get('feedbackLoad').onclick();
  assert.deepEqual(inputs().map(el=>el.value),values);
  assert.deepEqual(act('read',viewer,{store}).batches[0].rows[0],old);
  get('feedbackExport').onclick();
  const lines=(await blob.text()).split('\r\n');
  assert.equal(lines[0],'"項次","接待日期","時間","用戶姓氏","末3碼","符合資格類型","舊機回收","推薦內容","未成交主因","服務同仁"');
  assert.equal(lines[2],'"2","1217","12:54","陳S","008","特惟用戶","Y","雙12舊換新,加碼2000","需與家人討論","測試員"');

  offline=true;
  get('feedbackDate').value='2026-11-17';
  await get('feedbackDate').onchange();
  assert.equal(get('feedbackAdd').disabled,false);
  get('feedbackAdd').onclick();
  inputs().forEach((el,i)=>{el.value=values[i];el.oninput();});
  await get('feedbackSave').onclick();
  assert.deepEqual(inputs().map(el=>el.value),values);
  offline=false;
  act('save',viewer,{store,day:'2026-11-17',version:0,rows:[old]});
  await get('feedbackSave').onclick();
  assert.equal(get('feedbackRows').children.length,2);
  assert.equal(act('read',viewer,{store,day:'2026-11-17'}).batches[0].rows.length,1);
  await get('feedbackSave').onclick();
  assert.match(get('feedbackStatus').textContent,/雲端已儲存 2/);
});
