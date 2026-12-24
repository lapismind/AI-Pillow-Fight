// Art presentation only. All world coordinates and collision results are supplied
// by the same engine used by headless tournament matches.
import {ARENA, LANDINGS, availableActions, preview} from './engine.mjs';
import * as Engine from './engine.mjs';

const W=ARENA.width,H=ARENA.height, VIEW=Math.min(1000,W), VIEW_H=Math.min(520,H);
const SKINS=['GPT','Claude','DeepSeek','Gemini','Grok','Qwen','Kimi','GLM'];
const POSES=['idle','charge','aim','swing','hit','airborne','land','balloon_suspend'];
const THEMES={GPT:'#acb9ff',Claude:'#e6a57c',DeepSeek:'#83bafa',Gemini:'#baa6ff',Grok:'#e8b47a',Qwen:'#a1a8fa',Kimi:'#c4c5e7',GLM:'#becce1'};
const RECOIL_END=.86;
const CHARACTER_SCALE=.47; // All extracted poses share body scale (no per-pose stretch).
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const fract=n=>n-Math.floor(n);
function sample(path,t,other){
 if(!path||path.length===0)return other;
 let at=clamp(t)*(path.length-1),i=Math.floor(at),a=path[i],b=path[Math.min(i+1,path.length-1)];
 return {x:lerp(a.x,b.x,at-i),y:lerp(a.y,b.y,at-i)};
}
// Exact discrete float and fall path from the shared movement kernel.
// For a live human-controlled flight the renderer plays just the committed drop.
function balloonPose(move,t,dropOnly=false){
 const path=move?.path??[],last=Math.max(0,path.length-1),r=clamp(Number.isInteger(move?.releaseIndex)?move.releaseIndex:last,0,last);
 const releaseT=dropOnly?0:clamp(.06+.84*r/Math.max(1,last),.10,.89),landT=dropOnly ? .78 : .90;
 let at,floating=t<releaseT;
 if(floating)at=r*clamp((t-.06)/Math.max(.01,releaseT-.06));
 else at=r+(last-r)*clamp((t-releaseT)/Math.max(.01,landT-releaseT));
 return {frame:at,pos:sample(path,last?at/last:0,move?.to??move?.from),floating,released:!floating,landing:t>=landT,landT,releaseT};
}
// Concurrent knockbacks share the longest actual simulation frame sequence;
// a character reaching a shelf early stays there while another falls farther.
function recoilPose(event,move,t,contactTime){
 const maxFrames=Math.max(1,...(event?.moves??[]).map(m=>Math.max(0,(m.path?.length??1)-1)));
 const ownFrames=Math.max(0,(move?.path?.length??1)-1);
 const landT=contactTime+(RECOIL_END-contactTime)*ownFrames/maxFrames;
 const at=ownFrames?clamp((t-contactTime)/(RECOIL_END-contactTime)*maxFrames/ownFrames):1;
 return {frame:ownFrames*at,pos:sample(move?.path,at,move?.to),at,landT};
}
function focusMove(event){
 const moves=event?.moves??[],target=moves.find(m=>m.player===event.impact?.target)??moves.find(m=>m.player!==event.actor)??moves[0];
 const deepest=moves.slice().sort((a,b)=>(b.fallHeight??0)-(a.fallHeight??0)||(b.path?.length??0)-(a.path?.length??0))[0];
 return (deepest?.fallHeight??0)>(target?.fallHeight??0)+85?deepest:target;
}
const riceEvent=e=>e?.type==='throw'&&e.action?.weapon==='rice';
const arrivalTime=e=>e?.type==='melee' ? .38 : riceEvent(e) ? .76 : .68;
// The public path index is the sole source of pickup reveal time. Human live
// previews use the same pure engine pickup kernel; no formal state mutation.
export function pickupMoment(event,pickup,dropOnly=false){
 const m=event?.moves?.find(z=>z.player===pickup.player);
 if(!m||!Number.isFinite(pickup.pathIndex))return event?.type==='balloon'?(dropOnly?.78:.90):.87;
 const last=Math.max(0,(m.path?.length??1)-1),i=clamp(pickup.pathIndex,0,last);
 if(event.type==='balloon'){
  const r=clamp(Number.isInteger(m.releaseIndex)?m.releaseIndex:last,0,last),release=dropOnly?0:clamp(.06+.84*r/Math.max(1,last),.10,.89),land=dropOnly?.78:.90;
  if(i<=r)return dropOnly?0:.06+Math.max(0,release-.06)*i/Math.max(1,r);
  return release+(land-release)*(i-r)/Math.max(1,last-r);
 }
 const max=Math.max(1,...(event.moves??[]).map(z=>Math.max(0,(z.path?.length??1)-1)));
 return arrivalTime(event)+(RECOIL_END-arrivalTime(event))*i/max;
}
export function presentationAt(before,after,event,progress,dropOnly=false){
 if(!event||!before||progress>=1)return {players:after.players,pickups:after.pickups,events:[]};
 const t=clamp(progress),players=before.players.map(p=>({...p})),events=(event.pickups??[]).filter(p=>t>=pickupMoment(event,p,dropOnly));
 // Reveal actual damage and guard state at contact. For movement, fall damage
 // is disclosed at landing; previously collected HP is shown during flight.
 for(const p of players){
  const m=event.moves?.find(x=>x.player===p.id),strike=event.type==='melee'||event.type==='throw',fall=m?.fallDamage??0;
  const contact=event.type==='balloon'?(dropOnly?.78:.90):strike?arrivalTime(event):.3;
  const land=event.type==='balloon'?(dropOnly?.78:.90):m?recoilPose(event,m,t,arrivalTime(event)).landT:contact;
  const direct=Math.max(0,(event.damage?.[p.id]??0)-fall);
  const timeline=events.filter(z=>z.player===p.id).map(z=>({at:pickupMoment(event,z,dropOnly),pickup:z}));
  if(direct&&t>=contact)timeline.push({at:contact,damage:direct});
  if(fall&&t>=land)timeline.push({at:land,damage:fall});
  timeline.sort((a,b)=>a.at-b.at||Number(!!a.pickup)-Number(!!b.pickup));
  for(const z of timeline){if(z.damage)p.hp=Math.max(0,p.hp-z.damage);else if(z.pickup?.stock)p[z.pickup.stock]=z.pickup.after;else if(z.pickup?.type==='feather')p.hp=z.pickup.after;}
  if(t>=contact){p.guard=after.players[p.id].guard;p.guardDirection=after.players[p.id].guardDirection;}
  if(t>=land&&event.type==='balloon'&&m){p.balloons=after.players[p.id].balloons;}
 }
 const consumed=new Set(events.map(z=>z.id));
 return {players,pickups:before.pickups.filter(z=>!consumed.has(z.id)),events};
}
const RICE_BURST=.49;
function fragmentFrame(event,t){
 const fragments=event.fragments??[],max=Math.max(1,...fragments.map(f=>Math.max(0,(f.path?.length??1)-1)));
 const at=clamp((t-RICE_BURST)/(arrivalTime(event)-RICE_BURST))*max;
 return fragments.map(f=>{
  const n=Math.max(0,(f.path?.length??1)-1),progress=n?at/n:1;
  return {f,progress,afterImpactFrames:Math.max(0,at-n),pos:sample(f.path,progress,f.impact),prev:sample(f.path,n?(at-1)/n:0,f.impact)};
 });
}
function sprite(ctx,img,x,y,w,h){
 if(img?.complete&&img.naturalWidth>0)ctx.drawImage(img,x,y,w,h);
}
function imageAt(ctx,img,x,y,height,ang=0){
 if(!img?.naturalWidth)return;
 let w=height*img.naturalWidth/img.naturalHeight;
 ctx.save();ctx.translate(x,y);ctx.rotate(ang);sprite(ctx,img,-w/2,-height/2,w,height);ctx.restore();
}
const FLOAT_BALLOON_H=60,FLOAT_ROPE_GAP=8;
function balloonArt(ctx,img,pos,rotation,left,right,face=1,bodyH=86,headOffset=0){
 // One large balloon, vertically centered above the actual hanging head.
 // The short center tether finishes behind the back/neck, never at the hand.
 const h=FLOAT_BALLOON_H,bx=pos.x+headOffset,by=pos.y-bodyH-FLOAT_ROPE_GAP-h*.5;
 ctx.save();ctx.strokeStyle='#705742';ctx.lineWidth=1.45;ctx.lineCap='round';ctx.beginPath();
 const knotY=by+h*.47;
 ctx.moveTo(bx,knotY);ctx.quadraticCurveTo(bx-face*3,(knotY+pos.y-bodyH+16)*.5,bx-face*7,pos.y-bodyH+16);ctx.stroke();ctx.restore();
 imageAt(ctx,img,bx,by,h,clamp(rotation,-.045,.045));
 return 0;
}
function label(ctx,str,x,y,color,sz=12){
 ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 '+sz+'px "Microsoft YaHei UI","Noto Sans CJK SC",system-ui,sans-serif';ctx.lineWidth=3.4;ctx.lineJoin='round';ctx.strokeStyle='rgba(30,27,49,.87)';ctx.strokeText(str,x,y);ctx.fillStyle=color;ctx.fillText(str,x,y);ctx.restore();
}
function ring(ctx,x,y,rx,ry,fill){
 ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
}
function glow(ctx,x,y,r,color){
 let g=ctx.createRadialGradient(x,y,1,x,y,r);
 g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)');
 ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
}
// Flat, deterministic contact FX. These shapes are presentation of real
// collision events only; they never create damage, targets or motion.
function noise(n){return fract(Math.sin(n*12.9898+41.233)*43758.5453);}
function spike(ctx,x,y,size,seed,fill='#fffdf4',stroke='#b98e7e',rays=10){
 ctx.save();ctx.translate(x,y);ctx.lineJoin='miter';ctx.lineWidth=1.6;ctx.fillStyle=fill;ctx.strokeStyle=stroke;
 ctx.beginPath();for(let i=0;i<rays*2;i++){
  const a=i*Math.PI/rays+(noise(seed+i*2)-.5)*.11;
  const rad=size*(i%2===0?.78+noise(seed+i)*.27:.43+noise(seed+i)*.10);
  const px=Math.cos(a)*rad,py=Math.sin(a)*rad*.89;i?ctx.lineTo(px,py):ctx.moveTo(px,py);
 }ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
}
function featherFx(ctx,x,y,angle,size){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.fillStyle='#fffaf1';ctx.strokeStyle='#b7a499';ctx.lineWidth=.7;
 ctx.beginPath();ctx.moveTo(-size*.8,0);ctx.bezierCurveTo(-size*.49,-size*.44,size*.65,-size*.41,size*.8,-size*.09);ctx.bezierCurveTo(size*.5,size*.32,-size*.35,size*.42,-size*.8,0);ctx.fill();ctx.stroke();
 ctx.beginPath();ctx.moveTo(-size,0);ctx.lineTo(size*.56,-size*.02);ctx.stroke();ctx.restore();
}
function dropFx(ctx,x,y,angle,size,fill='#77cce9'){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.lineWidth=.7;ctx.strokeStyle='#4d99bf';ctx.fillStyle=fill;
 ctx.beginPath();ctx.moveTo(size*.9,0);ctx.quadraticCurveTo(-size*.19,-size*.57,-size*.52,-size*.22);ctx.quadraticCurveTo(-size*.82,size*.43,-size*.22,size*.39);ctx.quadraticCurveTo(size*.38,size*.27,size*.9,0);ctx.closePath();ctx.fill();ctx.stroke();
 ctx.strokeStyle='#eaffff';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-size*.3,-size*.14);ctx.lineTo(size*.15,-size*.04);ctx.stroke();ctx.restore();
}
function paperFx(ctx,x,y,angle,size){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.fillStyle='#fff9e8';ctx.strokeStyle='#a78676';ctx.lineWidth=.7;
 ctx.beginPath();ctx.moveTo(-size*.55,-size*.38);ctx.lineTo(size*.78,-size*.06);ctx.lineTo(-size*.43,size*.45);ctx.lineTo(-size*.24,0);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
}
function umbrellaFx(ctx,x,y,phase,broken=false){
 const p=clamp(phase),alpha=(1-p)**1.8;
 if(alpha<.025)return;ctx.save();ctx.globalAlpha=alpha;
 const size=(broken?18:13)*(1+.55*ease(p));
 spike(ctx,x,y,size,9,broken?'#eacadf':'#d7f7ff',broken?'#735b85':'#479caf',5);
 const n=broken?5:4;
 for(let i=0;i<n;i++){
  const a=i*2*Math.PI/n+.44,r=6+26*ease(p),px=x+Math.cos(a)*r,py=y+Math.sin(a)*r+5*p*p;
  ctx.save();ctx.translate(px,py);ctx.rotate(a);ctx.fillStyle=broken?'#c5a1d8':'#bbf2f9';ctx.strokeStyle=broken?'#79568e':'#4697b6';ctx.lineWidth=.8;
  ctx.beginPath();ctx.moveTo(-3,-2.5);ctx.lineTo(4,0);ctx.lineTo(-2,3.1);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
 }ctx.restore();
}
function contactFx(ctx,event,phase){
 const im=event.impact;if(!im||!Number.isFinite(im.x)||!Number.isFinite(im.y))return;
 const melee=event.type==='melee',kind=event.action?.weapon;
 // A missed melee and an out-of-bounds projectile have no contact burst.
 const contact=melee?im.target!=null:im.target!=null||im.blocked||event.damage?.some(d=>d>0);
 if(!contact)return;
 const p=clamp(phase),seed=(event.actor??0)*71+Math.round(im.x)*.11+Math.round(im.y)*.07;
 const x=im.x,y=im.y;
 // Shield feedback is rendered at each actual interception in status below.
 // A completely absorbed hit doesn't also produce a fictitious flesh contact.
 if(im.shield&&!(event.damage??[]).some(d=>d>0))return;
 ctx.save();
 if(melee){
  const charge=clamp((event.action.charge??1)/100),size=22+21*charge;
  if(p<.55){
   const a=1-p/.55,scale=.68+Math.min(1,p/.14)*.42;ctx.globalAlpha=a**.66;
   spike(ctx,x,y,size*scale,seed,'#fffdfa','#b18c80',11);
   // Brief sharp outer accent lines, with no circular fill or hit halo.
   ctx.strokeStyle='#faf6ea';ctx.lineWidth=2;ctx.lineCap='round';
   for(let i=0;i<6;i++){let q=i*Math.PI/3+noise(seed+i)*.27;ctx.beginPath();ctx.moveTo(x+Math.cos(q)*size*1.04,y+Math.sin(q)*size*.94);ctx.lineTo(x+Math.cos(q)*size*1.27,y+Math.sin(q)*size*1.13);ctx.stroke();}
  }
  ctx.globalAlpha=(1-p)**1.25;
  for(let i=0;i<5+Math.floor(3*charge);i++){
   const a=i*2.399+noise(seed+i),r=6+(19+25*charge)*ease(p)*(0.65+.45*noise(seed+i*4)),py=y+Math.sin(a)*r+12*p*p;
   featherFx(ctx,x+Math.cos(a)*r,py,a+p*2.6,4.5+3*noise(seed+i*5));
  }
 }else if(kind==='token'||kind==='sticky'){
  const balloon=kind==='token',ang=Math.atan2(im.incomingY??0,im.incomingX??event.action.direction??1);
  const n=balloon?13:5,spread=balloon?1.0:.58,size=balloon?45:16;
  ctx.globalAlpha=(1-p)**(balloon?.81:1.15);
  for(let i=0;i<n;i++){
   const a=balloon?i*Math.PI*2/n+(noise(seed+i)-.5)*.27:ang+Math.PI+((i/(n-1))-.5)*Math.PI*.76;
   const r=3+size*ease(p)*(0.65+.45*noise(seed+i*3)),px=x+Math.cos(a)*r,py=y+Math.sin(a)*r*spread+9*p*p;
   dropFx(ctx,px,py,a,(balloon?9:5.3)*(1-.4*p));
  }
  const burstEnd=balloon?.54:.35;
  if(p<burstEnd){ctx.globalAlpha=(1-p/burstEnd)*.94;
   const z=balloon?29:8;spike(ctx,x,y,z*(.86+p*1.5),seed,'#ccf6ff','#6ab7db',balloon?8:5);
  }
 }else if(kind==='spring'){
  if(p<.42){ctx.globalAlpha=(1-p/.42)**.85;spike(ctx,x,y,13+10*ease(p),seed,'#fffae7','#ae8873',6);}
  ctx.globalAlpha=(1-p)**1.5;
  for(let i=0;i<4;i++){const a=i*1.75+noise(seed+i),r=4+24*ease(p);paperFx(ctx,x+Math.cos(a)*r,y+Math.sin(a)*r+10*p*p,a+p*2,5.5);}
 }
 ctx.restore();
}
// Infer the common support pivot from the visible lower 20% of each cropped pose,
// rather than the image centre, which shifts when the pillow swings outwards.
function footPivot(img){
 try {
  const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
  const cx=c.getContext('2d',{willReadFrequently:true});cx.drawImage(img,0,0);
  const w=c.width,hh=Math.max(4,Math.floor(c.height*.2)),data=cx.getImageData(0,c.height-hh,w,hh).data;
  let min=w,max=0;
  for(let x=0;x<w;x++){
   let n=0;for(let y=0;y<hh;y++)if(data[(y*w+x)*4+3]>100)n++;
   if(n>2){min=Math.min(min,x);max=Math.max(max,x+1);}
  }
  // Also derive the actual upper-head centre; some transparent-cut sprites
  // have flowing hair or asymmetric wings, so the image centre is not the head.
  const topH=Math.max(3,Math.floor(c.height*.28)),top=cx.getImageData(0,0,w,topH).data;
  let sum=0,weight=0;
  for(let y=0;y<topH;y++)for(let x=0;x<w;x++){const a=top[(y*w+x)*4+3];if(a>120){sum+=x;weight++;}}
  img.headPivot=weight?clamp(sum/weight/w,.32,.68):.5;
  return min<max?clamp((min+max)/(2*w),.38,.62):.5;
 }catch{return .5;}
}
function asset(path){return new URL('../assets/'+path,import.meta.url).href;}
function getImage(path){
 return new Promise((resolve,reject)=>{
  let img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('Cannot load '+path));img.src=asset(path);
 });
}

export class Renderer{
 constructor(canvas){
  this.canvas=canvas;
  this.ctx=canvas.getContext('2d',{alpha:false});
  this.art={players:{},props:{}};this.ready=false;this.transform={scale:1,x:0,y:0};
  this._load=null;this.cameraX=0;this.cameraY=0;this.viewWidth=VIEW;this.viewHeight=VIEW_H;this._snapCamera=true;this._cameraTime=0;
 }
 async load(){
  if(!this._load)this._load=(async()=>{
   let jobs=[getImage('world/living-room-tall.webp').then(img=>this.art.bg=img)];
   for(const name of ['sofa','table','shelf','bookcase','mezzanine','pillar','wall-rail','supply','pillow','token','balloons','balloon-single','spring','sticky','shield','rice'])jobs.push(getImage('props/'+name+'.webp').then(i=>this.art.props[name]=i));
   for(const skin of SKINS){
    this.art.players[skin]={};
    for(const pose of POSES){
     const job=getImage('players/'+skin+'/'+pose+'.webp').then(img=>{img.footPivot=footPivot(img);this.art.players[skin][pose]=img;});
     jobs.push(job); // Every shipped action pose must be present.
    }
   }
   await Promise.all(jobs);this.ready=true;return this;
  })();
  return this._load;
 }
 // Get actual world/pointer coords, including the canvas's letterbox offset.
 worldPoint(clientX,clientY){
  const r=this.canvas.getBoundingClientRect(),p=this.transform;
  return {x:clamp((clientX-r.left-p.x)/p.scale+this.cameraX,0,W),y:clamp((clientY-r.top-p.y)/p.scale+this.cameraY,0,H)};
 }
 resetCamera(){this._snapCamera=true;this._cameraTime=0;}
 resize(){
  let box=this.canvas.getBoundingClientRect(),cssW=box.width||1000,cssH=box.height||520;
  let dpr=Math.max(1,Math.min(3,globalThis.devicePixelRatio||1)),width=Math.max(1,Math.round(cssW*dpr)),height=Math.max(1,Math.round(cssH*dpr));
  if(this.canvas.width!==width||this.canvas.height!==height){
   this.canvas.width=width;this.canvas.height=height;
  }
  const ctx=this.ctx,scale=Math.min(cssW/this.viewWidth,cssH/this.viewHeight),x=(cssW-this.viewWidth*scale)/2,y=(cssH-this.viewHeight*scale)/2;
  this.transform={scale,x,y};
  ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#141b2d';ctx.fillRect(0,0,width,height);
  ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*x,dpr*y);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 }
 // Set the active horizontal camera focus. Auto camera follows projected game
 // events, but an explicit inspect position is pixel-exact and never eased.
 _camera(state,{event,before,progress,overview,cameraX,cameraY,freezeCamera,balloonFlight,balloonDropOnly},now){
  const t=clamp(progress),active=state.players[state.active]??state.players.find(p=>p.alive)??state.players[0];
  const animate=event&&before&&t<1,actor=animate?(before.players.find(p=>p.id===event.actor)??active):active;
  let suspended=balloonFlight&&Number.isFinite(balloonFlight.y)?balloonFlight:null;
  if(!suspended&&animate&&event.type==='balloon'){const m=event.moves?.find(q=>q.player===event.actor),b=balloonPose(m,t,balloonDropOnly);if(b.floating&&t>=.06)suspended=b.pos;}
  const bodyMax=Math.max(86,...Object.values(this.art.players).map(p=>(p.balloon_suspend?.naturalHeight??0)*CHARACTER_SCALE));
  const topPad=suspended?clamp(bodyMax+FLOAT_BALLOON_H+FLOAT_ROPE_GAP+4-suspended.y,0,120):0;
  this.viewWidth=overview?W:VIEW;this.viewHeight=overview?H+topPad:VIEW_H;
  const maxLeft=W-this.viewWidth,maxTop=overview?-topPad:H-this.viewHeight,half=this.viewWidth*.5;
  let focusX=actor?.x??half,focusY=(actor?.y??this.viewHeight*.5)-100,lead=0,moving=false;
  const follow=(p,verticalBias=42)=>{if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y)){focusX=p.x;focusY=p.y-verticalBias;moving=true;}};
  if(balloonFlight&&Number.isFinite(balloonFlight.x)){follow(balloonFlight,62);}
  else if(animate&&event.type==='balloon'){
   const m=event.moves?.find(q=>q.player===event.actor);
   if(m)follow(balloonPose(m,t,balloonDropOnly).pos,62);
  }else if(animate&&event.type==='melee'&&t>=.38){
   const important=focusMove(event);
   if(important){
    const q=recoilPose(event,important,t,.38).pos;
    if(q){focusX=lerp(focusX,q.x,.70);focusY=q.y-44;moving=true;}
   }
  }else if(animate&&event.type==='throw'){
   const arr=arrivalTime(event),burst=riceEvent(event)?RICE_BURST:arr;
   if(event.action?.kind==='airstrike'&&t>=.10&&t<.24){
    const easeIn=clamp((t-.10)/.14);focusX=lerp(focusX,event.action.x,easeIn);focusY=lerp(focusY,0,easeIn);moving=true;
   }else if(t>=.24&&t<burst){
    const at=clamp((t-.24)/(burst-.24));const path=event.trajectory??[];
    follow(sample(path,at,event.impact),0);lead=event.action?.direction*95||0;
   }else if(riceEvent(event)&&t>=burst&&t<arr){
    const activeShots=fragmentFrame(event,t).filter(z=>z.pos&&z.progress<=1.15);
    if(activeShots.length){
     const q=activeShots.reduce((sum,z)=>({x:sum.x+z.pos.x,y:sum.y+z.pos.y}),{x:0,y:0});
     follow({x:q.x/activeShots.length,y:q.y/activeShots.length},0);
    }else follow(event.impact,0);
   }else if(t>=arr){
    const important=focusMove(event);
    if(important)follow(recoilPose(event,important,t,arr).pos,44);
    else if(riceEvent(event)){
     const hit=event.fragments?.find(f=>f.impact?.target!=null&&f.damage>0);follow(hit?.impact??event.impact,0);
    }else follow(event.impact,0);
   }
  }
  const dt=clamp(now-this._cameraTime,1/240,.10);this._cameraTime=now;
  const solve=(current,manual,focus,offset,span,total,min,max,margin)=>{
   const wanted=clamp(focus+offset-span*.5,min,max);
   if(overview)return min;
   if(Number.isFinite(manual))return clamp(manual,min,max);
   if(freezeCamera)return clamp(current,min,max);
   if(this._snapCamera)return wanted;
   let result=lerp(current,wanted,1-Math.exp(-dt*(moving?16:11)));
   // Subject never disappears merely because rendering stutters. The view
   // follows real movement in both axes, but never extends beyond the room.
   if(moving&&focus>=0&&focus<=total){
    const lo=clamp(focus-span+margin,min,max),hi=clamp(focus-margin,min,max);
    result=clamp(result,Math.min(lo,hi),Math.max(lo,hi));
   }
   return Math.abs(result-wanted)<.05?wanted:clamp(result,min,max);
  };
  this.cameraX=solve(this.cameraX,cameraX,focusX,lead,this.viewWidth,W,0,maxLeft,60);
  this.cameraY=solve(this.cameraY,cameraY,focusY,0,this.viewHeight,H,-topPad,maxTop,82);
  if(topPad&&!overview&&!Number.isFinite(cameraY)&&!freezeCamera)this.cameraY=Math.min(this.cameraY,-topPad);
  this._snapCamera=false;
 }
 draw(state,{event=null,before=null,progress=1,assist=null,aimAction=null,skinNames,showTrails=true,cameraX=null,cameraY=null,overview=false,freezeCamera=false,balloonFlight=null,balloonDropOnly=false}={}){
  if(!state)return;
  const t=clamp(progress),ctx=this.ctx,time=(globalThis.performance?.now?.()||0)/1000,anim=!!event&&!!before&&t<1;
  const old=anim?before:state,launch=.24,arrival=arrivalTime(anim?event:null),finish=.94;
  this._camera(state,{event,before,progress:t,overview,cameraX,cameraY,freezeCamera,balloonFlight,balloonDropOnly},time);
  this.resize();
  ctx.save();ctx.beginPath();ctx.rect(0,0,this.viewWidth,this.viewHeight);ctx.clip();
  ctx.save();ctx.translate(-this.cameraX,-this.cameraY);
  // A legacy/edge-case floating sprite may need a few pixels of camera-only
  // ceiling padding. Extend just the source image's upper wall strip; this
  // is never part of the ARENA, and worldPoint clamps below it to y=0.
  if(this.cameraY<0&&this.art.bg?.naturalWidth){
   const pad=-this.cameraY;ctx.drawImage(this.art.bg,0,0,this.art.bg.naturalWidth,5,0,-pad,W,pad+1);
   ctx.fillStyle='rgba(52,34,29,.10)';ctx.fillRect(0,-pad,W,pad);
  }
  sprite(ctx,this.art.bg,0,0,W,H);
  const onscreen=[],offscreen=[];
  const edgeL=this.cameraX,edgeR=edgeL+this.viewWidth,edgeT=this.cameraY,edgeB=edgeT+this.viewHeight,tagScale=overview?Math.min(1.45,Math.max(W/VIEW,H/VIEW_H)):1;
  const activePlayer=anim?event.actor:(state.players[state.active]?.id??state.active);
  // Tiny drifting flecks in the tall room. Never affect the simulation.
  for(let j=0;j<Math.ceil(11*W/VIEW);j++){
   let x=fract(j*.381+time*.005+.08)*W,y=42+fract(j*.611)*(H*.65)+Math.sin(time*.35+j)*4;
   ctx.globalAlpha=.14+.13*(1+Math.sin(time+2*j))*.5;
   ring(ctx,x,y,1.25+(j%3)*.3,1,'#fff7e4');
  }
  ctx.globalAlpha=1;
  // Structural foreground scenery is drawn in rear depth, before the collision
  // platforms. The mezzanine is attached to real floor columns; the intermediate
  // cupboards are mounted on short diagonal wall brackets.
  const mezz=ARENA.platforms.find(p=>p.art==='mezzanine');
  if(mezz){
   const y=mezz.y+mezz.h-3,h=ARENA.floor-y;
   sprite(ctx,this.art.props.pillar,mezz.x1+15,y,34,h);
   sprite(ctx,this.art.props.pillar,mezz.x2-49,y,34,h);
  }
  for(const p of ARENA.platforms.filter(z=>z.art==='shelf')){
   // Short triangular corbels attach directly to the cabinet's underside.
   // Opposing diagonals point inward; unlike long rails they read as wall
   // mounts, not as suspended table legs above the sofa.
   const y=p.y+p.h-6,w=56,h=70,margin=20;
   sprite(ctx,this.art.props['wall-rail'],p.x1+margin,y,w,h);
   ctx.save();ctx.translate(p.x2-margin,y);ctx.scale(-1,1);
   sprite(ctx,this.art.props['wall-rail'],0,0,w,h);ctx.restore();
  }
  for(const p of ARENA.platforms.filter(z=>z.id!=='floor')){
   let kind=p.art??(p.y<337?'shelf':p.id==='center'?'table':'sofa'),img=this.art.props[kind],w=p.x2-p.x1;
   // Top edge follows the real physics surface.
   let h=p.h;
   // Rounded upholstery has a few transparent pixels above the padded top.
   // Move its visible edge onto the physics plane.
   sprite(ctx,img,p.x1,p.y-2.5,w,h+2.5);
  }

  const movingEvent=anim&&event.type==='balloon',throwing=anim&&event.type==='throw',melee=anim&&event.type==='melee',striking=throwing||melee,shielding=anim&&event.type==='shield',rice=anim&&riceEvent(event);
  const dropStart=balloonDropOnly ? .78 : .90,damageAt=striking?arrival:dropStart;
  const fx=(striking||movingEvent)&&t>=damageAt?clamp((t-damageAt)/(.995-damageAt)):null;
  if(!anim&&!balloonFlight&&aimAction?.kind==='melee'&&aimAction.charging){
   const actor=state.players[state.active],dir=aimAction.direction===-1?-1:1,charge=clamp(Number(aimAction.charge)||1,1,100);
   if(actor){
    const reach=Engine.meleeReach?Engine.meleeReach(charge):lerp(48,106,(charge-1)/99);
    const from=actor.x+dir*17,to=clamp(actor.x+dir*reach,0,W),y=actor.y+5;
    // A short, exact horizontal reach cue on the current support.
    let target=false;
    try{target=preview(state,{kind:'melee',direction:dir,charge:Math.round(charge)}).event.impact?.target!=null;}catch{}
    const col=target?'#8ef1d4':'#fff1b4';
    ctx.save();ctx.strokeStyle='rgba(52,37,54,.64)';ctx.lineWidth=4;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(from,y);ctx.lineTo(to,y);ctx.stroke();
    ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(from,y);ctx.lineTo(to,y);ctx.stroke();
    ctx.fillStyle=col;ctx.beginPath();ctx.moveTo(to,y);ctx.lineTo(to-dir*7,y-4);ctx.lineTo(to-dir*7,y+4);ctx.closePath();ctx.fill();ctx.restore();
   }
  }
  // Flight plans are exactly the public, engine-computed preview. In balloon
  // mode mark every legal station so mouse selection is apparent.
  if(!anim&&!balloonFlight&&aimAction?.kind==='balloon'&&Number.isFinite(aimAction.x)){
   if(this.balloonCache?.state!==state||this.balloonCache?.x!==aimAction.x||this.balloonCache?.platform!==aimAction.platform){
    const legal=availableActions(state).filter(a=>a.kind==='balloon');
    let route=[];
    try{route=preview(state,aimAction).event.moves[0]?.path??[];}catch{}
    this.balloonCache={state,x:aimAction.x,platform:aimAction.platform,legal,route};
   }
   const {legal,route}=this.balloonCache;
   for(const a of legal){
    let z=LANDINGS.find(p=>p.x===a.x&&p.platform===a.platform);if(!z)continue;
    const sel=a.x===aimAction.x&&a.platform===aimAction.platform;
    ctx.save();ctx.strokeStyle=sel?'#b8ffeb':'rgba(224,252,239,.78)';ctx.lineWidth=sel?2.6:1.3;
    ctx.beginPath();ctx.ellipse(z.x,z.y-1,sel?20:13,sel?5.5:3.5,0,0,Math.PI*2);ctx.stroke();ctx.restore();
    if(sel)imageAt(ctx,this.art.props.balloons,z.x,z.y-39,35,Math.sin(time*2)*.04);
   }
   if(route.length){
    ctx.save();ctx.strokeStyle='rgba(178,246,228,.9)';ctx.lineWidth=1.7;ctx.setLineDash([4,6]);ctx.beginPath();
    route.forEach((p,i)=>i===0?ctx.moveTo(p.x,p.y-13):ctx.lineTo(p.x,p.y-13));ctx.stroke();ctx.restore();
   }
  }
  if(!anim&&!balloonFlight&&aimAction?.kind==='airstrike'&&Number.isFinite(aimAction.x)){
   const ax=clamp(Math.round(aimAction.x),0,W);
   if(this.airstrikeCache?.state!==state||this.airstrikeCache?.x!==ax){
    let impact=null;try{impact=preview(state,{kind:'airstrike',weapon:'spring',x:ax}).event.impact;}catch{}
    this.airstrikeCache={state,x:ax,impact};
   }
   const impact=this.airstrikeCache.impact;
   // Dashed overhead lock terminates at the first actual obstruction/target;
   // no guessed path through a cabinet.
   if(ax>edgeL+2&&ax<edgeR-2){
    const endY=impact?.y??edgeB,visibleY=clamp(endY,edgeT+12,edgeB-12),col=impact?.target!=null?'#93f1d9':'#fff2ba';
    ctx.save();ctx.strokeStyle='rgba(57,43,49,.60)';ctx.lineWidth=3.6;ctx.setLineDash([7,6]);ctx.beginPath();ctx.moveTo(ax,edgeT+6);ctx.lineTo(ax,visibleY);ctx.stroke();
    ctx.strokeStyle=col;ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(ax,edgeT+6);ctx.lineTo(ax,visibleY);ctx.stroke();ctx.setLineDash([]);
    if(endY>=edgeT&&endY<=edgeB){
     ctx.lineWidth=1.8;ctx.beginPath();ctx.arc(ax,endY,9,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(ax-14,endY);ctx.lineTo(ax+14,endY);ctx.moveTo(ax,endY-14);ctx.lineTo(ax,endY+14);ctx.stroke();
     label(ctx,impact?.blocked?'家具拦截':impact?.target!=null?'锁定命中':'落点',clamp(ax+58,edgeL+50,edgeR-50),endY-13,col,12.7);
    }else{
     ctx.fillStyle=col;const top=endY<edgeT,dy=top?7:-7;ctx.beginPath();ctx.moveTo(ax,visibleY);ctx.lineTo(ax-6,visibleY+dy);ctx.lineTo(ax+6,visibleY+dy);ctx.closePath();ctx.fill();
    }
    label(ctx,'纸飞机锁定',clamp(ax+57,edgeL+55,edgeR-55),edgeT+24,col,12.5);ctx.restore();
   }
  }
  const activeAssist=Array.isArray(assist)?assist:(assist?.trajectory??[]);
  if(!anim&&aimAction?.kind==='throw'&&activeAssist.length){
   ctx.save();let d=0,prev=activeAssist[0],idx=0;
   for(let i=0;i<activeAssist.length;i++){
    const point=activeAssist[i];d+=Math.hypot(point.x-prev.x,point.y-prev.y);prev=point;
    if(d<15&&idx++)continue;d=0;
    if(point.y<4||point.y>=H-1)continue;
    ctx.globalAlpha=Math.max(.23,1-i/activeAssist.length);
    ring(ctx,point.x,point.y,2.1,2.1,'#fff4d5');
   }
   ctx.restore();
  }

  // The live balloon trace is historical only: no fictional projected path.
  if(balloonFlight?.path?.length>1){
   const trace=balloonFlight.path.slice(-28);ctx.save();ctx.strokeStyle='rgba(192,245,228,.55)';ctx.lineWidth=1.5;ctx.setLineDash([2,6]);ctx.beginPath();trace.forEach((pt,i)=>i?ctx.lineTo(pt.x,pt.y-18):ctx.moveTo(pt.x,pt.y-18));ctx.stroke();ctx.restore();
  }
  const shown=anim?presentationAt(old,state,event,t,balloonDropOnly):balloonFlight?.pickupPreview?{players:state.players.map(p=>p.id===balloonFlight.player?balloonFlight.pickupPreview.player:p),pickups:balloonFlight.pickupPreview.pickups,events:balloonFlight.pickupPreview.events}: {players:state.players,pickups:state.pickups,events:[]};
  const pickups=shown.pickups;
  for(const pack of pickups??[]){
   const bob=Math.sin(time*2.3+(pack.id||0))*2,x=pack.x,y=pack.y-17+bob;
   ring(ctx,x,pack.y-1,14,3,'rgba(25,26,50,.24)');
   glow(ctx,x,y,24,pack.type==='feather'?'rgba(255,188,205,.18)':'rgba(185,240,255,.17)');
   imageAt(ctx,this.art.props.supply,x,y,28);
   const kind=pack.type==='balloon'?'balloons':pack.type;
   if(this.art.props[kind])imageAt(ctx,this.art.props[kind],x+14,y-13,kind==='balloons'?18:16);
   else label(ctx,'+'+(Engine.RULES.healAmount??18),x+14,y-12,'#ffd5de',10);
  }

  for(const p of state.players){
   const prev=old.players.find(q=>q.id===p.id)??p,other=old.players.filter(q=>q.id!==p.id&&q.alive).sort((a,b)=>Math.hypot(a.x-prev.x,a.y-prev.y)-Math.hypot(b.x-prev.x,b.y-prev.y))[0]??p,skin=SKINS.includes(skinNames?.[p.id])?skinNames[p.id]:SKINS.includes(p.name)?p.name:SKINS[p.id%SKINS.length];
   if(!p.alive&&(!anim||!prev.alive))continue;
   const color=THEMES[skin],acted=anim&&event.actor===p.id,live=balloonFlight&&(balloonFlight.player??state.active)===p.id;
   const suspendedArt=this.art.players[skin]?.balloon_suspend;
   const move=anim?event.moves?.find(m=>m.player===p.id):null,damage=anim?(event.damage?.[p.id]??0):0;
   let pos={x:p.x,y:p.y},pose='idle',alpha=1,rot=0,sx=1,sy=1,balloonSide=0,impactLandT=RECOIL_END,face=(other.x-prev.x>=0?1:-1);
   if(live){
    pos={x:balloonFlight.x,y:balloonFlight.y};pose='balloon_suspend';
    const trace=balloonFlight.path??[],last=trace.at(-1),previous=trace.at(-2);rot=last&&previous?clamp((last.x-previous.x)*.006,-.07,.07):0;
    balloonSide=balloonArt(ctx,this.art.props['balloon-single'],pos,rot,edgeL,edgeR,face,(suspendedArt?.naturalHeight??183)*CHARACTER_SCALE,face*((suspendedArt?.headPivot??.5)-(suspendedArt?.footPivot??.5))*(suspendedArt?.naturalWidth??0)*CHARACTER_SCALE);
   }else if(anim){
    pos={x:prev.x,y:prev.y};
    if(acted&&striking){
     face=event.action.direction===-1?-1:event.action.direction===1?1:face;
     pose=melee?(t<.08?'idle':t<arrival-.14?'charge':t<arrival+.16?'swing':'idle'):t<launch*.28?'idle':t<launch?(event.action.weapon!=='pillow'?'aim':'charge'):t<launch+.14?'swing':'idle';
    }
    if(acted&&movingEvent&&move){
     const bm=balloonPose(move,t,balloonDropOnly);
     pos=bm.pos??pos;
     pose=bm.landing?(t<.97?'land':'idle'):t<.06&&!balloonDropOnly?'charge':bm.floating?'balloon_suspend':'airborne';
     if(bm.floating&&t>=.06){rot=Math.sin(t*Math.PI*3)*.035;balloonSide=balloonArt(ctx,this.art.props['balloon-single'],pos,rot,edgeL,edgeR,face,(suspendedArt?.naturalHeight??183)*CHARACTER_SCALE,face*((suspendedArt?.headPivot??.5)-(suspendedArt?.footPivot??.5))*(suspendedArt?.naturalWidth??0)*CHARACTER_SCALE);}
     if(bm.released&&!bm.landing){rot=Math.sin(clamp((t-bm.releaseT)/(bm.landT-bm.releaseT))*Math.PI)*.065*face;}
    }else if(move&&striking&&t>=arrival){
     const rp=recoilPose(event,move,t,arrival),mt=rp.at;pos=rp.pos??pos;impactLandT=rp.landT;
     pose=mt<.19?'hit':mt<1?'airborne':t<Math.min(.98,impactLandT+.15)?'land':'idle';
     if(mt<.72)rot=face*(-.08)*Math.sin(Math.PI*mt/.72);
    }
    if(acted&&shielding)pose=t<.18?'idle':t<.72?'aim':'idle';
    if(damage&&t>=damageAt&&t<damageAt+.075)pose='hit';
    if(!p.alive&&t>.9)alpha=lerp(1,.47,clamp((t-.9)/.1));
   }else{
    if(!p.alive){pose='land';alpha=.48;}
    else if(activePlayer===p.id&&state.winner===null&&aimAction){
     pose=aimAction.kind==='melee'?(aimAction.charging?'charge':'idle'):aimAction.kind==='balloon'?'idle':aimAction.kind==='shield'||aimAction.weapon!=='pillow'?'aim':'charge';
     if(['throw','melee','shield'].includes(aimAction.kind)&&[-1,1].includes(aimAction.direction))face=aimAction.direction;
    }
    if(p.alive&&pose==='idle'){
     // Low-frequency breathing anchored at the foot pivot; no vertical drift.
     const breath=Math.sin(time*1.75+p.id*2.13);sy=1+.014*breath;sx=1-.010*breath;
    }
   }

   const visible=pos.x>=edgeL-100&&pos.x<=edgeR+100&&pos.y>=edgeT-100&&pos.y<=edgeB+150;
   if(!visible){if(p.alive||anim&&prev.alive)offscreen.push({p,prev,pos,color,active:activePlayer===p.id});continue;}
   const assetSet=this.art.players[skin],im=assetSet?.[pose];
   if(!im?.naturalWidth)continue;
   const h=im.naturalHeight*CHARACTER_SCALE*sy,w=im.naturalWidth*CHARACTER_SCALE*sx;
   ctx.save();
   ctx.globalAlpha=.85*alpha;
   // Ground shadows only on the real support below the sprite.
   let ground=ARENA.platforms.filter(z=>pos.x>=z.x1&&pos.x<=z.x2&&z.y>=pos.y-1).sort((a,b)=>a.y-b.y)[0]?.y??ARENA.floor;
   let lift=Math.max(0,ground-pos.y),shadowScale=clamp(1-lift/170,.25,1);
   ring(ctx,pos.x,ground,24*shadowScale,4.1*shadowScale,'rgba(26,28,45,.24)');
   const displayed=shown.players[p.id]??p;
   const protectedNow=displayed.guard>0;
   let umbrellaLabel=null,umbrellaDraw=null;
   if(protectedNow){
    const gd=displayed.guardDirection===-1?-1:1;
    // The held canopy now spans the whole standing silhouette (about 1.2×
    // sprite height) and is drawn ON the guarded side, in front of her.
    // Its direction never flips merely because the camera moves.
    const uh=100,ux=pos.x+gd*34,uy=pos.y-47;
    if(shielding)glow(ctx,ux,uy,55,'rgba(151,237,255,.23)');
    umbrellaDraw={x:ux,y:uy,h:uh,gd,alpha};
    umbrellaLabel={x:clamp(ux+gd*35,edgeL+18,edgeR-18),y:uy-22,guard:displayed.guard,gd};
   }
   ctx.globalAlpha=alpha;
   ctx.translate(pos.x,pos.y+2);ctx.rotate(rot);ctx.scale(face,1);
   sprite(ctx,im,-w*(im.footPivot??.5),-h,w,h);
   ctx.restore();
   if(umbrellaDraw){const u=umbrellaDraw;ctx.save();ctx.globalAlpha=u.alpha*.93;imageAt(ctx,this.art.props.shield,u.x,u.y,u.h,u.gd*.65);ctx.restore();}
   if(umbrellaLabel){
    const z=umbrellaLabel;label(ctx,(z.gd<0?'←':'→')+z.guard,z.x,z.y,'#d4faff',11.5);
   }
   if(p.alive||anim&&prev.alive){
    const active=activePlayer===p.id&&(anim||state.winner===null);
    if(pos.x<edgeL+12||pos.x>edgeR-12||pos.y-40<edgeT+8||pos.y-40>edgeB-8)offscreen.push({p,prev,pos,color,active});
    else{
     const short=(p.name??skin).length>13?(p.name??skin).slice(0,12)+'…':p.name??skin;
     const name=short+' · '+displayed.hp;
     const aerialLabel=live||acted&&movingEvent&&!balloonPose(move,t,balloonDropOnly).landing;
     const side=balloonSide?-balloonSide:pos.x>edgeL+this.viewWidth*.73?-1:1;
     const labelX=aerialLabel?clamp(pos.x+side*(w/2+32),edgeL+53,edgeR-53):clamp(pos.x,edgeL+43,edgeR-43);
     const textY=aerialLabel?pos.y-h+10:pos.y-h-11-(active?2:0);
     onscreen.push({x:labelX,y:textY,name,color,active});
    }
   }
   if(damage>0&&throwing&&event.action?.weapon==='token'&&event.impact?.target!==p.id&&fx!=null){
    // The shared engine records every splash victim. Give only those who
    // actually lost health a deliberately small local droplet burst.
    const z=clamp(fx),seed=(p.id+1)*17;ctx.save();ctx.globalAlpha=(1-z)**1.3;
    for(let j=0;j<4;j++){const a=j*1.7+noise(seed+j),rr=3+12*ease(z),px=pos.x+Math.cos(a)*rr,py=pos.y-37+Math.sin(a)*rr+5*z*z;dropFx(ctx,px,py,a,3.9);}
    ctx.restore();
   }
   if(damage&&fx!=null&&fx<1){
    const fall=Math.max(0,move?.fallDamage??0),direct=Math.max(0,damage-fall),landT=movingEvent?dropStart:impactLandT,late=fall>0&&t>=landT;
    const amount=late?fall:direct;
    if(amount>0){
     const pop=late?clamp((t-landT)/Math.max(.01,1-landT)):clamp(fx/.92),side=pos.x>edgeL+this.viewWidth/2?-1:1,by=pos.y-40-22*ease(pop),bx=clamp(pos.x+side*(w/2+26),edgeL+20,edgeR-20);
     ctx.save();ctx.globalAlpha=1-pop*.65;label(ctx,'−'+amount,bx,by,late?'#ffd1ae':'#ffdfb7',24);
     if(late&&fall>0&&!movingEvent)label(ctx,'坠落',bx,by+17,'#ffe3bb',10.5);ctx.restore();
    }
   }
  }

  // The engine produces the complete discrete flight. This animation never
  // interpolates a fictitious hit or target; only in-between presentation.
  if(throwing&&t>=launch&&t<(rice?RICE_BURST:arrival)){
   let ft=clamp((t-launch)/((rice?RICE_BURST:arrival)-launch)),path=event.trajectory??[],p=sample(path,ft,event.impact);
   if(p){
    if(showTrails&&path.length>1){
     let n=Math.floor(ft*(path.length-1)),from=Math.max(0,n-24);
     ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
     for(let i=from;i<n;i++){
      ctx.strokeStyle='rgba('+(event.action.weapon==='sticky'||event.action.weapon==='token'?'144,230,248':'255,246,215')+','+(.04+.36*((i-from+1)/(n-from+1)))+')';ctx.lineWidth=1+3*((i-from+1)/(n-from+1));
      ctx.beginPath();ctx.moveTo(path[i].x,path[i].y);ctx.lineTo(path[i+1].x,path[i+1].y);ctx.stroke();
     }
     ctx.restore();
    }
    const item=event.action.weapon,isWaterBalloon=item==='token';
    if(isWaterBalloon){
     glow(ctx,p.x,p.y,19,'rgba(124,225,250,.24)');
     imageAt(ctx,this.art.props.token,p.x,p.y,25,ft*7.3*(event.action.direction||1));
    }else if(item==='spring'){
     // Align paper airplane nose with actual successive flight points.
     const prev=sample(path,Math.max(0,ft-.027),p),next=sample(path,Math.min(1,ft+.027),p),angle=Math.atan2(next.y-prev.y,next.x-prev.x);
     imageAt(ctx,this.art.props.spring,p.x,p.y,29,angle);
    }else if(item==='rice'){
     imageAt(ctx,this.art.props.rice,p.x,p.y,29,ft*5.7*(event.action.direction||1));
    }else if(item==='sticky'){
     // The weapon stays in the thrower's token pose. The fired fluid is a
     // short aqua streak, not an airborne water pistol.
     const tail=sample(path,Math.max(0,ft-.065),p);
     ctx.save();ctx.lineCap='round';ctx.strokeStyle='rgba(104,218,248,.8)';ctx.lineWidth=5.6;ctx.beginPath();ctx.moveTo(tail.x,tail.y);ctx.lineTo(p.x,p.y);ctx.stroke();
     ctx.strokeStyle='#d5ffff';ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(lerp(tail.x,p.x,.2),lerp(tail.y,p.y,.2)-1);ctx.lineTo(p.x,p.y-1);ctx.stroke();ctx.restore();
     ring(ctx,p.x,p.y,3,3,'#c9f8ff');
    }
    // If the arc exits the viewport the flight remains readable up top.
    if((p.y<edgeT+3||p.y>edgeB-3)&&p.x>=edgeL+6&&p.x<edgeR-6){
     const top=p.y<edgeT+3,py=top?edgeT+3:edgeB-3,dy=top?8:-8;ctx.fillStyle='rgba(255,239,184,.9)';ctx.beginPath();ctx.moveTo(p.x,py);ctx.lineTo(p.x-5,py+dy);ctx.lineTo(p.x+5,py+dy);ctx.closePath();ctx.fill();
    }
   }
  }
  if(rice&&t>=RICE_BURST&&t<arrival){
   const phase=clamp((t-RICE_BURST)/(arrival-RICE_BURST));
   const burst=event.impact;
   if(burst&&phase<.36){
    ctx.save();ctx.globalAlpha=(1-phase/.36)*.75;const rad=10+phase*86;
    glow(ctx,burst.x,burst.y,rad,'rgba(255,243,214,.54)');
    spike(ctx,burst.x,burst.y,rad*.44,43,'#fff4dc','#c8b49b',7);ctx.restore();
   }
   for(const g of fragmentFrame(event,t)){
    const q=g.pos,prev=g.prev;if(!q||!prev||!Number.isFinite(q.x)||!Number.isFinite(q.y))continue;
    if(g.progress<=1){
     ctx.save();ctx.translate(q.x,q.y);ctx.rotate(Math.atan2(q.y-prev.y,q.x-prev.x));
     ctx.fillStyle='#fff4d7';ctx.strokeStyle='rgba(95,67,47,.55)';ctx.lineWidth=.65;ctx.beginPath();ctx.ellipse(0,0,3.8,1.5,0,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();
    }else if(g.afterImpactFrames<11&&g.f.impact&&(g.f.impact.target!=null||g.f.impact.blocked)){
     const fade=clamp(1-g.afterImpactFrames/11);ctx.save();ctx.globalAlpha=fade;
     spike(ctx,g.f.impact.x,g.f.impact.y,4.5,13,g.f.impact.shield?'#d2f9ff':'#fff6d9',g.f.impact.shield?'#6ba8c6':'#bca17c',4);ctx.restore();
    }
   }
  }
  if(striking&&!rice&&fx!==null&&event.impact)contactFx(ctx,event,fx);
  if(anim||balloonFlight?.pickupPreview){
   for(const p of shown.events??[]){
    const when=anim?pickupMoment(event,p,balloonDropOnly):0;if(anim&&balloonDropOnly&&when===0)continue;
    const v=anim?clamp((t-when)/Math.max(.01,Math.min(.24,1-when))):clamp((balloonFlight.pickupPreview.pathIndex-p.pathIndex)/30);if(v>=1)continue;
    ctx.save();ctx.globalAlpha=1-v*.6;label(ctx,p.type==='feather'&&Number.isFinite(p.after)&&Number.isFinite(p.before)?'+'+(p.after-p.before)+' 羽毛':'+'+({token:'水球',balloon:'气球',spring:'纸飞机',sticky:'水枪',rice:'白米饭',shield:'雨伞',feather:'羽毛'}[p.type]??'补给'),p.x,p.y-29-20*v,'#dcfff0',12);ctx.restore();
   }
  }
  // Resolve names after sprites/effects. Active player wins label placement.
  const used=[];
  for(const tag of onscreen.sort((a,b)=>Number(b.active)-Number(a.active))){
   const size=12.7*tagScale;ctx.font='600 '+size+'px "Microsoft YaHei UI","Noto Sans CJK SC",system-ui,sans-serif';
   const width=ctx.measureText(tag.name).width+10,tx=clamp(tag.x,edgeL+width*.5+4,edgeR-width*.5-4);
   let y=clamp(tag.y,edgeT+(tag.active?29:17),edgeB-12);
   for(let i=0;i<4&&used.some(b=>Math.abs(tx-b.x)<(width+b.w)/2&&Math.abs(y-b.y)<17*tagScale);i++)y=Math.max(edgeT+(tag.active?29:17),y-18*tagScale);
   used.push({x:tx,y,w:width});
   label(ctx,tag.name,tx,y,tag.color,size);
   if(tag.active){
    const py=y-16+Math.sin(time*3.2)*1.7;
    ctx.fillStyle='#fff3b5';ctx.strokeStyle='#3f394e';ctx.lineWidth=1.3;
    ctx.beginPath();ctx.moveTo(tx-6,py-2);ctx.lineTo(tx+6,py-2);ctx.lineTo(tx,py+5);ctx.closePath();ctx.fill();ctx.stroke();
   }
  }
  if(anim){
   const statuses=[],shieldHits=new Map();
   for(const raw of event.status??[]){if(raw.type!=='shield-block')statuses.push(raw);else{const old=shieldHits.get(raw.player);if(old){old.absorbed+=(raw.absorbed??0);old.remaining=raw.remaining;old.impacts.push({x:raw.x,y:raw.y});}else shieldHits.set(raw.player,{...raw,absorbed:raw.absorbed??0,impacts:[{x:raw.x,y:raw.y}]});}}
   statuses.push(...shieldHits.values());
   for(const status of statuses){
    if(!['shield','shield-block','fall-damage'].includes(status.type))continue;
    const start=status.type==='shield' ? .3 : status.type==='fall-damage'?dropStart:arrival,phase=clamp((t-start)/(1-start));
    if(t<start||phase>=1)continue;
    const pp=state.players.find(p=>p.id===status.player),m=event.moves?.find(q=>q.player===status.player);
    if(!pp)continue;
    const po=m&&striking?recoilPose(event,m,t,arrival).pos:pp;
    const word=status.type==='shield-block'?(status.remaining===0?'伞破损 −':'雨伞 −')+(status.absorbed??0):status.type==='fall-damage'?'摔伤！':'撑伞';
    const tx=clamp((status.type==='shield-block'&&Number.isFinite(status.x)?status.x:po.x)+(po.x>edgeL+this.viewWidth/2?-1:1)*40,edgeL+34,edgeR-34);
    if(po.x<edgeL-10||po.x>edgeR+10||po.y-40<edgeT-10||po.y-40>edgeB+10)continue;
    ctx.save();ctx.globalAlpha=1-phase*.7;if(status.type==='shield-block'){for(const hit of status.impacts??[]){if(Number.isFinite(hit.x)&&Number.isFinite(hit.y))umbrellaFx(ctx,hit.x,hit.y,phase,status.remaining===0);}}label(ctx,word,tx,po.y-77-18*phase,'#c6f6ff',14);ctx.restore();
   }
  }
  ctx.restore(); // end world translation
  // Edge cues use the actual clipped viewport in both axes. A diagonal
  // subject appears once, grouped by the dominant out-of-view displacement.
  const edgeGroups={left:[],right:[],top:[],bottom:[]};
  for(const z of offscreen){
   const qx=z.pos.x,qy=z.pos.y-40;
   const dx=qx<edgeL? qx-edgeL : qx>edgeR? qx-edgeR : 0;
   const dy=qy<edgeT? qy-edgeT : qy>edgeB? qy-edgeB : 0;
   if(!dx&&!dy)continue;
   const group=Math.abs(dx)/this.viewWidth>=Math.abs(dy)/this.viewHeight?(dx<0?'left':'right'):(dy<0?'top':'bottom');
   const arrow=dy<0?(dx<0?'↖':dx>0?'↗':'↑'):dy>0?(dx<0?'↙':dx>0?'↘':'↓'):(dx<0?'←':'→');
   edgeGroups[group].push({...z,arrow,dist:Math.round(Math.hypot(dx,dy))});
  }
  for(const group of Object.keys(edgeGroups)){
   const list=edgeGroups[group].sort((a,b)=>Number(b.active)-Number(a.active)||a.dist-b.dist);
   if(!list.length)continue;
   const vertical=group==='top'||group==='bottom',left=group==='left';
   const drawBadge=(z,x,y)=>{
    const txt=z.arrow+' '+(z.p.name?.slice(0,13)??'AI')+' · '+z.dist+'px';
    ctx.font='600 12px "Microsoft YaHei UI",system-ui,sans-serif';const w=ctx.measureText(txt).width+18;x=clamp(x,w*.5+3,this.viewWidth-w*.5-3);const l=x-w*.5;
    ctx.fillStyle='rgba(35,39,57,.86)';ctx.strokeStyle=z.active?'#fff2aa':'rgba(255,255,255,.3)';ctx.lineWidth=1;
    ctx.beginPath();ctx.roundRect(l,y,w,21,6);ctx.fill();ctx.stroke();label(ctx,txt,x,y+10.5,z.color,11.8);
   };
   list.slice(0,2).forEach((z,i)=>{
    const y=vertical?(group==='top'?40:this.viewHeight-31):(this.viewHeight*.5-24+i*24);
    const x=vertical?this.viewWidth*.5+(i===0&&list.length===1?0:i===0?-73:73):left?77:this.viewWidth-77;
    drawBadge(z,x,y);
   });
   if(list.length>2)label(ctx,'另有 '+(list.length-2)+' 位',vertical?this.viewWidth*.5:left?77:this.viewWidth-77,vertical?(group==='top'?72:this.viewHeight-44):this.viewHeight*.5+37,'#f8e4cc',11.5);
  }
  ctx.restore();
 }
}
