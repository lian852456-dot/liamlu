(function(root){
'use strict';
async function sheet(name,items,period,preview){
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
 const h=(name==='加掛影音雙享組'?490:390)+data.reduce((n,r)=>n+r.height,0)+foot.length*49;
 if(w*h>30000000||h>14500||w>10000)throw Error('內容超出單張圖片容量，請勾選部分項目分批匯出。');
 canvas.width=w;canvas.height=h;
 function box(x,y,a,b,color){g.fillStyle=color;g.fillRect(x,y,a,b);}
 function ink(t,x,y,color,n,b=true){font(n,b);g.fillStyle=color;g.fillText(t,x,y);}
 box(0,0,w,h,'#fff');box(0,0,w,17,'#ef681d');
 ink('台灣大哥大',64,85,'#d74c0c',40);ink(name,64,180,'#143653',68);
 g.textAlign='right';ink(period,w-64,175,'#435d74',35);if(preview)ink('核對預覽・請勿對外',w-64,85,'#a53a18',36);g.textAlign='left';
 let y=226;
 if(name==='加掛影音雙享組'){
  const logo=new Image();logo.src=make.icon;await logo.decode();
  g.drawImage(logo,64,206,210,90);
  ink('HBO Max ＋ Prime Video',305,267,'#163a60',49);y+=100;
 }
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
 return canvas;
}
async function make(name,items,period,preview){
 const sets=new Map();
 for(const item of items){
  const k=root.MarketingMatrix.project(item);
  if(!sets.has(k))sets.set(k,[]);
  sets.get(k).push(item);
 }
 const pages=[];
 for(const [k,v] of sets)pages.push(await sheet(k,v,period,preview));
 let canvas=pages[0];
 if(pages.length>1){
  const width=Math.max(...pages.map(x=>x.width));
  const heights=pages.map(x=>Math.ceil(x.height*width/x.width));
  const height=heights.reduce((a,b)=>a+b);
  const scale=Math.min(1,14000/height,Math.sqrt(29000000/(width*height)));
  canvas=document.createElement('canvas');canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const g=canvas.getContext('2d');let y=0;
  pages.forEach((page,i)=>{g.drawImage(page,0,Math.round(y*scale),canvas.width,Math.ceil(heights[i]*scale));y+=heights[i];});
  name=Array.from(sets.keys()).join('＋');
 }else name=sets.keys().next().value;
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('無法產生圖片，請減少項目。');
 root.MarketingDM.download(blob,name+'_'+period.slice(0,7)+(preview?'_預覽':'')+'_DM.png');
}
make.icon='data:image/webp;base64,UklGRnAOAABXRUJQVlA4WAoAAAAgAAAA9QAAaAAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZWUDggggwAADBGAJ0BKvYAaQA+bS6TRyQiJCEo861ogA2JYgOwHTLGP87oZuXS5zmUOs+V/zh7cP1g9kX58/4H8W+AD9P/OQ9WH7d+oD+Yf6L9hveU9Cn7AewP/RP8T6zPqWegB+3Ppu+zR+5HpIf/+7H+HfmK9j+4Xr4vkfa/+1/vPoh4V/F7UO9pf6vgLwD7xuocmtl9H+D7dcFwO3KjCP593RhyCVQ26oiSNCd3gYu09nVBJI3K5ArFK+TYMB2xMwzB5jS/ONKHH8xcIx4JANSJKWNNmbGsqu7qfM+0VfXusPP7CEiwzOOjDTqA7VhuppB26R/WkgGlyOLBfqy90q/RsBHSMfrPhoIfijMrF7u3wnAXQFC2ZTIj2u51exnYIZMnVQxrZxN/jrgd9GKXfyXUrn7FxQpbB6343hjQYOMufaN8eCv70nUaLFeXFTs3R6H+9dWm0sbFVebGFFSuyOuA8GvdCCJbzMl73wG+r5ld9BMfUNGgtLbcT/PXiBilaA+fKeMmxKbPk9HVQ5QzsfjXCwCld3dMpvFOHZ8BFobxCeZTE2iATapuNOQeVYJvGbbEeVAxv0CIVuD0FDUpB91tgD/P5DxvpOSq3FHmQz6hOh2XbkPYRU41RJzmKluWaQrzTjOtnqCuei/74EZclPZi6ydwkVlWGI1E10uplVDpGBXMDIOtY6t9RnWzGDw2r7yApCQ1QP04o9KTLOSKP6OkzTORsGU7jEh/WHCNa75SWTOkSzLI0ne2YJXryCX6AAD+/qs6b7iNFWSXUTMQrutD81fM6uEgZddI7cGnHpHs1Va0gWS6vIH+diSv00C2J+IPllSb0gGGQXWtYw65CZZkI5IPosD5AiJvwVy9/Wocw2qPeZQhg0szCxPT9dHvJjxGnmFDJ0U2hAHT33rpGrsElDyXDVGBON8fUXGuu4RoQIUG7WSYi6NT/IY1uv3E2Xjg7uVuZhBis1xFAtM5bhtQf8AdQmIRXJpog0fNgS62j/YwhpKeBLWaXO/L8THrMuCJVa2b7qmpjmlnGJaCkH67aZvjX2aaHkWomc+D4e9tXs3hkVYThVzRMf+jg2qhAmZ4M82B+fsL9dWWnG8rK4l9o/siiEyQuT8QUH1DK6yq+NIXBxNa2l51+2kH5esFHszkap9SJmYXS8x5gE/jLE/7y+3Ck8kHU4zcKY0TXwaw2XCjP7MKXZ0v/vPQlx+ylFvhPPW8HBxRMGEwnE5GO8iA5AP7QSO1XNoBDKUpC0FHig/VEh6OqcIKi4AxB//z2yDX39e4YANqgFf30HI+9Q5OE3wwACq+WUjNBTXfc7N1LLdSECX39/dYXTbEhhq0x7IlZs1j60nh3wSNjCaAPxHWYLRvGo2RC3r9vMILIjwUFnGQh8YrcfnjlnPeng4P3JKSity2hYZ8ssCRppJrbipyMVvEqKBcmKBUlmKP1PXRBQ8XN0mzKyzrcwHw0SfIUJvAfD2T33vSJA6080PF0T4uxoDiX8gRxWRfxTqJS0GOTLE3DL1WGz2G/yMpdVRcuzh7K1Jg0ujhr/JFmI+LugmlMqweiVXjkUcYwK6lHlNuf447f2HkNm2H60mTmhn72ZybZI9VPC0/it9VoDTLkh5QZ+EXYxYq6uiNF70NIWlIUm5EUE9EqZ4JbClXIb8irhPtan7trhNPswjO+HseQUv6klPurJa3FE+7rHSfGUKuV6z0sTnkQajrjib6v5f1z1fXcu5FlE96dncj5RCD/7QMOq1c3bPccWQVhOE1E+VBcLQ7z24T2OMOV3itKYy+0wduWniF0AH3WJPfY8EpJfhSGccbZYLV5gEWSXjCOMYI1DwzY+T07LP6DbBGuEt9b+TZsliZjAukbGmTIxam7M3B2PLmx41Iyr9tCPgdJhWJS8wwdXHmqMJdKgIzyDjsSXRe2IkcTec2VomOxq7AzPI/e7w84e1rxu7kE7UuqOLZc8LzHulV9AKZRkPBv+Aj7XQU23NOHT4XGDE8hnlvsmDgLZ+TaP3RO6j4tSkUjHdWy+fgornlvS2O3Eg20yb2WOdfxg+ueMbkhFURMfSQT1rk/83QxcR3/txbE7h1MnHBFUn64wddfR0kW93ScV5+7IfCzlp72/lv95BcwfgJT1jNYKZVL2U7cNrGOzPgn4sRFF/oy0gquy6DzGAgUUOy1e+vi02WYZWfxpOGOeQiwe86QIdsP4qanusk3E7wYklFEDKC+ngO7QL+M8W3KYfqH1zbd2xClYqV/driWPgJTbkuson/Q14Gh/6KzRCSbgCg/4hTkXZkKgQIB1+Txnweni+DBJD0PQP7T4Gqeg/P6Iriy+fuluxHMKbuCfugelCp1gySVWOnkxJ84inEZWDHS1u509RuqI7K9A+OTEsfPKS3xHEvEA0K6Qd7x00WWsxVUJoR8+vzEPTKn0mHS3oD7dD1/1C4sXnE2S42S4/UbLLzNgDz5mcQqJDkU++RXz3UWlkXEXRoe3ldVGrSz5o+oYer2AEiJkymYw/2sG1LJlT5OS0JWsth+fhQCl28KCyUItlalz//eze4Ubrh/u6X3I+HMjhEhlSKdQBmQr9jCPTsLpbRPGCJ74ZV6wbpjHY6V3Vm6zFGlOVdHqvKrVT2B39e20aB7TmK9vyhCtKTh7XAbRe/5vy08ubzZl3Z3tsP5+rrJ+VeJbGT9vgcFh/X/+YL0mfzLZj89HNUSYKPH3aefxH8HDuoijrHkJ9pG+DXzwGvXd1QZNGe6AYuEoeNoXmwV+T93zwDYyhRtwG+GFANKso/VCGVq++ogkS+cveFh2COmQzokfxPEjrQfagNiyf1SQmQtBcyS0mqq9oQXknnDFeDduMqef+Dz76Ei2lYERivE0hDaPR3rNmLS+1fMQgDp1A2hcJnOPE+iClbr1PgtOZtt6Yx2bqecp3GpJReJKwt012wTG3dXqOkyCEXSjVVuN8kJVrl400+51v70T7hbiCxg5i6UuffsXksYvwNwqAO8t1G/E3ExoLzGpYkMk2oxzVNOV2iTG9+AkYuUzbVQkHwTVXOgnt4qBA9R+9s03Uq5jjYJbM+ZPMBPplNOL8+j3r9juBv3gWSN3OIf+RmJ5jDMEjR3SVMI+eyzlTq1j9WPUQCP69gBVOkQ8lVJxL1NMjLk/+74bGUcTVAzCHPOX23murdY4w39tjIykHMBjtRbrS1+Jy83un04P3+ED50XZ4mgqCtZCXTHVJXeGxzjqCvEtZiBUGGFC5RTV4jv49QE1bU1rzbAgALtRreOFtdRtDLwyryyXfQnkB/IyGx8i66X+M33V7XlQOwk8E5XdGqE3Y4GIrH0ZFDGcyyz9j3kKsajMDd62tFEIfsV6cgcMGNIRvUxpjuvWQ0klwqfHl5gBi761N7bbpmbVNzk/IYXC9aMyeLPWEmdgaTusXWswkdbT4PsqqfKluQLYXkn9lbTpJg9G4oY0Kbo+zp4UrMZIWs5XWCf527SchBFiJLlsmMgfJmEbf0Q8ba9NWymGXyVAerfK4VLB6VdIFMI+X/rJTXQg+3MkDOl+2vqyEPFQScNKFThXYnW9QVlD3LII2yrz2Kn88KfgnIJ2LT7NtYSeeJqbYb7ElkjtjGhPzpaROPih6/NPyd5FG7+qhQQaKpSXmWBRWlWs9LCmg+7vfI2lah8bmzrXjaXCYfIFsxfdmLNLQfL4SDsCM0elh95Z3nurb13a1I4TodGGly4TP/EaIs4SFmgXoSvLezVKScFuan/1qgqxPq7ZUQ3jdst8OnC/fgOebxIDYUExjToUfNMLX5EHg1DEMcqnWwgG5kC9bWn+HWo0EC0/uiimXdne8wtRMujXGkAQdIe0m+yswsb/ARA/xcFeLDecXI7LkjRVCWslYSU+MHu2QXLMGxXDKV+023RnfEq86v6goQe6n5MVpI6VIto18cB6h0cIB+j1PiItCFGAdqC7T8t5GbPpYsLgtnMIruP7wm95OsfVocC7dDdtnDY+R7b2brChhoAwy+7eXWHU5Ur943KmeRAZX6Kj58odBcaDjxY2wq40HwX3HYcQzsD3Psl1aJooHAL3za3IxjlMAGL5rYzicBmT+JgUTVmSzslT7R5PWWAs/EQqc/58ic5m16esFhTqzIwI/gLCNkm0xbvRzSbO0Bx1wXvvVpxG/uQZk/WahtOqmZtmTLuXhNSVgWkaz4sjMzLlQD98Gq5BYKzJo3BgyUtbKkQWaOX8SzBKgzUw2LDkIzGjogY/qBH6j5Fb8qyHkBpXUWzsamzwYpNvzj9vGTtvn3noXwAAA=';
root.MarketingTableDM=make;
})(window);
