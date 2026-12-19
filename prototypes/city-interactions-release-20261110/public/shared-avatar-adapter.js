/* Render-only adapter. Server identity, profile fields, wallet and world pose stay authoritative. */
(function(root){'use strict';
 const T=root.THREE,M=root.CozyModels,original=M.character,instances=new Set(),aliases={'portrait-yixin-v1':'portrait-yixin-v1','portrait-li-shuhuan-v1':'refined-p5-v1','portrait-jialing-v1':'refined-p3-v1','portrait-trial-a-v1':'portrait-trial-a-v1','portrait-trial-b-v1':'portrait-trial-b-v1','portrait-trial-c-v1':'portrait-trial-c-v1','photo-p1-v1':'photo-p1-v1','photo-p2-v1':'photo-p2-v1','photo-p4-v1':'photo-p4-v1'},nativePresets=new Set(['portrait-yixin-v1']);
 const preset=p=>aliases[p?.avatarPreset??p?.appearance?.avatarPreset]||null;
 const isNative=key=>nativePresets.has(key);
 const publicBinding=p=>{const value=p?.portraitBinding??p?.appearance?.portraitBinding;return value==='linked'||value==='display-unlinked'?value:null;};
 const savedHair=p=>p.hair==='short'?'':p.hair||'';
 function preference(id,p,preview){
  try{
   const saved=JSON.parse(localStorage.getItem('city-portrait-display-v2:'+id));
   if(saved?.mode==='legacy')return 'legacy';
   if(saved?.mode==='photo'&&!preview&&saved.skin===p.skin&&saved.hair===savedHair(p))return 'photo';
   if(!saved&&localStorage.getItem('city-portrait-display-v1:'+id)==='legacy')return 'legacy';
  }catch{}
  return 'equipped';
 }
 function savePreference(id,mode,p){
  try{localStorage.setItem('city-portrait-display-v2:'+id,JSON.stringify({mode,skin:p.skin,hair:savedHair(p)}));}catch{}
 }
 function character(parent,options={}){const shell=new T.Group();parent?.add(shell);shell.userData.modelType='character';let profile={},key=null,active=original(shell,options),disposed=false,baseColor=options.color,mode='equipped',lastHeading=0,lastAt=0;
  const project=()=>{if(mode==='photo')return{...profile,avatarPreset:key,skin:'orange',hair:'',hairColor:undefined};return{...profile,avatarPreset:key,hair:savedHair(profile)};};
  const legacyProfile=()=>{const next={...profile};delete next.avatarPreset;return next;};
  function rebuild(){active.dispose?.();active=key&&mode!=='legacy'&&!isNative(key)?(key.startsWith('refined-')?root.CozyRefinedAvatarPortraits:key.startsWith('photo-')?root.CozyPhotoAvatarPortraits:root.CozyAvatarPortraits).create(shell,{...options,portraitPreset:key,wardrobeSkin:project().skin}):original(shell,options);if(baseColor!==undefined)active.setColor?.(baseColor);active.setAppearance?.(key&&mode!=='legacy'?project():legacyProfile());}
  const api={group:shell,get head(){return active.head;},get arms(){return active.arms;},get legs(){return active.legs;},get clothing(){return active.clothing;},get active(){return active;},get profile(){return{...profile};},get mode(){return mode;},get portraitKey(){return root.CozyPortraitConfig.get(key)?.key||root.CozyPhotoPortraitConfig?.get(key)?.key||root.CozyRefinedPortraitConfig?.get(key)?.key||key||null;},get portraitBinding(){return publicBinding(profile);},setColor(c){baseColor=c;active.setColor?.(c);},setHairStyle(...args){active.setHairStyle?.(...args);},setAppearance(p={}){const next=preset(p),changed=next!==key||p.id!==profile.id;
   const previousSkin=project().skin;
   if(changed)mode=preference(p.id||next,p,options.wardrobePreview);
   else if(mode==='photo'&&(savedHair(p)!==savedHair(profile)||p.skin!==profile.skin)){mode='equipped';savePreference(p.id||next,mode,p);}
   profile={...p};key=next;shell.userData.portraitBinding=publicBinding(p)||undefined;if(changed||(mode!=='legacy'&&key?.startsWith('refined-')&&project().skin!==previousSkin))rebuild();else active.setAppearance?.(key&&mode!=='legacy'?project():legacyProfile());},setDisplay(value){if(!['photo','equipped','legacy'].includes(value)||!key)return;mode=value;savePreference(profile.id||key,value,profile);rebuild();},animate(...args){if(disposed)return;active.animate?.(...args);if(key&&mode!=='legacy'){const now=performance.now(),dt=lastAt?Math.min(.1,(now-lastAt)/1000):.033;lastAt=now;const target=shell.rotation.y,diff=Math.atan2(Math.sin(target-lastHeading),Math.cos(target-lastHeading));lastHeading+=diff*(1-Math.exp(-dt*13));active.group.rotation.y=lastHeading-target;}},dispose(){if(disposed)return;disposed=true;active.dispose?.();shell.clear();shell.removeFromParent();instances.delete(api);}};instances.add(api);return api;
 }
 M.character=character;root.CozySharedPortrait=Object.freeze({get instances(){return[...instances];},get local(){return[...instances][0];},setDisplay(mode){const id=this.local?.profile.id;for(const item of instances)if(item.profile.id===id)item.setDisplay(mode);},stats(){return{targetInstances:[...instances].filter(m=>m.portraitKey).length,hair:root.CozyPortraitHair.stats()};}});
})(window);
