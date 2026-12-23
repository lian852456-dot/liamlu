const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('../renewal-feedback-analysis');
const xlsx=require('../assets/vendor/xlsx.full.min.js');
const stores=[{code:'DNB10440',name:'六張犁'},{code:'DNB10062',name:'酒泉'}];
const record=(cause,reason='其他',staff='測試員',trade='Y')=>({reason,plan:'測試原專案',note:'R2:'+JSON.stringify(['12:30','測試客','008','特惟用戶',trade,'保留原始內容',cause,staff])});
const batch=(store,date,rows)=>({store,date,version:1,rows});
const source={day:'2026-12-20',store:'',stores,batches:[
  batch('DNB10440','2026-12-18',[record('資費太高'),record('購機預算不足','購機預算')]),
  batch('DNB10062','2026-12-20',[record('網路與月租都需考慮')]),
  batch('DNB10062','2026-12-21',[record('不想續約')]),
  batch('DNB10062','2026-11-20',[record('不想續約')]),
]};
test('analysis limits month-to-selected-date and scope, keeps ambiguous reasons as other',()=>{
  let result=A.build(source,'2026-12-20');
  assert.equal(result.total,3);assert.equal(result.sheets.length,7);
  const reason=result.sheets.find(([name])=>name==='原因排名')[1];
  assert.deepEqual(reason.find(r=>r[0]==='月租或總費用').slice(1,4),[1,'33.3%',1]);
  assert.deepEqual(reason.find(r=>r[0]==='購機預算').slice(1,4),[1,'33.3%',0]);
  assert.deepEqual(reason.find(r=>r[0]==='其他').slice(1,4),[1,'33.3%',0]);
  const daily=result.sheets.find(([name])=>name==='每日回填')[1];
  assert.equal(daily.length,41);assert.match(daily[1][3],/非缺漏/);
  result=A.build({...source,store:'DNB10440'},'2026-12-20');
  assert.equal(result.total,2);assert.equal(result.scope,'六張犁');
  assert(!JSON.stringify(result).includes('酒泉'));
  assert(!JSON.stringify(result).includes('測試客'));
  assert(!JSON.stringify(result).includes('008'));
  assert(!JSON.stringify(result).includes('保留原始內容'));
});
test('export builds a genuine seven-sheet Excel workbook without customer identifiers',()=>{
  let written;
  const output=A.download(source,'2026-12-20',{utils:xlsx.utils,writeFile:(wb,name)=>{written={wb,name};}});
  assert.equal(output.total,3);
  assert.match(written.name,/\.xlsx$/);
  const bytes=xlsx.write(written.wb,{type:'buffer',bookType:'xlsx'});
  const read=xlsx.read(bytes,{type:'buffer'});
  assert.equal(read.SheetNames.length,7);
  assert(xlsx.utils.sheet_to_json(read.Sheets['原因排名'],{header:1}).some(r=>r[0]==='月租或總費用'&&r[1]===1));
  assert(!JSON.stringify(read.Sheets).includes('測試客'));
  assert.throws(()=>A.build({...source,localOnly:true},'2026-12-20'),/SOURCE_INVALID/);
});
