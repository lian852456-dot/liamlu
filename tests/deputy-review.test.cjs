'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('gas/DeputyReview.gs','utf8');
function fixture(){
 const stores=['酒泉','永吉','復興南','杭州南','萬大','通化','大稻埕','三創','六張犁'];
 return {schema:'north12b-deputy-review-source/v1',dueDate:'2026-12-23',kpiCutoff:'2026-12-21',tradeCutoff:'2026-12-20',actionDate:'2026-12-22',tradeTarget:4,rows:stores.map((s,i)=>({employeeId:`ZZ9990${i}`,store:s,name:'測*樣',role:'副店長',trade:i===2?null:i,accessory:100,accessoryTarget:250,film:150,filmTarget:200,todayTrade:1,todayAccessory:80,todayFilm:25}))};
}
const ctx=vm.createContext({});
vm.runInContext(src,ctx);const project=ctx.north12bDeputyReviewProjection_;
test('已登入九店同仁可互看遮罩進度；督導與同仁均不接收員編',()=>{
 const d=fixture(); const peer=project(d,{id:'ZZ99900',scope:'peer',store:'酒泉'});
 assert.equal(peer.rows.length,9);assert.equal(peer.rows[0].tradeGap,4);assert.equal(peer.rows[0].accessoryGap,150);
 assert.equal(peer.rows[2].tradeGap,null);
 assert.throws(()=>project(d,{id:'ZZ99900',scope:'peer',store:'其他'}),/ELIGIBILITY/);
 const su=project(d,{id:'ZZ99909',scope:'supervisor'});assert.equal(su.rows.length,9);
 assert.equal(su.rows[8].tradeGap,0);
 assert.doesNotMatch(JSON.stringify([peer,su]),/employeeId|ZZ999|password|phone/);
});
test('W1～W5 依週一切換，當期保留，缺歷週不算已達標',()=>{
 const d=fixture(), earlier=fixture();
 Object.assign(earlier,{dueDate:'2026-12-17',actionDate:'2026-12-16',kpiCutoff:'2026-12-15',tradeCutoff:'2026-12-15'});
 const v={id:'ZZ99900',scope:'peer',store:'酒泉'};
 const f=ctx.north12bDeputyTimeline_(d,[earlier],v);
 assert.equal(f.latestWeek,4);assert.equal(f.weeks.length,5);
 assert.equal(f.weeks[0].report,null);assert.equal(f.weeks[1].report,null);
 assert.equal(f.weeks[2].report.dueDate,'2026-12-17');
 assert.equal(f.weeks[3].report.dueDate,'2026-12-23');
 assert.equal(f.weeks[4].report,null);
 assert.throws(()=>ctx.north12bDeputyTimeline_(d,[earlier,earlier],v),/REVIEW_DATA_INVALID/);
 assert.doesNotMatch(JSON.stringify(f),/employeeId|ZZ999/);
});
test('重名以員編在後端辨識；異常、跨月、未齊九店均拒讀',()=>{
 const v={id:'ZZ99900',scope:'peer',store:'酒泉'};
 for(const alter of [x=>x.rows.pop(),x=>x.rows[7].employeeId=x.rows[1].employeeId,x=>x.rows[4].role='代理店長',x=>x.rows[1].name='完整姓名',x=>x.dueDate='2099-02-30',x=>x.tradeCutoff='2026-11-30',x=>x.tradeTarget=3,x=>x.rows[1].film=-1]){
  const x=fixture();alter(x);assert.throws(()=>project(x,v),/REVIEW_/);
 }
 assert.throws(()=>project(fixture(),{...v,scope:'all'}),/ELIGIBILITY/);
});
test('正式讀取只接受現行登入 action，無員編或店別參數，部署順序不以公開假資料替代',()=>{
 const own=fs.readFileSync('gas/Code.gs','utf8');
 assert.match(own,/employee_deputy_review_read:\['action','deviceId','token'\]/);
 assert.match(own,/north12bDeputyReviewRead_\(s\.employee,profile\)/);
 assert.match(src,/privateDashboardIsTrustedEmployee\(employeeId\) && entry\.role==='督導'/);
 assert.match(src,/getSharingAccess\(\)!==DriveApp\.Access\.PRIVATE/);
 assert.doesNotMatch(fs.readFileSync('deputy-review.html','utf8'),/ZZ999|姓名清單|<script>/);
});

test('歷週舊制保留實際 2 台及豁免狀態，不套用本週四台',()=>{
 const hist={schema:'north12b-deputy-review-historical/v1',dueDate:'2026-12-17',kpiCutoff:'2026-12-16',tradeCutoff:'2026-12-13',tradeTarget:2,
 rows:[{store:'酒泉',name:'測＊樣',status:'已豁免',kpi:1.02,accessory:0.8,film:0.9,trade:1,items:['舊換新']}]};
 const v={id:'ZZ99900',scope:'peer',store:'酒泉'};
 const f=ctx.north12bDeputyTimeline_(fixture(),[hist],v);
 assert.equal(f.weeks[2].report.tradeTarget,2);assert.equal(f.weeks[2].report.rows[0].status,'已豁免');
 assert.equal(f.weeks[3].report.tradeTarget,4);
 hist.rows[0].name='未遮罩名';assert.throws(()=>ctx.north12bDeputyTimeline_(fixture(),[hist],v),/REVIEW_DATA_INVALID/);
});
