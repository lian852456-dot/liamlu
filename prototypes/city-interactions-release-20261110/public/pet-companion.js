(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CozyPetCompanion=api;})(typeof window==='undefined'?null:window,function(){'use strict';
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
 function createFollower({makePet,nav}){
  let selected=null,model=null,trail=[],trailLength=0,lastOwner=null,sceneKey='',position=null,created=0,disposed=0,lastRepath=-Infinity,detour=[];
  function reset(){
   if(!model)return;
   model.dispose?.();model=null;disposed++;
   trail=[];trailLength=0;detour=[];position=null;lastOwner=null;sceneKey='';
  }
  function dropTrailHead(){
   const first=trail.shift();
   trailLength=trail.length>1?Math.max(0,trailLength-distance(first,trail[0])):0;
  }
  function select(value){
   if(model && selected?.variant!==value.variant)model.setVariant?.(value.variant||null);
   if(model && selected?.accessoryStyle!==value.accessoryStyle)model.setAccessory?.(value.accessoryStyle||null);
   selected=value;
  }
  function update({scene,zone,heading=0,dt=0,phase=0,active=true,obstacles,bounds,speed=3.4,now=0},owner,occupied){
   if(!selected||!active){if(model)reset();return;}const key=scene+':'+zone;if(model&&sceneKey!==key)reset();
   if(!model){
    position={x:owner.x,z:owner.z};
    // At a doorway the space behind the owner can be blocked. Try both sides
    // before falling back to the owner's tile, keeping previous followers clear.
    for(const angle of [0,Math.PI/3,-Math.PI/3,Math.PI/2,-Math.PI/2,2*Math.PI/3,-2*Math.PI/3,Math.PI]){
     const facing=heading+angle;
     const candidate={x:owner.x-Math.sin(facing)*1.32,z:owner.z-Math.cos(facing)*1.32};
     if(occupied.every(point=>distance(point,candidate)>=1.2) && nav.clear(owner,candidate,obstacles,bounds)){
      position=candidate;
      break;
     }
    }
    model=makePet(selected.kind,selected.variant,selected.artVersion);created++;model.setVariant?.(selected.variant||null);model.setAccessory?.(selected.accessoryStyle||null);sceneKey=key;lastOwner={...owner};trail=[{...owner}];}
   const ownerStep=distance(lastOwner,owner);
   if(ownerStep>.23){
    lastOwner={x:owner.x,z:owner.z};
    trail.push(lastOwner);
    trailLength+=ownerStep;
    if(trail.length>64)dropTrailHead();
   }
   const length=trailLength+distance(position,trail[0]);
   let moved=0;
   if(length>1.38){let target=detour[0]||trail[0];while(trail.length>1&&distance(position,trail[0])<.16){dropTrailHead();target=detour[0]||trail[0];}
    const d=distance(position,target),step=Math.min(Math.max(0,length-1.32),Math.max(0,Math.min(dt,.05))*Math.min(12,speed+1.6),d);if(d>.001&&step>.001){const next=nav.move(position,{x:(target.x-position.x)/d*step,z:(target.z-position.z)/d*step},obstacles,bounds);moved=distance(position,next);if(moved>.001){heading=Math.atan2(next.x-position.x,next.z-position.z);position=next;}else if(now-lastRepath>1200){lastRepath=now;detour=nav.route(position,trail[0],obstacles,bounds).slice(0,24);}if(detour.length&&distance(position,detour[0])<.16)detour.shift();}
   }
   model.group.visible=distance(position,owner)<14;model.group.position.set(position.x,.02,position.z);if(moved>.001)model.group.rotation.y=heading;model.animate?.(phase,moved>.001);model.group.position.y+=.025;
  }
  return{select,update,reset,get position(){return position;},setElevation(height){if(model&&position)model.group.position.y+=height(position);},state:()=>({active:!!model,kind:selected?.kind||null,variant:selected?.variant||null,artVersion:selected?.artVersion||null,position:position?{...position}:null,trailCount:trail.length,detourCount:detour.length,created,disposed,activeModels:created-disposed})};
 }
 // Each follower tracks the preceding pet's path, including turns around obstacles.
 function create(options){
  let flock=new Map(), retired=0;
  function select(value){
   const selected=Array.isArray(value?.followers)?value.followers:(value?.inventoryId?[value]:[]);
   const next=new Map();
   for(const pet of selected){
    if(!pet?.inventoryId || !['cat','dog'].includes(pet.kind) || next.has(pet.inventoryId))continue;
    const follower=flock.get(pet.inventoryId)||createFollower(options);
    follower.select(pet);
    next.set(pet.inventoryId,follower);
   }
   for(const [id,follower] of flock)if(!next.has(id)){
    follower.reset();
    retired+=follower.state().disposed;
   }
   flock=next;
  }
  const occupied=[];
  function update(frame){
   if(!flock.size)return;
   let owner=frame.owner;
   occupied.length=0;
   occupied.push(owner);
   for(const follower of flock.values()){
    follower.update(frame,owner,occupied);
    owner=follower.position||owner;
    occupied.push(owner);
   }
  }
  function state(){
   const followers=[...flock.values()].map(f=>f.state());
   const total=field=>followers.reduce((n,f)=>n+f[field],0);
   return{active:false,kind:null,position:null,trailCount:0,detourCount:0,...followers[0],followers,
    created:retired+total('created'),disposed:retired+total('disposed'),activeModels:total('activeModels')};
  }
  return{select,update,state,reset(){for(const f of flock.values())f.reset();},
   setElevation(height){for(const f of flock.values())f.setElevation(height);}};
 }
 return{create};
});
