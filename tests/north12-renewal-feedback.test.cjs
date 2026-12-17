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
