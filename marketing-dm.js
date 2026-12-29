(function(root){
'use strict';
const P=root.MarketingPublic,fmt=n=>Number(n).toLocaleString('zh-TW');
function offerCard(r){const rent=r.rents.length?r.rents.join('／')+'元':r.min||r.max<100000?(r.min?r.min+'元起':'')+(r.max<100000?' 至 '+r.max+'元':''):'指定資費';return {id:r.id,section:r.type==='tradein'?'tradein':'phone',title:r.model+(r.ram?' '+r.ram+'GB RAM':'')+(r.capacity?'／'+r.capacity+'GB':''),headline:(r.type==='purchase'?'已含折價':'最高加碼折價')+' NT$ '+fmt(r.amount),lines:[P.TYPES[r.type],rent+(r.terms.length?'｜'+r.terms.join('／')+'個月':'｜依指定約期'),r.condition,...(r.exclude1399_48?['1399（48個月）不適用']:[]),...(r.cap!==null?['符合併用資格時，合計折價上限 NT$ '+fmt(r.cap)+'（非額外折扣）']:[])]};}
function wrap(ctx,text,width){const lines=[];for(const para of String(text).split('\n')){let s='';for(const ch of para){if(s&&ctx.measureText(s+ch).width>width){lines.push(s);s=ch;}else s+=ch;}if(s)lines.push(s);}return lines;}
function font(c,weight,size){c.font=weight+' '+size+'px "Microsoft YaHei","Noto Sans TC",sans-serif';}
async function render(cards,{title,period,internal=false}){
 if(!cards.length||cards.length>6)throw Error('每張請選擇1–6個項目，確保文字完整易讀');
 await document.fonts?.ready;const c=document.createElement('canvas'),g=c.getContext('2d'),w=1600,margin=80,content=w-margin*2;
 const items=cards.map(card=>{font(g,'bold',48);const titles=wrap(g,card.title,content-88);font(g,'bold',58);const headlines=wrap(g,card.headline,content-88);font(g,'500',33);const lines=card.lines.flatMap(t=>wrap(g,t,content-100));return {titles,headlines,lines,h:100+titles.length*62+headlines.length*75+lines.length*47};});
 font(g,'bold',55);const top=wrap(g,title,content);const topH=130+top.length*68+55;
 c.width=w;c.height=topH+items.reduce((a,x)=>a+x.h+28,0)+150;
 if(c.height>10000)throw Error('內容太多，請減少DM選取項目');
 g.fillStyle='#FFFFFF';g.fillRect(0,0,w,c.height);g.fillStyle='#ef6c25';g.fillRect(0,0,w,16);
 const logo=new Image();logo.src='app-assets/twm-logo.png';try{await logo.decode();g.drawImage(logo,margin,42,64,64);}catch{}
 g.fillStyle='#17324f';font(g,'bold',34);g.fillText(internal?'台灣大哥大｜北一二B 內部行銷摘要':'台灣大哥大',margin+84,88);
 font(g,'bold',55);let y=156;for(const line of top){g.fillText(line,margin,y);y+=68;}font(g,'500',30);g.fillStyle='#53657b';g.fillText(period,margin,y);y=topH;
 for(const [i,x] of items.entries()){g.fillStyle=i%2?'#f5f8fc':'#fff4e8';g.fillRect(margin,y,content,x.h);let yy=y+62;g.fillStyle='#17324f';font(g,'bold',48);for(const l of x.titles){g.fillText(l,margin+44,yy);yy+=62;}g.fillStyle='#d45114';font(g,'bold',58);for(const l of x.headlines){g.fillText(l,margin+44,yy);yy+=75;}g.fillStyle='#243447';font(g,'500',33);for(const l of x.lines){g.fillText(l,margin+44,yy);yy+=47;}y+=x.h+28;}
 g.fillStyle='#475569';font(g,'500',29);for(const line of wrap(g,internal?'內部重點摘要，完整資格依正式公告；已含折價勿重複扣減。':'優惠依適用資格、活動期間及門市正式公告；詳細條件請洽門市。',content)){g.fillText(line,margin,y+48);y+=35;}
 return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('圖片產生失敗')),'image/png'));
}
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);}
async function make(cards,options){const blob=await render(cards,options);download(blob,options.name||'行銷優惠DM.png');}
root.MarketingDM={offerCard,render,make,download};
})(window);
