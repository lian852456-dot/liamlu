(function(root){
'use strict';
async function make(name,items,period,preview){
 const m=root.MarketingMatrix.matrix(name,items),canvas=document.createElement('canvas'),g=canvas.getContext('2d');
 await document.fonts?.ready;
 const widths=m.vertical?[580,530,1040]:[340,...items.map(()=>Math.max(290,Math.floor(1760/items.length)))];
 const w=widths.reduce((a,b)=>a+b)+128;
 function font(n,b=true){g.font=(b?'bold ':'500 ')+n+'px "Microsoft YaHei","Noto Sans TC",sans-serif';}
 function wrap(v,width,n,b){font(n,b);const lines=[];for(const para of v.split('\n')){let l='';for(const ch of para){if(l&&g.measureText(l+ch).width>width){lines.push(l);l='';}l+=ch;}if(l)lines.push(l);}return lines;}
 const data=[m.head,...m.rows].map((row,i)=>{
  const cells=row.map((x,j)=>{const strong=i===0||j===0||(m.vertical?j===1:i===1),size=i===0?39:strong?36:32;return {lines:wrap(x,widths[j]-40,size,strong),strong,size};});
  return {cells,height:Math.max(...cells.map(c=>c.lines.length*49))+42};
 });
 const foot=m.common.flatMap(v=>wrap(v,w-170,32,false));
 const h=390+data.reduce((n,r)=>n+r.height,0)+foot.length*49;
 if(w*h>30000000||h>14500||w>10000)throw Error('內容超出單張圖片容量，請勾選部分項目分批匯出。');
 canvas.width=w;canvas.height=h;
 function box(x,y,a,b,color){g.fillStyle=color;g.fillRect(x,y,a,b);}
 function ink(t,x,y,color,n,b=true){font(n,b);g.fillStyle=color;g.fillText(t,x,y);}
 box(0,0,w,h,'#fff');box(0,0,w,17,'#ef681d');
 ink('台灣大哥大',64,85,'#d74c0c',40);ink(name,64,180,'#143653',68);
 g.textAlign='right';ink(period,w-64,175,'#435d74',35);if(preview)ink('核對預覽・請勿對外',w-64,85,'#a53a18',36);g.textAlign='left';
 let y=226;
 for(const [i,r] of data.entries()){
  let x=64;
  for(const [j,c] of r.cells.entries()){
   const price=m.vertical?j===1:i===1&&j!==0;
   box(x,y,widths[j]-2,r.height-2,i===0?'#183e63':!j?'#e7eff7':price?'#fff0e2':i%2?'#f8fafc':'#f0f5f9');
   g.textAlign=m.vertical&&j!==1?'left':'center';
   c.lines.forEach((line,k)=>ink(line,x+(g.textAlign==='left'?20:widths[j]/2),y+(r.height-c.lines.length*49)/2+36+k*49,!i?'white':price?'#bc4008':'#183754',c.size,c.strong));
   x+=widths[j];
  }y+=r.height;
 }
 g.textAlign='left';y+=58;
 for(const line of foot){ink(line,72,y,'#304d69',32,false);y+=49;}
 ink('申辦資格及優惠依活動期間與門市正式公告為準。',68,y+41,'#53677a',30,false);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('無法產生圖片，請減少項目。');
 root.MarketingDM.download(blob,name+'_'+period.slice(0,7)+(preview?'_預覽':'')+'_DM.png');
}
root.MarketingTableDM=make;
})(window);
