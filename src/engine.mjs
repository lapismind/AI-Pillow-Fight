// All rules, including AI previews, use this same module. No I/O or wall clock.
const freeze=x=>Object.freeze(x);
export const ARENA=freeze({width:1800,height:900,floor:830,platforms:freeze([
  freeze({id:'left',art:'bookcase',x1:95,x2:270,y:250,h:580}),
  freeze({id:'leftInner',art:'shelf',x1:350,x2:630,y:480,h:75}),
  freeze({id:'leftSofa',art:'sofa',x1:360,x2:660,y:705,h:125}),
  freeze({id:'center',art:'table',x1:760,x2:1040,y:700,h:130}),
  freeze({id:'rightSofa',art:'sofa',x1:1140,x2:1440,y:705,h:125}),
  freeze({id:'rightInner',art:'shelf',x1:1170,x2:1450,y:480,h:75}),
  freeze({id:'right',art:'bookcase',x1:1530,x2:1705,y:250,h:580}),
  freeze({id:'centerHigh',art:'mezzanine',x1:700,x2:1100,y:230,h:70}),
  freeze({id:'floor',art:'floor',x1:18,x2:1782,y:830,h:70})
])});
export const RULES=freeze({version:'2.2.5',maxTurns:50,feathers:100,healAmount:18,guardDurability:30,fallDamage:12,highFallDamage:25,riceCap:2,riceDamageCap:22,tokenCap:2,balloonCap:3,springCap:2,stickyCap:2,shieldCap:2,pickupCap:11,gravity:.48,maxFrames:200,playerRadius:21,playerHeight:67,moveMinGap:69,pickupDistance:38,gust:.035,balloonFrames:540,balloonSpeed:4,balloonMinY:195,fallThreshold:145,highFallThreshold:360});
export const MELEE=freeze({minReach:48,maxReach:106,verticalReach:40,minKnockback:54,maxKnockback:166,minRecoil:22,maxRecoil:69,knockbackLift:6.2,recoilLift:3.2,damage:8,selfDamage:3});
export function meleeReach(charge){return MELEE.minReach+(MELEE.maxReach-MELEE.minReach)*(charge-1)/99;}
export function meleeDamage(charge){const t=(charge-1)/99;return {target:Math.round(8+10*t),self:Math.round(3+5*t)};}
export const WEAPONS=freeze({
 pillow:freeze({id:'pillow',label:'枕头',damage:8,stock:null,melee:true}),
 token:freeze({id:'token',label:'水球',radius:10,speed:43,damage:24,splashDamage:12,blast:66,knockback:0,stock:'tokens'}),
 spring:freeze({id:'spring',label:'纸飞机',radius:12,speed:16,airstrike:true,damage:20,blast:0,knockback:0,stock:'springs'}),
 sticky:freeze({id:'sticky',label:'水枪',radius:6,speed:24,damage:14,blast:0,knockback:0,stock:'stickies',straight:true,rangeMin:100,rangeMax:290}),
 rice:freeze({id:'rice',label:'米粒炸弹',radius:10,speed:36,damage:0,stock:'rice',burstAt:18,grainDamage:8,grainRadius:4,knockback:0})
});
export const ITEMS=freeze({token:{stock:'tokens',cap:RULES.tokenCap},spring:{stock:'springs',cap:RULES.springCap},sticky:{stock:'stickies',cap:RULES.stickyCap},shield:{stock:'shields',cap:RULES.shieldCap},rice:{stock:'rice',cap:RULES.riceCap},balloon:{stock:'balloons',cap:RULES.balloonCap}});
const R=RULES, W=ARENA;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const q=x=>Math.round(x*1000)/1000;
const p=(x,y)=>({x:q(x),y:q(y)});
const point=(a)=>p(a.x,a.y);
const dist=(ax,ay,bx,by)=>Math.hypot(ax-bx,ay-by);
const srand=(seed)=>{let n=(Number(seed)>>>0)||0x6d2b79f5;return n;};
const next=(st)=>{let n=st.rng>>>0; n^=n<<13;n^=n>>>17;n^=n<<5;st.rng=n>>>0;return st.rng/4294967296;};
const nextSupply=st=>{let n=st.supplyRng>>>0;n^=n<<13;n^=n>>>17;n^=n<<5;st.supplyRng=n>>>0;return st.supplyRng/4294967296;};
const mixedSeed=value=>{let n=value>>>0;n^=n>>>16;n=Math.imul(n,0x7feb352d);n^=n>>>15;n=Math.imul(n,0x846ca68b);n^=n>>>16;return srand(n);};
const windroll=s=>q((next(s)-.5)*.07);
const plat=id=>W.platforms.find(z=>z.id===id);
export const LANDINGS=freeze(W.platforms.flatMap(z=>{if(z.id==='floor')return [42,315,700,1100,1485,1758].map(x=>freeze({platform:z.id,x,y:z.y}));const n=3;return Array.from({length:n},(_,i)=>freeze({platform:z.id,x:Math.round(z.x1+25+(z.x2-z.x1-50)*i/(n-1)),y:z.y}));}));
function copy(s){return {...s, players:s.players.map(a=>({...a})),pickups:s.pickups.map(a=>({...a})),eliminated:s.eliminated.map(a=>[...a]),placements:s.placements.map(a=>[...a]),winners:[...s.winners],qualifiers:[...s.qualifiers],replayCandidates:[...s.replayCandidates],roundPending:[...s.roundPending],supplySlots:[...(s.supplySlots??[])],tiebreaks:s.tiebreaks.map(x=>({...x,candidates:[...x.candidates],selected:[...x.selected]}))};}
function pickupPoint(i,kind,land){return {id:i,x:land.x,y:land.y,type:kind};}
const pickKinds=['token','feather','feather','spring','sticky','shield','rice','rice'];
const aliveOpps=(s,id)=>s.players.filter(a=>a.alive&&a.id!==id);
function nearestEnemy(s,id){let me=s.players[id];return aliveOpps(s,id).sort((a,b)=>dist(me.x,me.y,a.x,a.y)-dist(me.x,me.y,b.x,b.y)||a.hp-b.hp||a.id-b.id)[0];}
// Everyone begins on the floor. Four-person tournament seats are widely separated.
// Eight is an optional crowded mode: six furniture gaps, two central gaps each
// seat two people at 58px centres (body diameter=42); no clipping or start immunity.
function groundSeats(n,seed,seatSwap){
 let r=srand((Number(seed)>>>0)^0xd1b54a35);
 function rnd(){r^=r<<13;r^=r>>>17;r^=r<<5;return (r>>>0)/4294967296;}
 const a=Math.floor(rnd()*17)-8,b=Math.floor(rnd()*17)-8,c=Math.floor(rnd()*17)-8;
 const six=[52+a,315+b,700+c,1100-c,1485-b,1748-a];
 const crowded=[52+a,315+b,681,739,1061,1119,1485-b,1748-a];
 let xs;
 if(n===2)xs=[315+b,1485-b];
 else if(n===4)xs=[315+b,700+c,1100-c,1485-b];
 else if(n===6)xs=six;
 else if(n===8)xs=crowded;
 else if(n===7)xs=crowded.filter((_,i)=>i!==(rnd()<.5?2:5));
 else xs=Array.from({length:n},(_,i)=>six[Math.round(i*5/(n-1))]);
 // Rotate player identity over the physical seat ring with seed; seatSwap mirrors.
 const shift=Math.floor(rnd()*n),ordered=seatSwap?[...xs].reverse():xs;
 return ordered.map((_,i)=>[ordered[(i+shift)%n],W.floor]);
}
export function create(seed=1,{names=['GPT','Claude'],first=0,seatSwap=false,qualify=1}={}){
 if(!Array.isArray(names)||names.length<2||names.length>8)throw new Error('2–8 player names required');
 if(!Number.isInteger(qualify)||qualify<1||qualify>=names.length)throw Error('qualify must be 1..N-1');
 if(!Number.isInteger(first)||first<0||first>=names.length)throw new Error('first player out of range');
 const layout=groundSeats(names.length,seed,seatSwap);
 const s={seed:Number(seed)>>>0,rng:srand(seed),supplyRng:mixedSeed((Number(seed)>>>0)^0xa511e9b3),roundIndex:0,roundSize:names.length,roundCompleted:0,roundPending:names.map((_,id)=>id),supplySlots:[],turn:0,actionIndex:0,movedThisTurn:false,shieldUsedThisTurn:false,maxTurns:names.length===2?R.maxTurns:names.length*16,active:first,qualify,winner:null,resolved:false,resultReason:null,unresolvedSlots:0,replayCandidates:[],winners:[],qualifiers:[],tiebreaks:[],placements:[],eliminated:[],players:names.map((name,id)=>({id,name:String(name).slice(0,24),x:layout[id][0],y:layout[id][1],hp:R.feathers,maxHp:R.feathers,balloons:1,tokens:0,springs:0,stickies:0,shields:0,rice:0,guard:0,guardDirection:1,stuck:0,damageDealt:0,alive:true})),pickups:[],wind:0,nextPickupId:0};
 s.wind=windroll(s);
 return s;
}
// Physical center/feet collision, consistent with the game's rectangular furniture.
function bodyBlocked(x,y){
 return W.platforms.some(z=>z.id!=='floor'&&x>z.x1&&x<z.x2&&y>z.y+.001&&y-R.playerHeight<z.y+z.h-.001);
}
export function balloonTick(s,current,target){
 if(!current||!target||![current.x,current.y,target.x,target.y].every(Number.isFinite))throw Error('invalid balloon position');
 const dx=clamp(target.x,25,W.width-25)-current.x,dy=clamp(target.y,R.balloonMinY,W.floor)-current.y,dist=Math.hypot(dx,dy);
 if(!dist)return point(current);
 const scale=Math.min(1,R.balloonSpeed/dist),tx=q(current.x+dx*scale),ty=q(current.y+dy*scale);
 let x=current.x,y=current.y;
 // Sweep in <=3px increments to avoid tunnelling; slide along a blocking face.
 const n=Math.max(1,Math.ceil(Math.hypot(tx-x,ty-y)/3));
 for(let k=1;k<=n;k++){
  const nx=q(current.x+(tx-current.x)*k/n),ny=q(current.y+(ty-current.y)*k/n);
  if(!bodyBlocked(nx,ny)){x=nx;y=ny;}
  else if(!bodyBlocked(nx,y))x=nx;
  else if(!bodyBlocked(x,ny))y=ny;
 }
 return p(x,y);
}
function validatedBalloonSample(old,raw){
 if(!raw||![raw.x,raw.y].every(Number.isFinite)||raw.x<25||raw.x>W.width-25||raw.y<R.balloonMinY||raw.y>W.floor)throw Error('invalid balloon sample');
 const dest=p(raw.x,raw.y),d=dist(old.x,old.y,dest.x,dest.y),actual=balloonTick(null,old,dest);
 if(d>R.balloonSpeed+.004||dist(dest.x,dest.y,actual.x,actual.y)>.004)throw Error('balloon sample exceeds speed or terrain limit');
 return dest;
}
function validateBalloonPath(s,arr){
 if(!Array.isArray(arr)||arr.length>R.balloonFrames)throw Error('balloon path length');
 let old=point(s.players[s.active]);const result=[];if(arr.length===0)return [old];
 for(const raw of arr){const dest=validatedBalloonSample(old,raw);result.push(dest);old=dest;}
 return result;
}
const VERTICAL_LANES=freeze([52,310,680,1120,1490,1748]);
const ROUTE_CACHE=new Map();
function clearSegment(a,b){
 // Parametric segment intersection with each open solid body rectangle.
 for(const z of W.platforms){
   if(z.id==='floor')continue;
   let lo=0,hi=1,blocked=true;
   for(const [v,d,min,max] of [[a.x,b.x-a.x,z.x1+.001,z.x2-.001],[a.y,b.y-a.y,z.y+.002,z.y+z.h+R.playerHeight-.002]]){
     if(Math.abs(d)<1e-9){if(v<min||v>max){blocked=false;break;}}
     else{let t0=(min-v)/d,t1=(max-v)/d;if(t0>t1)[t0,t1]=[t1,t0];lo=Math.max(lo,t0);hi=Math.min(hi,t1);if(lo>hi){blocked=false;break;}}
   }
   if(blocked&&lo<=hi)return false;
 }
 return true;
}
function routeTo(from,z){
 const key=[from.x,from.y,z.x,z.y].join(':');
 if(ROUTE_CACHE.has(key))return ROUTE_CACHE.get(key);
 const dst=p(z.x,z.y-8),candidates=[[dst],[p(from.x,dst.y),dst],[p(dst.x,from.y),dst]];
 const top=R.balloonMinY;
 for(const sx of VERTICAL_LANES){
  const startSide=p(sx,from.y),up=p(sx,top);
  if(!clearSegment(from,startSide)||!clearSegment(startSide,up))continue;
  for(const tx of VERTICAL_LANES){
   const high=p(tx,top),down=p(tx,dst.y);
   if(clearSegment(high,down)&&clearSegment(down,dst))candidates.push([startSide,up,high,down,dst]);
  }
 }
 let best=null,minFrames=Infinity,minLength=Infinity;
 for(const route of candidates){
  let previous=from,frames=0,length=0,valid=true;
  for(const target of route){if(!clearSegment(previous,target)){valid=false;break;}const d=dist(previous.x,previous.y,target.x,target.y);frames+=Math.ceil(d/R.balloonSpeed);length+=d;previous=target;}
  if(valid&&frames+2<=R.balloonFrames&&(frames<minFrames||frames===minFrames&&length<minLength)){best=route;minFrames=frames;minLength=length;}
 }
 if(ROUTE_CACHE.size>=4096)ROUTE_CACHE.clear();ROUTE_CACHE.set(key,best);return best;
}
export function moveTargets(s){
 const seen=new Set(),out=[];
 const add=(z)=>{const k=z.platform+':'+z.x;if(!seen.has(k)){seen.add(k);out.push(z);}};
 LANDINGS.forEach(add);
 for(const foe of aliveOpps(s,s.active)){
   const surface=W.platforms.find(z=>z.y===foe.y&&foe.x>=z.x1&&foe.x<=z.x2);
   if(!surface)continue;
   for(const d of [-1,1]){
     const x=Math.round(foe.x+d*78);
     if(x>=Math.max(25,surface.x1+1)&&x<=Math.min(W.width-25,surface.x2-1)&&!bodyBlocked(x,surface.y))add({platform:surface.id,x,y:surface.y});
   }
 }
 return out.filter(z=>!bodyBlocked(z.x,z.y)&&routeTo(point(s.players[s.active]),z));
}
export function availableActions(s){
 if(s.winner!==null)return [];
 const a=s.players[s.active], opponents=aliveOpps(s,s.active),out=[];
 for(const direction of [-1,1])for(const charge of [15,45,75,100])out.push({kind:'melee',direction,charge});
 for(const weapon of Object.keys(WEAPONS).filter(w=>WEAPONS[w].stock&&!WEAPONS[w].airstrike&&a[WEAPONS[w].stock]>0))
  for(const direction of [-1,1])
   for(let angle=WEAPONS[weapon].straight?-60:15;angle<=(WEAPONS[weapon].straight?75:85);angle+=WEAPONS[weapon].straight?15:10)
    for(let power=20;power<=100;power+=5)out.push({kind:'throw',weapon,direction,angle,power});
 if(a.springs>0){
   const locks=new Set();for(const enemy of opponents)for(const offset of [-24,-12,0,12,24])locks.add(Math.round(clamp(enemy.x+offset,0,W.width)));
   for(const x of locks)out.push({kind:'airstrike',weapon:'spring',x});
 }
 if(a.shields>0&&!s.shieldUsedThisTurn)for(const direction of [-1,1])out.push({kind:'shield',direction});
 if(!s.movedThisTurn)for(const z of moveTargets(s))if(dist(a.x,a.y,z.x,z.y)>=20&&opponents.every(b=>dist(b.x,b.y,z.x,z.y)>=R.moveMinGap))out.push({kind:'balloon',platform:z.platform,x:z.x});
 out.push({kind:'pass'});
 return out;
}
export function validateAction(s,a){
 if(s.winner!==null)throw new Error('match ended');
 if(!a||typeof a!=='object'||Array.isArray(a))throw new Error('action required');
 const actor=s.players[s.active], opponents=aliveOpps(s,s.active);
 if(a.kind==='melee'){
   if(![-1,1].includes(a.direction)||!Number.isInteger(a.charge)||a.charge<1||a.charge>100)throw Error('melee charge 1..100 and direction ±1 required');
   return {kind:'melee',direction:a.direction,charge:a.charge};
 }
 if(a.kind==='airstrike'){
   if((a.weapon!==undefined&&a.weapon!=='spring')||actor.springs<=0)throw Error('weapon unavailable');
   if(!Number.isInteger(a.x)||a.x<0||a.x>W.width)throw Error('airstrike x must be integer in world bounds');
   return {kind:'airstrike',weapon:'spring',x:a.x};
 }
 if(a.kind==='throw'){
   if(!Object.hasOwn(WEAPONS,a.weapon)||WEAPONS[a.weapon].airstrike||!WEAPONS[a.weapon].stock||actor[WEAPONS[a.weapon].stock]<=0)throw new Error('weapon unavailable');
   if(![-1,1].includes(a.direction)||!Number.isInteger(a.angle)||a.angle<(WEAPONS[a.weapon].straight?-75:15)||a.angle>(WEAPONS[a.weapon].straight?75:85)||!Number.isInteger(a.power)||a.power<20||a.power>100)throw new Error('invalid angle, power 20..100, direction ±1 required');
   return {kind:'throw',weapon:a.weapon,direction:a.direction,angle:a.angle,power:a.power};
 }
 if(a.kind==='pass')return {kind:'pass'};
 if(a.kind==='shield'){
   if(actor.shields<=0||s.shieldUsedThisTurn)throw new Error('shield unavailable');
   if(![-1,1].includes(a.direction))throw Error('shield direction ±1 required');
   return {kind:'shield',direction:a.direction};
 }
 if(a.kind==='balloon'){
   if(s.movedThisTurn)throw new Error('balloon already used this turn');
   if(Array.isArray(a.path))return {kind:'balloon',path:validateBalloonPath(s,a.path)};
   const z=moveTargets(s).find(z=>z.platform===a.platform&&z.x===a.x);
   if(!z||dist(actor.x,actor.y,z.x,z.y)<20||opponents.some(opp=>dist(opp.x,opp.y,z.x,z.y)<R.moveMinGap))throw new Error('landing unavailable');
   return {kind:'balloon',platform:z.platform,x:z.x};
 }
 throw new Error('unknown action');
}
function playerHit(a,x,y,r){return a.alive&&Math.pow((x-a.x)/(R.playerRadius+r),2)+Math.pow((y-(a.y-R.playerHeight/2))/(R.playerHeight/2+r),2)<=1;}
export const UMBRELLA=freeze({extraRadius:10,downRatio:.8,durability:R.guardDurability});
function guardCovers(man,dx,dy){
 return man.guard>0&&((dx>0&&man.guardDirection===-1)||(dx<0&&man.guardDirection===1)||(dy>0&&dy>=UMBRELLA.downRatio*Math.abs(dx)));
}
function projectileTarget(s,x,y,r,dx,dy){
 for(const man of s.players){
   if(!man.alive||man.id===s.active)continue;
   if(guardCovers(man,dx,dy)&&playerHit(man,x,y,r+UMBRELLA.extraRadius))return {x,y,target:man.id,blocked:false,shield:true,incomingX:dx,incomingY:dy};
   if(playerHit(man,x,y,r))return {x,y,target:man.id,blocked:false,incomingX:dx,incomingY:dy};
 }
 return null;
}
function absorb(man,damage,impact,event){
 if(damage<=0||!guardCovers(man,impact.incomingX||0,impact.incomingY||0))return damage;
 const absorbed=Math.min(man.guard,damage);
 man.guard-=absorbed;
 event.status.push({player:man.id,type:'shield-block',x:q(impact.x),y:q(impact.y),absorbed,remaining:man.guard,incomingX:impact.incomingX||0,incomingY:impact.incomingY||0});
 return damage-absorbed;
}
function terrainHit(x,y,r){
 return W.platforms.some(z=>x+r>z.x1&&x-r<z.x2&&y+r>z.y&&y-r<z.y+z.h);
}
// Quantized integration of visible projectile; identical presentation and simulation.
// Ignore firing player initially, then can hit them (e.g. ricochet wind/undershot).
function flight(s,a,record=true,wind=s.wind){
 const me=s.players[s.active],w=WEAPONS[a.weapon],rad=a.angle*Math.PI/180,v=w.straight?w.speed:w.speed*(.28+.72*a.power/100);
 let x=q(me.x+a.direction*26),y=q(me.y-44),vx=q(a.direction*Math.cos(rad)*v),vy=q(-Math.sin(rad)*v),travel=0;
 const maxRange=w.straight?w.rangeMin+(w.rangeMax-w.rangeMin)*(a.power-20)/80:Infinity;
 const trajectory=record?[p(x,y)]:[];
 let impact={x,y,target:null,blocked:false},closest=Infinity;
 for(let frame=1;frame<=R.maxFrames;frame++){
   const oldX=x,oldY=y;if(!w.straight){vx=q(vx+wind);vy=q(vy+(w.gravity||R.gravity));}
   const stepLen=Math.hypot(vx,vy),scale=Math.min(1,(maxRange-travel)/Math.max(.001,stepLen));
   x=q(x+vx*scale);y=q(y+vy*scale);travel+=stepLen*scale;
   const n=Math.max(1,Math.ceil(Math.max(Math.abs(x-oldX),Math.abs(y-oldY))/6));let found=false;
   for(let k=1;k<=n;k++){
      const tx=q(oldX+(x-oldX)*k/n),ty=q(oldY+(y-oldY)*k/n);
      for(const opp of s.players)if(opp.alive&&opp.id!==s.active)closest=Math.min(closest,dist(tx,ty,opp.x,opp.y-R.playerHeight/2));
      impact=projectileTarget(s,tx,ty,w.radius,vx,vy);
      if(impact){found=true;break;}
      if(terrainHit(tx,ty,w.radius)){impact={x:tx,y:ty,target:null,blocked:true,incomingX:vx,incomingY:vy};found=true;break;}
      if(tx< -w.radius||tx>W.width+w.radius||ty<-55||ty>W.height+w.radius){impact={x:tx,y:ty,target:null,blocked:false,incomingX:vx,incomingY:vy};found=true;break;}
   }
   if(found){if(record)trajectory.push(p(impact.x,impact.y));return {trajectory,impact,closest,velocity:{x:vx,y:vy}};}
   if(record)trajectory.push(p(x,y));
   if(w.burstAt&&frame>=w.burstAt)return {trajectory,impact:{x,y,target:null,blocked:false,burst:true,incomingX:vx,incomingY:vy},closest,velocity:{x:vx,y:vy}};
   if(travel>=maxRange-.001)return {trajectory,impact:{x,y,target:null,blocked:false,incomingX:vx,incomingY:vy},closest,velocity:{x:vx,y:vy}};
 }
 return {trajectory,impact:{x,y,target:null,blocked:false,incomingX:vx,incomingY:vy},closest,velocity:{x:vx,y:vy}};
}
// All grains start together at the same burst point. Integer-indexed slots are
// independent deterministic paths; interception uses actual terrain and player state.
function grainFlight(s,origin,vx,vy,record){
 const r=WEAPONS.rice.grainRadius,path=record?[point(origin)]:[];let x=origin.x,y=origin.y,impact={x,y,target:null,blocked:false};
 for(let frame=1;frame<=55;frame++){
   const oldX=x,oldY=y;vy=q(vy+.37);x=q(x+vx);y=q(y+vy);
   const n=Math.max(1,Math.ceil(Math.max(Math.abs(x-oldX),Math.abs(y-oldY))/4));
   for(let k=1;k<=n;k++){
     const tx=q(oldX+(x-oldX)*k/n),ty=q(oldY+(y-oldY)*k/n);
     impact=projectileTarget(s,tx,ty,r,vx,vy);
     if(!impact&&terrainHit(tx,ty,r))impact={x:tx,y:ty,target:null,blocked:true,incomingX:vx,incomingY:vy};
     if(!impact&&(tx<0||tx>W.width||ty< -70||ty>W.height))impact={x:tx,y:ty,target:null,blocked:false,incomingX:vx,incomingY:vy};
     if(impact){if(record)path.push(p(impact.x,impact.y));return {path,impact};}
   }
   if(record)path.push(p(x,y));
 }
 return {path,impact:{x,y,target:null,blocked:false,incomingX:vx,incomingY:vy}};
}
function riceBurst(s,f,event,record){
 const v=f.velocity||{x:0,y:0},origin=point(f.impact);
 // Burst immediately before an obstructing surface, rather than starting inside it.
 if(f.impact.blocked){const k=12/Math.max(1,Math.hypot(v.x,v.y));origin.x=q(origin.x-v.x*k);origin.y=q(origin.y-v.y*k);}
 event.impact={...f.impact,x:origin.x,y:origin.y,burst:true};
 if(record&&event.trajectory.length)event.trajectory[event.trajectory.length-1]=point(origin);
 event.burstIndex=record?Math.max(0,event.trajectory.length-1):0;
 const damages=s.players.map(()=>0),attempted=s.players.map(()=>0);
 for(let i=0;i<9;i++){
   const theta=i*2*Math.PI/9,speed=10+(i%3)*1.5;
   const g=grainFlight(s,origin,q(Math.cos(theta)*speed+v.x*.14),q(Math.sin(theta)*speed+v.y*.10),record);
   let damage=0;
   if(g.impact.target!==null){
     const man=s.players[g.impact.target],remaining=Math.max(0,R.riceDamageCap-attempted[man.id]),raw=Math.min(WEAPONS.rice.grainDamage,remaining);
     attempted[man.id]+=raw;damage=absorb(man,raw,g.impact,event);damages[man.id]+=damage;
   }
   if(record)event.fragments.push({...g,damage});
 }
 // Apply combined grain damage only. All ranged items leave both position and velocity unchanged.
 for(const man of s.players){
   if(damages[man.id]<=0||!man.alive)continue;
   const d=Math.min(man.hp,damages[man.id]);man.hp-=d;man.alive=man.hp>0;event.damage[man.id]+=d;

 }
}
// An airplane comes from the sky at a locked x. Calculate the exact first
// intersection with player ellipses and solid platform tops; no wind/scatter.
export function airstrikeTrajectory(s,x,record=true){
 const r=WEAPONS.spring.radius,startY=-60;
 let impact={x,y:W.floor-r,target:null,blocked:true,platform:'floor'},closest=Infinity;
 for(const z of W.platforms){
   const y=z.y-r;
   if(x+r>z.x1&&x-r<z.x2&&y<impact.y)impact={x,y,target:null,blocked:true,platform:z.id};
 }
 for(const man of s.players){
   if(!man.alive||man.id===s.active)continue;
   const guard=guardCovers(man,0,WEAPONS.spring.speed),extra=guard?UMBRELLA.extraRadius:0;
   const dx=(x-man.x)/(R.playerRadius+r+extra),ry=R.playerHeight/2+r+extra;
   if(Math.abs(dx)>1)continue;
   const y=man.y-R.playerHeight/2-ry*Math.sqrt(Math.max(0,1-dx*dx));
   // A platform on the same exact collision boundary protects the target.
   if(y<impact.y-1e-6||(Math.abs(y-impact.y)<=1e-6&&!impact.blocked&&man.id<impact.target))impact={x,y:q(y),target:man.id,blocked:false,shield:guard,incomingX:0,incomingY:WEAPONS.spring.speed};
 }
 for(const man of s.players)if(man.alive&&man.id!==s.active)closest=Math.min(closest,dist(x,clamp(man.y-R.playerHeight/2,startY,impact.y),man.x,man.y-R.playerHeight/2));
 let trajectory=[];
 if(record){for(let y=startY;y<impact.y;y+=WEAPONS.spring.speed)trajectory.push(p(x,y));trajectory.push(p(x,impact.y));}
 return {trajectory,impact,closest};
}
export function meleeTarget(s,direction,charge){
 const me=s.players[s.active],reach=meleeReach(charge);
 let blocked=false;
 const candidates=aliveOpps(s,s.active).filter(z=>(z.x-me.x)*direction>0&&Math.abs(z.x-me.x)<=reach&&Math.abs(z.y-me.y)<=MELEE.verticalReach).sort((a,b)=>Math.abs(a.x-me.x)-Math.abs(b.x-me.x)||a.id-b.id);
 for(const man of candidates){
   const n=Math.ceil(Math.abs(man.x-me.x)/6);let wall=false;
   for(let i=1;i<n;i++){const t=i/n;if(terrainHit(me.x+(man.x-me.x)*t,me.y-33+(man.y-me.y)*t,2)){wall=true;break;}}
   if(!wall)return {target:man.id,x:q(man.x),y:q(man.y-33),blocked:false,melee:true};
   blocked=true;
 }
 return {target:null,x:q(clamp(me.x+direction*reach,0,W.width)),y:q(me.y-33),blocked,melee:true};
}
function surface(x,fromY,toY){return W.platforms.filter(z=>x>=z.x1&&x<=z.x2&&fromY<=z.y&&z.y<=toY).sort((a,b)=>a.y-b.y)[0];}
function bump(s,id,force,direction,record,lift=MELEE.knockbackLift){
 const man=s.players[id],opps=aliveOpps(s,id),from=point(man),path=record?[from]:[],pickups=[];let pathIndex=0;
 let x=man.x,y=man.y,vx=force/12*direction,vy=-lift;
 for(let f=0;f<80;f++){
  let ny=q(y+vy),nx=q(clamp(x+vx,25,W.width-25));vy=q(vy+.58);vx=q(vx*.90);
  // Avoid ending players on top of each other.
  for(const opp of opps)if(Math.abs(ny-opp.y)<26&&Math.abs(nx-opp.x)<49)nx=q(clamp(opp.x+(x<opp.x?-49:49),25,W.width-25));
  // Solid furniture sides and lower faces stop penetration; top landings are separate.
  for(const z of W.platforms.filter(z=>z.id!=='floor')){
    if(ny>z.y&&ny-R.playerHeight<z.y+z.h){
      if(x<=z.x1&&nx>z.x1&&y>z.y){nx=z.x1-1;vx=0;}
      else if(x>=z.x2&&nx<z.x2&&y>z.y){nx=z.x2+1;vx=0;}
      if(nx>z.x1&&nx<z.x2&&y-R.playerHeight>=z.y+z.h&&ny-R.playerHeight<z.y+z.h){ny=z.y+z.h+R.playerHeight;vy=0;}
    }
  }
  const landing=vy>=0?surface(nx,y,ny):null;
  if(landing){x=nx;y=landing.y;pathIndex++;if(record)path.push(p(x,y));break;}
  x=nx;y=Math.min(ny,W.floor);pathIndex++;if(record)path.push(p(x,y));
  if(y>=W.floor)break;
  man.x=x;man.y=y;pickups.push(...collectMan(s,man,{phase:'recoil',pathIndex}));
 }
 man.x=x;man.y=y;
 const fallHeight=Math.max(0,man.y-from.y);const fallDamage=Math.min(man.hp,fallHeight>R.highFallThreshold?R.highFallDamage:fallHeight>R.fallThreshold?R.fallDamage:0);man.hp-=fallDamage;man.alive=man.hp>0;
 if(dist(from.x,from.y,man.x,man.y)>.0001)pickups.push(...collectMan(s,man,{phase:'landing',pathIndex}));
 return {player:id,from,to:point(man),path,fallHeight:q(fallHeight),fallDamage,pickups};
}
// Canonical AI movement is an actual shared-tick path to a safe release point.
function canonicalBalloonPath(s,a){
 const from=point(s.players[s.active]),z=moveTargets(s).find(z=>z.platform===a.platform&&z.x===a.x),points=z&&routeTo(from,z);
 if(!points)throw Error('balloon landing cannot be reached within flight budget');
 let prev=from,path=[];
 for(const target of points){
  for(let n=0;path.length<R.balloonFrames&&dist(prev.x,prev.y,target.x,target.y)>.0001&&n<R.balloonFrames;n++){
   const next=balloonTick(s,prev,target);
   if(dist(prev.x,prev.y,next.x,next.y)<.0001)break;
   path.push(next);prev=next;
  }
  if(dist(prev.x,prev.y,target.x,target.y)>.0001)throw Error('safe route integration failed');
 }
 return path.length?path:[from];
}
function collectMan(s,man,{phase='landing',pathIndex=0}={}){
 if(!man.alive)return [];
 let events=[];
 for(let i=0;i<s.pickups.length;){
  const z=s.pickups[i];if(dist(man.x,man.y,z.x,z.y)>=R.pickupDistance){i++;continue;}
  let stock,before,after;
  if(z.type==='feather'){if(man.hp>=man.maxHp){i++;continue;}stock='hp';before=man.hp;man.hp=Math.min(man.maxHp,man.hp+R.healAmount);after=man.hp;}
  else{const item=ITEMS[z.type];if(!item||z.type==='balloon'||man[item.stock]>=item.cap){i++;continue;}stock=item.stock;before=man[stock];man[stock]++;after=man[stock];}
  s.pickups.splice(i,1);events.push({player:man.id,id:z.id,type:z.type,x:z.x,y:z.y,at:point(man),phase,pathIndex,stock,before,after});
 }
 return events;
}
export function createBalloonPickupPreview(s){
 if(s.winner!==null||s.movedThisTurn)throw Error('balloon unavailable');
 return {player:{...s.players[s.active]},pickups:s.pickups.map(z=>({...z})),events:[],pathIndex:0};
}
export function advanceBalloonPickup(preview,position){
 if(preview.pathIndex>=R.balloonFrames)throw Error('balloon path length');
 const dest=validatedBalloonSample(point(preview.player),position);
 const next={player:{...preview.player,...dest},pickups:preview.pickups.map(z=>({...z})),events:[...preview.events],pathIndex:preview.pathIndex+1};
 next.events.push(...collectMan(next,next.player,{phase:'flight',pathIndex:next.pathIndex}));return next;
}
export function previewBalloonPickup(s,path){
 let current=createBalloonPickupPreview(s);
 for(const position of validateBalloonPath(s,path))current=advanceBalloonPickup(current,position);
 return current;
}
function balloon(s,a,record){
 const man=s.players[s.active],from=point(man),fly=a.path||canonicalBalloonPath(s,a),path=record?[from]:[],events=[];let pathIndex=0;
 for(const z of fly){man.x=z.x;man.y=z.y;pathIndex++;events.push(...collectMan(s,man,{phase:'flight',pathIndex}));if(record)path.push(z);}
 const release=point(man),releaseIndex=pathIndex;
 // Straight fall until the nearest supporting surface. Choose a free spot if occupied.
 let surfaceHit=W.platforms.filter(z=>release.x>=z.x1&&release.x<=z.x2&&release.y<=z.y+.01).sort((a,b)=>a.y-b.y)[0]||W.platforms.at(-1);
 let destX=release.x;
 const nearby=aliveOpps(s,man.id).filter(z=>Math.abs(z.y-surfaceHit.y)<25&&Math.abs(z.x-destX)<49);
 if(nearby.length){
   const options=[destX-50,destX+50,destX-100,destX+100].filter(x=>x>=Math.max(25,surfaceHit.x1+1)&&x<=Math.min(W.width-25,surfaceHit.x2-1)&&aliveOpps(s,man.id).every(z=>Math.abs(z.y-surfaceHit.y)>=25||Math.abs(z.x-x)>=49));
   if(options.length)destX=options[0];
 }
 let y=release.y,vy=0,fallHeight=Math.max(0,surfaceHit.y-y);
 while(y<surfaceHit.y-.001){
  vy=q(vy+.85);y=Math.min(surfaceHit.y,q(y+vy));
  const z=p(release.x+(destX-release.x)*((y-release.y)/Math.max(.001,fallHeight)),y);pathIndex++;if(record)path.push(z);
  if(y<surfaceHit.y-.001){man.x=z.x;man.y=z.y;events.push(...collectMan(s,man,{phase:'fall',pathIndex}));}
 }
 if(fallHeight<=.001&&Math.abs(release.x-destX)>.005){pathIndex++;if(record)path.push(p(destX,surfaceHit.y));}
 man.x=q(destX);man.y=surfaceHit.y;
 const fallDamage=Math.min(man.hp,fallHeight>R.highFallThreshold?R.highFallDamage:fallHeight>R.fallThreshold?R.fallDamage:0);
 man.hp-=fallDamage;man.alive=man.hp>0;
 events.push(...collectMan(s,man,{phase:'landing',pathIndex}));
 man.balloons=0;s.movedThisTurn=true;
 return {player:man.id,from,to:point(man),path,releaseIndex,fallHeight:q(fallHeight),fallDamage,pickups:events};
}
function regenerate(s,event){
 if(s.pickups.length>=R.pickupCap)return; // Existing supplies remain until picked.
 const candidates=LANDINGS.filter(z=>s.players.every(a=>!a.alive||dist(a.x,a.y,z.x,z.y)>=R.pickupDistance+1)&&s.pickups.every(a=>dist(a.x,a.y,z.x,z.y)>R.pickupDistance*1.4));
 if(!candidates.length)return;
 const z=candidates[Math.floor(nextSupply(s)*candidates.length)];
 const item=pickupPoint(s.nextPickupId++,pickKinds[Math.floor(nextSupply(s)*pickKinds.length)],z);
 s.pickups.push(item);event.spawned.push({...item,round:s.roundIndex,slot:s.roundCompleted});
}
function startRound(s,actual){
 const alive=s.players.filter(a=>a.alive).map(a=>a.id);
 s.roundIndex++;s.roundPending=alive;s.roundSize=alive.length;s.roundCompleted=0;s.supplySlots=[];
 if(actual&&s.roundIndex>0){
   const slots=alive.map((_,i)=>i+1);
   for(let n=0;n<Math.ceil(alive.length/2);n++){const i=Math.floor(nextSupply(s)*slots.length);s.supplySlots.push(slots.splice(i,1)[0]);}
   s.supplySlots.sort((a,b)=>a-b);
 }
}
function advanceRound(s,actor,actual,event){
 s.roundCompleted++;
 s.roundPending=s.roundPending.filter(id=>id!==actor&&s.players[id].alive);
 const completed=s.roundPending.length===0;
 // Round 0 intentionally empty. Future slots/places never computed in public estimates.
 if(actual&&s.roundIndex>0&&s.winner===null){
   let due=s.supplySlots.filter(slot=>slot<=s.roundCompleted||completed);
   s.supplySlots=s.supplySlots.filter(slot=>!due.includes(slot));
   for(let i=0;i<due.length;i++)regenerate(s,event);
 }
 if(completed&&s.winner===null)startRound(s,actual);
}
function end(s){
 const alive=s.players.filter(a=>a.alive).map(a=>a.id);
 if(alive.length>s.qualify&&s.turn<s.maxTurns)return;
 s.placements=[...(alive.length?[alive]:[]),...s.eliminated.slice().reverse()];
 s.winners=[];s.qualifiers=[];s.tiebreaks=[];s.replayCandidates=[];s.unresolvedSlots=0;
 if(alive.length===s.qualify){
   s.resolved=true;s.resultReason=s.qualify===1?'survivor':'qualified';s.winners=[...alive];s.qualifiers=[...alive];
   s.winner=s.qualify===1?alive[0]:'draw';return;
 }
 // Groups describe survival chronology only; never split a simultaneous elimination group.
 s.resolved=false;s.winner='draw';
 if(alive.length>s.qualify){s.resultReason='turn-limit';s.replayCandidates=[...alive];s.unresolvedSlots=s.qualify;}
 else {
   s.resultReason=alive.length===0?'double-ko':'qualification-tie';
   s.qualifiers=[...alive];s.winners=[...alive];s.unresolvedSlots=s.qualify-alive.length;
   s.replayCandidates=[...(s.eliminated.at(-1)||[])];
 }
}
function resolve(old,action,record=true,mode="actual",gust=0){
 const s=copy(old); const a=validateAction(s,action),actor=s.active;const me=s.players[actor];
 const event={type:a.kind==='airstrike'?'throw':a.kind,actor,action:a,trajectory:[],impact:null,damage:s.players.map(()=>0),moves:[],status:[],fragments:[],burstIndex:null,pickup:null,pickups:[],spawned:[],winner:null,summary:'',closest:0};
 if(a.kind==='melee'){
   const impact=meleeTarget(s,a.direction,a.charge);event.impact=impact;
   if(impact.target!==null){
     const man=s.players[impact.target],tier=meleeDamage(a.charge);let d=tier.target;
     event.status.push({player:actor,type:'contact',target:man.id});
     d=Math.min(man.hp,d);man.hp-=d;man.alive=man.hp>0;event.damage[man.id]=d;
     const t=(a.charge-1)/99,force=MELEE.minKnockback+(MELEE.maxKnockback-MELEE.minKnockback)*t,recoil=MELEE.minRecoil+(MELEE.maxRecoil-MELEE.minRecoil)*t;
     if(d>0){const move=bump(s,man.id,force,a.direction,record);event.moves.push(move);event.pickups.push(...move.pickups);event.damage[man.id]+=move.fallDamage;}
     const selfD=Math.min(me.hp,tier.self);me.hp-=selfD;me.alive=me.hp>0;event.damage[actor]=selfD;
     const selfMove=bump(s,actor,recoil,-a.direction,record,MELEE.recoilLift);event.moves.push(selfMove);event.pickups.push(...selfMove.pickups);event.damage[actor]+=selfMove.fallDamage;
     event.summary='枕头命中！双方承受冲击。';
     if(event.moves.some(m=>m.fallDamage))event.summary+=' 坠落损失羽毛！';
   }else event.summary=impact.blocked?'被家具挡住了。':'枕头挥空！';
 }else if(a.kind==='throw'||a.kind==='airstrike'){
   const w=WEAPONS[a.weapon];if(w.stock)me[w.stock]--;
   const actualWind=a.kind==='airstrike'||w.straight?0:q(s.wind+(mode==="actual"?(next(s)*2-1)*R.gust:gust));
   const f=a.kind==='airstrike'?airstrikeTrajectory(s,a.x,record):flight(s,a,record,actualWind);Object.assign(event,{trajectory:f.trajectory,impact:f.impact,closest:f.closest,wind:actualWind});
   if(a.weapon==='rice'){riceBurst(s,f,event,record);}
   else for(const man of s.players){
     let d=f.impact.target===man.id?w.damage:0;
     if(a.weapon==='token'&&d===0&&dist(f.impact.x,f.impact.y,man.x,man.y-32)<=w.blast)d=w.splashDamage;
     if(!man.alive||man.id===actor)continue;
     const incoming=f.impact.target===man.id?f.impact:{...f.impact,incomingX:man.x-f.impact.x,incomingY:man.y-33-f.impact.y};
     d=absorb(man,d,incoming,event);
     if(d>0){
       d=Math.min(man.hp,d);man.hp-=d;man.alive=man.hp>0;event.damage[man.id]=d;

     }
   }
   const enemyHit=event.damage.some((d,id)=>id!==actor&&d>0);
   if(enemyHit)event.summary=event.damage[actor]?'双方中招！':'命中！';
   else if(event.damage[actor])event.summary='打到自己了！';
   else if(event.status.some(x=>x.type==='shield-block'))event.summary='雨伞挡住了攻击！';
   else event.summary=f.impact.blocked?'被家具挡住了。':'擦身而过！';
   if(a.weapon==='rice')event.summary='米粒炸开！ '+event.summary;

 }else if(a.kind==='shield'){me.shields--;me.guard=R.guardDurability;me.guardDirection=a.direction;s.shieldUsedThisTurn=true;event.status.push({player:actor,type:'shield',direction:a.direction,remaining:me.guard,x:me.x,y:me.y-33.5});event.summary='雨伞就绪！';}
 else if(a.kind==='balloon'){const move=balloon(s,a,record);event.moves.push(move);event.pickups.push(...move.pickups);event.damage[actor]=move.fallDamage;event.summary=move.fallDamage?'落得太高，摔掉'+move.fallDamage+'根羽毛！':'气球转移！';}
 else{event.summary='结束回合。';}
 // Sticky prevents only the affected player's next action; then wears off.
 if(a.kind!=='balloon'&&me.stuck){me.stuck=0;event.status.push({player:actor,type:'sticky-end'});}
 event.pickup=event.pickups[0]??null;
 me.damageDealt+=event.damage.reduce((sum,d,id)=>id===actor?sum:sum+d,0);
 const ko=s.players.filter(m=>old.players[m.id].alive&&!m.alive).map(m=>m.id);
 if(ko.length)s.eliminated.push(ko);
 event.eliminated=ko;
 s.actionIndex++;
 if((a.kind!=='balloon'&&a.kind!=='shield')||!me.alive){
   s.turn++;end(s);advanceRound(s,actor,mode==='actual',event);if(s.winner===null){
      let next=actor;do{next=(next+1)%s.players.length;}while(!s.players[next].alive);
      s.active=next;s.movedThisTurn=false;s.shieldUsedThisTurn=false;s.players[next].balloons=1;
      if(mode==='actual')s.wind=windroll(s);
   }
 }
 event.winner=s.winner;event.resultReason=s.resultReason;event.resolved=s.resolved;
 return {state:s,event};
}
export function step(s,a){if(!Number.isInteger(s?.seed)||!Number.isInteger(s?.rng)||!Number.isInteger(s?.supplyRng)||!Array.isArray(s?.supplySlots))throw Error('authoritative referee state required');return resolve(s,a,true);}
export function preview(s,a){const result=resolve(s,a,true,"estimate");return {state:observe(result.state),event:result.event};}
export function observe(s){const {rng,seed,supplyRng,supplySlots,...publicState}=copy(s);return publicState;}
export function evaluate(s,action){
 const {state:n,event:e}=resolve(s,action,false,"estimate"),i=s.active,m=s.players[i],nm=n.players[i],opponents=aliveOpps(s,i);
 const hitId=e.impact?.target;
 const o=opponents.find(z=>z.id===hitId)||opponents.find(z=>e.damage[z.id]>0)||nearestEnemy(s,i),j=o.id,no=n.players[j];
 const foeDamage=z=>z.damage.reduce((sum,val,id)=>id===i?sum:sum+val,0);
 const meleeAvailable=opponents.some(z=>{
 const m2=n.players[z.id];return m2.alive&&Math.abs(m2.y-nm.y)<=MELEE.verticalReach&&Math.abs(m2.x-nm.x)<=MELEE.maxReach&&Math.abs(m2.x-nm.x)>0;
 })?1:0;
 const hasRanged=nm.tokens+nm.springs+nm.stickies+nm.rice>0?1:0,publicPickups=n.pickups.filter(z=>s.pickups.some(old=>old.id===z.id));
 const supplyDistance=publicPickups.filter(z=>z.type==='feather'&&nm.hp<nm.maxHp||['token','spring','sticky','rice'].includes(z.type)&&nm[ITEMS[z.type].stock]<ITEMS[z.type].cap).reduce((best,z)=>Math.min(best,dist(z.x,z.y,nm.x,nm.y)),2000);
 const enemyHealTotal=opponents.reduce((sum,a)=>sum+Math.max(0,n.players[a.id].hp-a.hp+e.damage[a.id]),0);
 const ownDamage=e.damage[i],enemyDamage=foeDamage(e),variants=action.kind==='throw'&&!WEAPONS[action.weapon].straight?[resolve(s,action,false,"estimate",-R.gust*.72).event, e, resolve(s,action,false,"estimate",R.gust*.72).event]:[e];
 return {
 enemyDamage:enemyDamage/20,ownDamage:ownDamage/20,meleeAvailable,hasRanged,supplyNear:1-supplyDistance/2000,meleeAction:action.kind==='melee'?1:0,charge:(action.charge||0)/100,expectedDamage:variants.reduce((v,z)=>v+foeDamage(z),0)/variants.length/20,expectedOwnDamage:variants.reduce((v,z)=>v+z.damage[i],0)/variants.length/20,hitRobustness:variants.filter(z=>foeDamage(z)>0).length/variants.length,healthGain:(nm.hp-m.hp+ownDamage)/20,enemyHeal:enemyHealTotal/20,
 win:n.qualifiers.includes(i)&&n.winner!==null?1:0,eliminations:opponents.filter(a=>!n.players[a.id].alive).length,aliveCount:s.players.filter(a=>a.alive).length,loss:(!nm.alive&&!n.replayCandidates.includes(i))||(n.resolved&&n.winner!==null&&!n.winners.includes(i))?1:0,draw:n.winner!==null&&!n.resolved?1:0,
 tokenCost:action.kind==='throw'&&action.weapon==='token'?1:0,
 balloonCost:action.kind==='balloon'?1:0,
 springCost:action.kind==='airstrike'?1:0,
 stickyCost:action.kind==='throw'&&action.weapon==='sticky'?1:0,
 shieldCost:action.kind==='shield'?1:0,
 guards:(nm.guard-m.guard)/R.guardDurability,enemyGuardUsed:(o.guard-no.guard)/R.guardDurability,enemyStuck:no.stuck-o.stuck,
 springGain:nm.springs-m.springs+(action.kind==='airstrike'?1:0),
 stickyGain:nm.stickies-m.stickies+(action.kind==='throw'&&action.weapon==='sticky'?1:0),
 shieldGain:nm.shields-m.shields+(action.kind==='shield'?1:0),
 riceCost:action.kind==='throw'&&action.weapon==='rice'?1:0,riceGain:nm.rice-m.rice+(action.kind==='throw'&&action.weapon==='rice'?1:0),
 knockback:Math.abs(no.x-o.x)/200,enemyHeightLoss:(no.y-o.y)/100,
 tokenGain:nm.tokens-m.tokens+(action.kind==='throw'&&action.weapon==='token'?1:0),
 balloonGain:0,
 highGround:(m.y-nm.y)/100,spread:Math.abs(nm.x-no.x)/100,
 nearPickup:publicPickups.length?Math.max(0,1-Math.min(...publicPickups.map(z=>dist(z.x,z.y,nm.x,nm.y)))/200):0,
 closest:(Number.isFinite(e.closest)?Math.min(300,e.closest):300)/300,
 centre:1-Math.abs(nm.x-W.width/2)/(W.width/2),
 turn:s.turn/s.maxTurns,hp:m.hp/R.feathers,enemyHp:o.hp/R.feathers,tokens:m.tokens,balloons:m.balloons,springs:m.springs,stickies:m.stickies,shields:m.shields,rice:m.rice,guard:m.guard/R.guardDurability,stuck:m.stuck,enemyShield:o.guard/R.guardDurability,enemyBalloon:o.balloons,wind:s.wind,
 selfX:m.x/W.width,selfY:m.y/W.height,enemyX:o.x/W.width,enemyY:o.y/W.height,
 resultX:nm.x/W.width,resultY:nm.y/W.height,angle:(action.angle||0)/90,power:(action.power||0)/100,direction:action.direction||0,
 airstrike:action.kind==='airstrike'?1:0,lockX:action.kind==='airstrike'?action.x/W.width:0,moved:action.kind==='balloon'?1:0,passed:action.kind==='pass'?1:0,moveAdvantage:(Math.min(...opponents.map(b=>dist(m.x,m.y,b.x,b.y)))-Math.min(...opponents.map(b=>dist(nm.x,nm.y,n.players[b.id].x,n.players[b.id].y))))/300,blocked:e.impact?.blocked?1:0
 };
}

// Contest policies are plain data, never downloadable/evaluated host code. Each
// policy is a bounded decision program scoring the same finite candidate set.
export const FEATURE_NAMES=freeze(Object.keys(evaluate(create(1),{kind:'melee',direction:1,charge:100})));
export const SDK=freeze({version:1,maxNodes:96,maxDepth:10,maxCandidates:26*17*2+35+LANDINGS.length+14+8+3,scoreLimit:1e8});
const math=freeze({
 '+':{n:2,f:(a,b)=>a+b},'-':{n:2,f:(a,b)=>a-b},'*':{n:2,f:(a,b)=>a*b},'/':{n:2,f:(a,b)=>Math.abs(b)<1e-9?0:a/b},
 min:{n:2,f:Math.min},max:{n:2,f:Math.max},abs:{n:1,f:Math.abs},neg:{n:1,f:a=>-a},
 '>':{n:2,f:(a,b)=>a>b?1:0},'<':{n:2,f:(a,b)=>a<b?1:0},'>=':{n:2,f:(a,b)=>a>=b?1:0},'<=':{n:2,f:(a,b)=>a<=b?1:0},
 eq:{n:2,f:(a,b)=>Math.abs(a-b)<1e-9?1:0},
 and:{n:2,f:(a,b)=>a&&b?1:0},or:{n:2,f:(a,b)=>a||b?1:0},not:{n:1,f:a=>a?0:1},
 if:{n:3,f:(c,y,n)=>c?y:n},clamp:{n:3,f:(x,a,b)=>clamp(x,Math.min(a,b),Math.max(a,b))}
});
export const BASELINE_POLICY=freeze({version:1,name:'基础策略（非模型）',
 // Weighted features and bounded conditional expression both supported.
 weights:freeze({enemyDamage:25,ownDamage:-18,expectedDamage:70,expectedOwnDamage:-22,hitRobustness:15,meleeAvailable:8,healthGain:58,enemyHeal:-15,win:110,eliminations:42,loss:-160,draw:10,tokenCost:-12,balloonCost:-2,passed:-100,moveAdvantage:12,springCost:-8,stickyCost:-7,shieldCost:-10,guards:22,riceCost:-10,riceGain:26,enemyGuardUsed:10,enemyStuck:9,springGain:32,stickyGain:30,shieldGain:12,knockback:20,enemyHeightLoss:12,tokenGain:48,balloonGain:10,highGround:10,nearPickup:4,spread:-.7,closest:-3,centre:1.4}),
 expression:['+', ['if',['and',['eq','enemyDamage',0],['eq','moved',1]],['if',['<','hp',.4],['+', ['*','supplyNear',42],['*','hasRanged',40]],['+', ['*','meleeAvailable',30],['*','hasRanged',18]]],0], ['if',['and',['eq','meleeAction',1],['eq','enemyDamage',0]],-50,0]]
});
export function compilePolicy(policy){
 if(!policy||policy.version!==SDK.version||typeof policy!=='object'||Array.isArray(policy))throw new Error('policy must be JSON object with version 1');
 if(Object.keys(policy).some(k=>!['version','name','weights','expression'].includes(k)))throw new Error('unknown policy field');
 const weights=policy.weights??{};if(!weights||typeof weights!=='object'||Array.isArray(weights))throw new Error('weights must be object');
 const entries=Object.entries(weights);
 for(const [k,v] of entries)if(!FEATURE_NAMES.includes(k)||typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>10000)throw new Error('invalid weight '+k);
 let nodes=0;
 const cap=v=>clamp(Number.isFinite(v)?v:0,-SDK.scoreLimit,SDK.scoreLimit);
 function walk(e,d=0){
   if(++nodes>SDK.maxNodes||d>SDK.maxDepth)throw new Error('expression budget exceeded');
   if(typeof e==='number'&&Number.isFinite(e)&&Math.abs(e)<=10000)return ()=>e;
   if(typeof e==='string'&&FEATURE_NAMES.includes(e))return f=>f[e];
   if(!Array.isArray(e)||typeof e[0]!=='string'||!Object.hasOwn(math,e[0])||e.length!==math[e[0]].n+1)throw new Error('invalid expression node');
   const op=math[e[0]],args=e.slice(1).map(c=>walk(c,d+1));
   return features=>cap(op.f(...args.map(fn=>fn(features))));
 }
 const expression=walk(policy.expression??0);
 return f=>cap(entries.reduce((n,[k,v])=>n+v*f[k],0)+expression(f));
}
// Tie order is canonical; mirror directional enumeration by the side of the active player
// so an exact symmetry doesn't automatically prefer west.
function rank(s,action){
 const a=s.players[s.active],b=nearestEnemy(s,s.active);
 if(action.kind==='pass')return 4;
 if(action.kind==='melee')return (action.direction===Math.sign(b.x-a.x)?0:1)+(100-action.charge)*.001;
 if(action.kind==='shield')return 3;
 if(action.kind==='airstrike')return .3+Math.abs(action.x-b.x)*.0001;
 if(action.kind==='balloon')return Math.abs(action.x-W.width/2)*.001+2;
 return (action.direction===Math.sign(b.x-a.x)?0:1)+ (action.weapon==='pillow'?0:.2)+action.power*.001+action.angle*.00001;
}
export function choosePolicy(s,policy=BASELINE_POLICY){
 const score=typeof policy==='function'?policy:compilePolicy(policy);let best=null,bestScore=-Infinity,bestRank=Infinity;
 for(const a of availableActions(s)){
   const f=evaluate(s,a),value=score(f),r=rank(s,a);
   if(value>bestScore+1e-9||(Math.abs(value-bestScore)<1e-9&&r<bestRank)){best=a;bestScore=value;bestRank=r;}
 }
 return best;
}
const baseline=compilePolicy(BASELINE_POLICY);
export const chooseBaseline=s=>choosePolicy(s,baseline);
