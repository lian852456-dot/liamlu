const test=require('node:test'),assert=require('node:assert/strict'),C=require('../product-stock-core.js');
const first=C.stores[0],second=C.stores[1],M='APPLE iPhone 18 Pro_512G-(勃根地紅)(5G)',P='APPLE iPhone 18 Pro Max_256G-(銀)(5G)';
const s=(rows,complete=true,id='V1')=>({id,type:'sales',rows:C.parse([['門市','品名','銷售日期','銷售數','銷售類型','申裝狀態'],...rows],'sales','2026-12-31').rows,complete,active:true,invalid:0});
const k=(rows,complete=true,id='V2')=>({id,type:'stock',rows:C.parse([['門市','品名','庫存日期','庫存合計','現貨','在途','保留'],...rows],'stock','2026-12-31').rows,complete,active:true,invalid:0});
const opts={start:'2026-12-30',end:'2026-12-30',stockDate:'2026-12-31',basis:'prefer',stores:[first],filter:{}};
test('機型容量顏色正規化與排除配件、其他品牌',()=>{
  assert.deepEqual(C.sku(M),{brand:'Apple',family:'iPhone 18 Pro',capacity:'512G',color:'勃根地紅',raw:M});
  assert.equal(C.sku(P).family,'iPhone 18 Pro Max');
  assert.equal(C.sku('APPLE iPhone Duo_2TB-(夜空)(5G)').capacity,'2TB');
  assert.equal(C.sku('iPhone 18 Pro SwitchEasy 磁吸保護殼'),null);assert.equal(C.sku('Samsung Galaxy S30'),null);
});
test('跨日選定與淨售＋庫存去化，保留 NP 待確認',()=>{
 const data=[s([[first,M,'2026/12/30',2,'RT',''],[first,M,'2026/12/30',1,'NP','申請中'],[first,M,'2026/12/30',1,'POS',''],[first,M,'2026/12/30',-1,'POS','']]),k([[first,M,'2026/12/31',8,5,2,1]])];
 const r=C.summarize(data,opts);assert.equal(r.total.sales,2);assert.equal(r.total.stock,8);assert.equal(r.total.rate,.2);assert.equal(r.rows[0].channels['待確認NP'],1);assert.equal(r.stockDate,'2026-12-31');assert.equal(r.crossDate,true);
 assert.equal(C.summarize(data,{...opts,basis:'same'}).total.rate,null);
});
test('NP 已申請認列 AQ、無狀態不認列，未分渠道不捏造',()=>{assert.equal(C.channel('NP','已申請'),'AQ');assert.equal(C.channel('NP已申請',''),'AQ');assert.equal(C.channel('NP',''),'待確認NP');assert.equal(C.channel('',''),'未分渠道');});
test('缺報、未覆核、淨售負數與零分母無去化率',()=>{
 const data=[s([[first,M,'2026/12/30',0,'RT','']],false),k([[first,M,'2026/12/31',5,5,0,0]])];
 const v=C.summarize(data,{...opts,stores:[first,second]});assert.equal(v.rows[0].sales,0);assert.equal(v.rows[0].rate,null);assert.equal(v.rows[1].sales,null);assert.equal(v.rows[1].stock,null);assert.equal(v.total.rate,null);assert.equal(C.rate(-1,3),null);assert.equal(C.rate(0,0),null);
});
test('完整店日未列指定商品才可視為零；缺少日期不視為零',()=>{
 const data=[s([[first,P,'2026/12/30',2,'AQ','']]),k([[first,M,'2026/12/31',5,5,0,0]])];
 const r=C.summarize(data,{...opts,filter:{family:'iPhone 18 Pro'}});assert.equal(r.total.sales,0);assert.equal(r.total.rate,0);
 assert.equal(C.summarize(data,{...opts,start:'2026-12-29'}).total.rate,null);
 assert.equal(C.summarize(data.map(v=>({...v,complete:false})),{...opts,filter:{family:'iPhone 18 Pro'}}).total.sales,null);
});
test('跨版本同店日以整個最近版本替代，取消可回復，不重複加總',()=>{
 const a=s([[first,M,'2026/12/30',4,'RT','']],true,'a'),b=s([[first,M,'2026/12/30',2,'RT','']],true,'b'),stock=k([[first,M,'2026/12/31',5,5,0,0]]);
 assert.equal(C.summarize([a,b,stock],opts).total.sales,2);b.active=false;assert.equal(C.summarize([a,b,stock],opts).total.sales,4);
});
test('庫存三項合計一致；矛盾／缺欄不補猜；手動日期另標註',()=>{
 const r=C.parse([['門市','品名','庫存合計','現貨','在途','保留'],[first,M,3,1,1,1],[first,P,5,1,1,1]],'stock','2026-12-31');
 assert.equal(r.rows.length,1);assert.equal(r.invalid,1);assert.equal(r.dateDeclared,true);
 const a=C.parse([['門市','品名','現貨','在途','保留'],[first,M,3,1,2]],'stock','2026-12-31');assert.equal(a.rows[0].quantity,6);
 const b=C.parse([['門市','品名','庫存合計'],[first,M,7]],'stock','2026-12-31');assert.equal(b.rows[0].onHand,null);
});
test('銷售橫向日期表、非九店排除、非 Apple 不加入銷量',()=>{
 const r=C.parse([['門市','品名','12/29','12/30'],[first,M,1,2],[first,'Samsung Galaxy',3,4],['別區門市',M,99,99]],'sales','2026-12-31');
 assert.equal(r.rows.length,4);assert.equal(r.rows.filter(x=>x.product).reduce((a,b)=>a+b.quantity,0),3);assert.equal(r.rows.filter(x=>!x.product).length,2);
});
test('高庫存未售警示只對已核對完整資料產生',()=>{
 const data=[s([[first,M,'2026/12/30',0,'RT','']]),k([[first,M,'2026/12/31',6,6,0,0]])];
 assert.equal(C.alerts(data,opts,5)[0].kind,'高庫存未售');assert.equal(C.alerts(data.map(v=>({...v,complete:false})),opts,5).length,0);
});
test('區去化為總售÷(總售＋總庫存)而非各店比率平均',()=>{
 let data=[s([[first,M,'2026/12/30',1,'RT',''],[second,M,'2026/12/30',9,'RT','']]),k([[first,M,'2026/12/31',1,1,0,0],[second,M,'2026/12/31',1,1,0,0]])];
 assert.equal(C.summarize(data,{...opts,stores:[first,second]}).total.rate,10/12);
});

test('公司全機款銷售明細：專用表頭、負數、NP、非手機列及店日覆蓋',()=>{
  const model='APPLE iPhone 15 Pro_128G-(紫色)(5G)';
  const p=C.parse([['業務分區','SIM_Bc_Nm','統計日期','料號','商品名稱','資料來源註記','筆數'],
    ['北一二B',first,'2025/03/03','FICT-A1',model,'AQ新申裝',3],
    ['北一二B',first,'2025/03/03','FICT-A1',model,'NP已申請',2],
    ['北一二B',first,'2025/03/03','FICT-A1',model,'NP申請中',1],
    ['北一二B',first,'2025/03/03','FICT-A1',model,'POS',-1],
    ['北一二B',first,'2025/03/04','','','好速案銷售數',8],
    ['其他區',first,'2025/03/03','FICT-A1',model,'RT',99],
  ],'sales','2025-03-04');
  assert.deepEqual(p.errors,[]);assert.equal(p.invalid,0);assert.equal(p.rows.length,5);
  const q=C.summarize([{id:'v',type:'sales',active:true,complete:true,rows:p.rows}],{start:'2025-03-03',end:'2025-03-04',stores:[first]});
  assert.equal(q.total.sales,4);assert.equal(q.rows[0].channels.AQ,5);assert.equal(q.rows[0].channels.POS,-1);assert.equal(q.rows[0].channels['待確認NP'],1);assert.equal(q.rows[0].coveredDays,2);
  assert.equal(q.rows[0].daily['2025-03-04'].value,0);
});
test('INVRC 分倉格式：民國日期、整數小數、品名色、重複品分倉及末列合計',()=>{
  const model='APPLE iPhone 15 Pro_128G-(紫色)(5G)',head=['門市名稱','區域名稱','日期','料號','品名','顏色','倉別','數量','庫存合計'];
  const source=[['庫存明細表'],head,[first,'北一二B',1140304,'="FICT-A1"',model,'其他色','新品倉','4.0',4],
    [first,'北一二B',1140304,'FICT-A1',model,'其他色','在途倉',2,2],
    [first,'北一二B',1140304,'FICT-A1',model,'其他色','保留倉',1,1],
    ['','','','','','合計:','','',7]];
  const p=C.parse(source,'stock','2025-03-04');
  assert.deepEqual(p.errors,[]);assert.equal(p.invalid,0);assert.equal(p.rows.length,3);assert.equal(p.rows[0].date,'2025-03-04');
  assert.equal(p.rows[0].product.color,'紫色');assert.equal(p.rows[0].key,C.keyFor(C.sku(model)));
  const v={id:'v',type:'stock',active:true,complete:true,rows:p.rows};
  const q=C.summarize([v],{start:'2025-03-04',end:'2025-03-04',basis:'same',stores:[first,second]});
  assert.equal(q.total.stock,7);assert.equal(q.rows[0].onHand,4);assert.equal(q.rows[0].transit,2);assert.equal(q.rows[0].reserved,1);assert.equal(q.rows[1].stock,null);
  assert.equal(q.total.stockComplete,false);
  assert.ok(C.parse([...source.slice(0,-1),['','','','','','合計:','','',8]],'stock','2025-03-04').invalid);
  assert.ok(C.parse([...source.slice(0,-1),source[2],['','','','','','合計:','','',11]],'stock','2025-03-04').invalid);
  assert.ok(C.parse([head,[first,'北一二B',1140304,'FICT-A1',model,'其他色','不明倉',1,1],[first,'北一二B',1140304,'FICT-B1',model,'其他色','新品倉',1,1]],'stock','2025-03-04').invalid);
});
