const test=require('node:test'),assert=require('node:assert/strict'),V=require('../department-score-version.js');
test('保存版本明確區分初版、Final與無來源，缺月非0分，跨年月份正確',()=>{
 assert.equal(V.sourceVersionLabel('Y2610品管課主管管理月報-final公告版.xlsx'),'Final');
 assert.equal(V.sourceVersionLabel('Y2611品管課店務管理月報-初版.xlsx'),'初版');
 assert.equal(V.sourceVersionLabel('Y2612.xlsx'),'版本待核');
 assert.equal(V.sourceVersionLabel('初版 Final.xlsx'),'版本待核');
 const slots=[{month:{monthKey:'2026-10'},active:{sourceName:'Final.xlsx'}},{month:{monthKey:'2026-11'},active:{sourceName:'初版.xlsx'}}];
 assert.deepEqual(V.recentSourceVersions(slots,'2026-12').map(x=>[x.monthKey,x.label]),[['2026-10','Final'],['2026-11','初版'],['2026-12','未上傳']]);
 assert.deepEqual(V.recentSourceVersions(slots,'2027-01').map(x=>x.monthKey),['2026-11','2026-12','2027-01']);
});
const C=require('../department-scores-core.js'),F=require('./helpers/department-scores-synthetic.cjs'),X=require('../assets/vendor/xlsx.full.min.js');
function fixture(month,heading,serviceMonth=month){
 const total=F.sheet({month}),map=C.mapping(total),day=new Date(Date.UTC(2026,month,0)).getUTCDate();
 for(const group of ['帳務','人事','門市庫存']){const metric=map.metrics.find(m=>m.group.includes(group)&&m.kind==='total');total[metric.column+'5']={t:'s',v:`截至${month}/${day}`};}
 const csmo=map.metrics.find(m=>m.header.includes('CSMO'));total[csmo.column+'5']={t:'s',v:month+'月'};
 return {SheetNames:['店務管理月報 疏失總表','MAIL','服務查核'],Sheets:{'店務管理月報 疏失總表':total,MAIL:X.utils.aoa_to_sheet([['區域','主管','轄下店數','店務缺失總數',heading,'排名']]),'服務查核':X.utils.aoa_to_sheet([['直營',null,'轄下店數',serviceMonth+'月平反後分數']])}};
}
test('10月前月MAIL殘留與11月多0僅在原檔、主總表月末、CSMO與服務月份一致時恢復，不改原表',()=>{
 const cases=[[10,'Y2609初版店務管理指標成績','Y2610品管課主管管理月報-final公告版.xlsx'],[11,'Y26011初版店務管理指標成績','Y2611品管課店務管理月報-初版.xlsx']];
 for(const [m,heading,sourceName] of cases){
   const w=fixture(m,heading),initial=w.Sheets.MAIL.E1.v;
   assert.throws(()=>C.parseWorkbook(w),/MAIL/);
   const p=V.parseUpload(C,w,{sourceName});assert.equal(p.months[0].monthKey,'2026-'+m);assert.equal(p.months[0].records.length,9);assert.match(p.months[0].warnings.at(-1),/MAIL 成績表頭/);assert.equal(w.Sheets.MAIL.E1.v,initial);
   assert.throws(()=>V.parseUpload(C,fixture(m,heading,m===10?11:10),{sourceName}),/MAIL/);
   const wrong=fixture(m,heading);const main=wrong.Sheets['店務管理月報 疏失總表'];const key=Object.keys(main).find(k=>/截至/.test(main[k]?.v??''));main[key].v='截至9/30';assert.throws(()=>V.parseUpload(C,wrong,{sourceName}),/MAIL/);
   assert.throws(()=>V.parseUpload(C,w,{sourceName:'Y2612品管課店務管理月報-初版.xlsx'}),/MAIL/);
 }
 assert.throws(()=>V.parseUpload(C,fixture(11,'不明的成績表'),{sourceName:'Y2611品管課月報-初版.xlsx'}),/MAIL/);
});
