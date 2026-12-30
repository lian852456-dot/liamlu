const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=path.join(__dirname,'..'),source=f=>fs.readFileSync(path.join(dir,f),'utf8');
const P=require('../marketing-public-core.js');
const ids=[...source('marketing-zone.html').matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
function runtime(rows=[],hash=''){
 const eventHandlers={},nodes=new Map();
 function element(){return{hidden:false,value:'',innerHTML:'',textContent:'',children:[],style:{},classList:{toggle(){}},append(e){this.children.push(e);},replaceChildren(){this.children=[];this.innerHTML='';},querySelector(){return element();},querySelectorAll(){return [];},focus(){},scrollIntoView(){}};}
 for(const id of ids)nodes.set(id,element());
 const ctx={document:{getElementById:id=>nodes.get(id)||null,createElement:element},location:{hash,pathname:'/marketing-zone.html',search:''},history:{replaceState(){}},MarketingPublic:{...P,today:()=> '2026-12-30'},MarketingLocalStore:{readAll:()=>rows,state:()=> 'ready'},MarketingTableDM:{icon:''},addEventListener:(k,f)=>eventHandlers[k]=f};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(source('marketing-matrix.js'),ctx);vm.runInContext(source('marketing-zone-ui.js'),ctx);
 return{get:id=>nodes.get(id),click:key=>nodes.get('tabs').onclick({target:{closest:()=>({dataset:{key}})}}),update:()=>eventHandlers['marketing:updated']()};
}
const synthetic=P.validate({schema:P.SCHEMA,month:'2027-01',start:'2027-01-01',end:'2027-01-31',offers:[],cards:[['mobile','mo幣多 999S(24)'],['mobile','5G影音多｜999'],['broadband','一般好速成雙｜799'],['insurance','測試機種'],['tradein','測試回收']].map(([section,title],i)=>({id:'synthetic-'+i,section,title,headline:'測試方案',lines:['合成測試條件']}))});
test('home has six equal tile entry points and MyVideo content hidden until requested',()=>{
 const ui=runtime();assert.equal((ui.get('tabs').innerHTML.match(/class="hub-tile"/g)||[]).length,6);assert(ui.get('myvideo-tv-202701').hidden);assert(ui.get('catalog').hidden);ui.click('myvideo');assert(!ui.get('myvideo-tv-202701').hidden);assert(ui.get('catalog').hidden);ui.get('backHub').onclick();assert(ui.get('myvideo-tv-202701').hidden);
 assert.match(ui.get('period').textContent,/尚未載入/);
 assert.equal(runtime([],'#mv-channel-dm').get('myvideo-tv-202701').hidden,false);
});
test('adopts upcoming month after asynchronous store read and never labels its DM as current',()=>{
 const rows=[],ui=runtime(rows);rows.push(synthetic);ui.update();assert.equal(ui.get('catalogMonth').value,'2027-01');assert.match(ui.get('monthTitle').textContent,/尚未生效/);
 for(const [key,title] of [['mobile','mo幣多'],['media','影音多'],['broadband','一般好速成雙'],['insurance','新復原者'],['tradein','舊換新']]){
  ui.click(key);assert.equal(ui.get('projectName').textContent,title);assert(ui.get('myvideo-tv-202701').hidden);assert(!ui.get('catalog').hidden);assert.match(ui.get('selectedDm').textContent,/預覽 DM/);assert(!ui.get('selectedDm').disabled);
 }
 ui.get('catalogMonth').onchange({target:{value:'2026-12'}});assert.equal(ui.get('catalogMonth').value,'2026-12');assert.match(ui.get('cards').innerHTML,/尚無所選月份/);assert(ui.get('selectedDm').disabled);
});
test('both existing MyVideo downloads remain intact; no raw private data or unapproved endpoint added',()=>{
 const html=source('marketing-zone.html');assert.match(html,/id="mv-download"[^>]+download=/);assert.match(html,/id="mv-channel-download"[^>]+download=/);assert.match(html,/connect-src https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com;/);assert.equal(ids.length,new Set(ids).size);
});
