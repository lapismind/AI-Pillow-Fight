import assert from 'node:assert/strict';
import fs from 'node:fs';
import {create,step,preview,observe,chooseBaseline,compilePolicy,evaluate,availableActions,validateAction,LANDINGS,ARENA,SDK,RULES,WEAPONS,BASELINE_POLICY,balloonTick,MELEE,meleeDamage,meleeReach,moveTargets,createBalloonPickupPreview,advanceBalloonPickup,previewBalloonPickup} from '../src/engine.mjs';
import {runMatch,runFreeForAll,verifyReplay} from './contest.mjs';
const roster=['GPT','Claude','DeepSeek','Gemini','Grok','Qwen','Kimi','GLM'];
let tests=0,cornered=0;
const check=(v,m)=>{assert.ok(v,m);tests++;},eq=(a,b,m)=>{assert.deepEqual(a,b,m);tests++;},throws=(f,re,m)=>{assert.throws(f,re,m);tests++;},clone=x=>JSON.parse(JSON.stringify(x));
const started=performance.now();
function invariant(s){
 check(s.players.length>=2&&s.players.length<=8,'participant count');
 check(s.pickups.length<=RULES.pickupCap,'pickup cap');
 check(s.turn<=s.maxTurns&&s.actionIndex<=s.maxTurns*3,'action cap');
 check(s.winner!==null||s.players[s.active].alive,'active living');
 for(const a of s.players){
  check(Number.isFinite(a.x)&&a.x>=25&&a.x<=ARENA.width-25,'position bounds');
  check(Number.isFinite(a.y)&&ARENA.platforms.some(z=>a.y===z.y&&a.x>=z.x1&&a.x<=z.x2),'landed on surface');
  check(!ARENA.platforms.some(z=>z.id!=='floor'&&a.x>z.x1&&a.x<z.x2&&a.y>z.y+.001&&a.y-RULES.playerHeight<z.y+z.h-.001),'no body through solid furniture');
  check(a.hp>=0&&a.hp<=RULES.feathers&&a.alive===(a.hp>0),'HP bounded');
  check(a.tokens>=0&&a.tokens<=RULES.tokenCap&&a.springs>=0&&a.springs<=RULES.springCap&&a.stickies>=0&&a.stickies<=RULES.stickyCap&&a.shields>=0&&a.shields<=RULES.shieldCap&&a.rice>=0&&a.rice<=RULES.riceCap,'stock bounds');
  check(a.guard>=0&&a.guard<=RULES.guardDurability&&[-1,1].includes(a.guardDirection)&&[0,1].includes(a.stuck)&&[0,1].includes(a.balloons),'status bounded');
 }
}
let s=create(12345),initial=clone(s);
eq(create(12345),initial,'deterministic setup');eq(s.players.map(a=>a.hp),[100,100],'equal start HP');
check(s.players.every(a=>a.y===ARENA.floor),'duel floor start');
const mirror=create(12345,{seatSwap:true});eq(s.players.map((a,i)=>a.x+mirror.players[i].x),[ARENA.width,ARENA.width],'mirror');
eq(create(12345,{names:roster,first:7}).players.length,8,'FFA participant count');
for(let seed=1;seed<=24;seed++)for(let n=2;n<=8;n++){
 const st=create(seed,{names:roster.slice(0,n)}),xs=st.players.map(a=>a.x).sort((a,b)=>a-b);
 check(st.players.every(a=>a.y===ARENA.floor),'all participant sizes begin at floor');
 eq(st.pickups,[],'no initial supplies for any participants/seed');
 check(st.players.every(a=>!ARENA.platforms.some(z=>z.id!=='floor'&&z.y+z.h>=ARENA.floor&&a.x>z.x1-RULES.playerRadius&&a.x<z.x2+RULES.playerRadius)),'spawn clearances');
 check(xs.every((x,i)=>i===0||x-xs[i-1]>=RULES.playerRadius*2),'nonoverlapping spawn bodies');
 if(n===4)check(xs.every((x,i)=>i===0||x-xs[i-1]>MELEE.maxReach),'tournament initial positions cannot immediately hit');
}
check(s.players.every(a=>!a.tokens&&!a.springs&&!a.stickies&&!a.shields&&!a.rice&&a.balloons===1),'only pillow+balloon initially');
check(!('rng' in observe(s))&&!('seed' in observe(s)),'public observation');
check(availableActions(s).length<=SDK.maxCandidates,'candidate cap');
for(const a of availableActions(s))eq(validateAction(s,a),a,'canonical action');
throws(()=>step(s,{kind:'throw',weapon:'token',direction:1,angle:45,power:70}),/weapon/,'no initial stock');
throws(()=>step(s,{kind:'airstrike',x:100}),/weapon/,'no initial aircraft');
throws(()=>step(s,{kind:'throw',weapon:'pillow',direction:1,angle:60,power:60}),/weapon/,'pillow not throwable');
throws(()=>step(s,{kind:'melee',direction:0,charge:60}),/direction/,'reject invalid direction');
throws(()=>step(s,{kind:'throw',weapon:'bomb',direction:1,angle:60,power:60}),/weapon/,'reject unknown weapon');
throws(()=>step(s,{kind:'balloon',platform:'center',x:123}),/landing/,'reject illegal landing');
throws(()=>step(s,{kind:'balloon',path:[{x:800,y:300}]}),/speed/,'reject teleport');
throws(()=>step(s,{kind:'balloon',path:Array(RULES.balloonFrames+1).fill({x:225,y:337})}),/length/,'reject over-budget movement');
// Explicit controlled sofa fixture, independent of seeded floor start.
s=clone(s);s.players[0].x=510;s.players[0].y=705;s.players[1].x=1290;s.players[1].y=705;s.pickups=[{id:999,type:'token',x:900,y:230}];initial=clone(s);
let b=step(s,{kind:'balloon',platform:'centerHigh',x:900});
eq(s,initial,'state immutable');eq(b.state.active,0,'balloon same actor');eq(b.state.turn,0,'not end turn');eq(b.state.actionIndex,1,'action index increment');
check(b.state.movedThisTurn&&b.state.players[0].tokens===1,'supply picked and move used');
throws(()=>step(b.state,{kind:'balloon',path:[]}),/already used/,'cannot move twice');
eq(step(b.state,{kind:'pass'}).state.active,1,'pass ends turn');
eq(step(b.state,{kind:'pass'}).state.turn,1,'pass increments turn');
let stationary=step(s,{kind:'balloon',path:[]});eq(stationary.state.players[0].hp,100,'instant stationary release safe');
let cur={x:510,y:705},path=[];
for(let i=0;i<40;i++){cur=balloonTick(s,cur,{x:645,y:705});path.push(cur);}
for(let i=0;i<65;i++){cur=balloonTick(s,cur,{x:645,y:500});path.push(cur);}
let drop=step(s,{kind:'balloon',path});
check(drop.event.moves[0].fallHeight>RULES.fallThreshold&&drop.event.damage[0]===12&&drop.state.players[0].hp===88,'mid-height fall damage');
let cur2=cur,path2=[...path];for(let i=0;i<85;i++){cur2=balloonTick(s,cur2,{x:645,y:180});path2.push(cur2);}
const high=step(s,{kind:'balloon',path:path2});check(high.event.moves[0].fallHeight>RULES.highFallThreshold&&high.event.damage[0]===25,'high fall damage');
let noFall=step(s,{kind:'balloon',path:[balloonTick(s,{x:510,y:705},{x:510,y:680})]});
eq(noFall.event.damage[0],0,'low drop safe');
const deadDrop=clone(s);deadDrop.players[0].hp=12;
let fatal=step(deadDrop,{kind:'balloon',path});eq(fatal.state.winner,1,'fatal fall resolves KO');eq(fatal.state.placements,[[1],[0]],'fatal ranking');
for(const n of [2,4,8])for(let first=0;first<n;first++){
 const q=create(1,{names:roster.slice(0,n),first});
 for(const a of availableActions(q).filter(a=>a.kind==='balloon')){
   let m=step(q,a).event.moves[0],z=moveTargets(q).find(z=>z.platform===a.platform&&z.x===a.x);
   eq(m.to,{x:z.x,y:z.y},'canonical route lands intended position');eq(m.fallDamage,0,'AI canonical route safe');check(m.releaseIndex<=RULES.balloonFrames,'canonical flight budget');
 }
}
// A sub-pixel recoil landing on the mezzanine must finish the exact boundary waypoint before descending.
const edgeRoute=clone(s);Object.assign(edgeRoute.players[0],{x:900.005,y:230});Object.assign(edgeRoute.players[1],{x:1485,y:830});edgeRoute.pickups=[];
const eRoute=step(edgeRoute,{kind:'balloon',platform:'floor',x:700});eq(eRoute.state.players[0].x,700,'exact edge waypoint');eq(eRoute.state.players[0].y,830,'edge route safely descends');
const under=clone(s);under.players[0].x=510;under.players[0].y=705;
cur={x:510,y:705};for(let i=0;i<60;i++)cur=balloonTick(under,cur,{x:510,y:80});
check(cur.y>=ARENA.platforms.find(z=>z.id==='leftInner').y+75+RULES.playerHeight-.01,'under-shelf blocked');
let ceiling={x:680,y:830};for(let i=0;i<200;i++)ceiling=balloonTick(s,ceiling,{x:680,y:-100});
eq(ceiling.y,RULES.balloonMinY,'balloon feet never violate ceiling clearance');
const farMiss={kind:'melee',direction:1,charge:100};
eq(step(s,farMiss).event.damage,[0,0],'pillow cannot span arena');eq(step(s,farMiss).event.moves,[],'miss no recoil');
eq(step(s,farMiss),step(clone(s),clone(farMiss)),'step deterministic');
const ranged=clone(s);ranged.players[0].tokens=1;const a=availableActions(ranged).find(a=>a.kind==='throw'&&preview(ranged,a).event.damage[1]>0);
check(!!a,'water balloon reaches far seat');
const altered={...ranged,rng:777123};eq(preview(ranged,a).event,preview(altered,a).event,'no private gust in preview');
eq(evaluate(ranged,a),evaluate(altered,a),'no private future RNG leak');
const close=clone(s);close.players[0].x=850;close.players[0].y=700;close.players[1].x=930;close.players[1].y=700;close.players[0].springs=1;close.players[0].stickies=1;close.players[0].shields=2;close.players[0].rice=1;
eq(meleeDamage(1),{target:8,self:3},'light tier');eq(meleeDamage(50),{target:13,self:5},'medium');eq(meleeDamage(100),{target:18,self:8},'heavy');
eq(meleeReach(1),48,'light reach');eq(meleeReach(100),106,'max reach');
let light=step(close,{kind:'melee',direction:1,charge:1});eq(light.event.damage,[0,0],'light out of reach');
let medium=step(close,{kind:'melee',direction:1,charge:60}),heavy=step(close,{kind:'melee',direction:1,charge:100});
eq(medium.event.damage,[meleeDamage(60).self,meleeDamage(60).target],'medium scaled contact');eq(heavy.event.damage,[8,18],'heavy scaled contact');
check(heavy.event.moves.length===2&&heavy.state.players[0].x<close.players[0].x&&heavy.state.players[1].x>close.players[1].x,'reverse recoil both');
check(Math.abs(heavy.state.players[0].x-close.players[0].x)>Math.abs(medium.state.players[0].x-close.players[0].x),'heavier self recoil');
// Controlled broad flat mezzanine: neither actor intersects a ledge or furniture side.
const recoilMeasurements=[];
for(const charge of [1,50,100]){
 const f=clone(s);f.pickups=[];Object.assign(f.players[0],{x:850,y:230});Object.assign(f.players[1],{x:895,y:230});
 const {event}=step(f,{kind:'melee',direction:1,charge}),me=event.moves.find(m=>m.player===0),foe=event.moves.find(m=>m.player===1);
 const distance=m=>Math.abs(m.to.x-m.from.x),lift=m=>m.from.y-Math.min(...m.path.map(p=>p.y));
 const ratio=distance(me)/distance(foe),apexRatio=lift(me)/lift(foe);
 check(me.to.y===230&&foe.to.y===230,'recoil measurement remains same level');
 check(ratio>=.30&&ratio<=.36,'attacker recoil distance approximately one third');
 check(apexRatio<.35&&apexRatio>.24,'attacker vertical hop significantly lower');
 eq(Number(distance(foe).toFixed(3)),({1:41.031,50:83.108,100:126.085})[charge],'target knockback preserved');
 recoilMeasurements.push({charge,targetDistance:+distance(foe).toFixed(3),selfDistance:+distance(me).toFixed(3),ratio:+ratio.toFixed(5),targetApex:+lift(foe).toFixed(3),selfApex:+lift(me).toFixed(3),apexRatio:+apexRatio.toFixed(5)});
}
const top=clone(s);top.players[0].x=120;top.players[0].y=250;top.players[1].x=200;top.players[1].y=250;
const fall=step(top,{kind:'melee',direction:1,charge:100});check(fall.event.moves.find(m=>m.player===0).fallDamage===25,'high ledge self fall damage');
check(fall.event.moves.find(m=>m.player===1).fallDamage>0,'melee still knocks target off high platform');
const both=clone(close);both.players[0].hp=8;both.players[1].hp=18;const double=step(both,{kind:'melee',direction:1,charge:100});eq(double.state.winner,'draw','contact double KO');eq(double.state.placements,[[0,1]],'simultaneous same placement');eq(double.state.winners,[],'double KO no winner');eq(double.state.resultReason,'double-ko','double KO unresolved');
const rangedClose=clone(close);rangedClose.players[0].x=430;rangedClose.players[0].y=705;rangedClose.players[1].x=610;rangedClose.players[1].y=705;
const findHit=(state,weapon)=>availableActions(state).find(a=>a.kind==='throw'&&a.weapon===weapon&&step(state,a).event.damage[1]>0);
const plane=clone(s);plane.players[0].springs=1;
throws(()=>step(plane,{kind:'throw',weapon:'spring',direction:1,angle:60,power:60}),/weapon/,'paper plane no longer ballistic');
throws(()=>step(plane,{kind:'airstrike',x:-1}),/bounds/,'reject invalid lock');
throws(()=>step(plane,{kind:'airstrike',x:1800.5}),/bounds/,'reject fractional lock');
const blockedPlane=clone(plane);blockedPlane.players[1].x=510;blockedPlane.players[1].y=705;blockedPlane.players[0].x=1290;
const bp=step(blockedPlane,{kind:'airstrike',weapon:'spring',x:510});
eq(bp.event.impact.platform,'leftInner','plane blocked by actual overhead cabinet');eq(bp.event.damage,[0,0],'blocked plane cannot damage underneath');eq(bp.state.players[0].springs,0,'blocked plane consumed');
const clearPlane=clone(plane);clearPlane.players[1].x=1620;clearPlane.players[1].y=250;
const sp=step(clearPlane,{kind:'airstrike',x:1620});
eq(sp.event.type,'throw','renderer projectile event');eq(sp.event.action.weapon,'spring','airstrike canonical weapon');
eq(sp.event.impact.target,1,'uncovered target hit');eq(sp.event.damage[1],20,'paper plane applies direct damage only');eq(sp.event.moves,[],'plane no displacement on upper platform');eq(sp.state.players.map(p=>[p.x,p.y]),clearPlane.players.map(p=>[p.x,p.y]),'plane positions unchanged');
check(sp.event.trajectory.every(p=>p.x===1620)&&sp.event.trajectory[0].y===-60,'exact vertical lock trajectory');
eq(preview(clearPlane,{kind:'airstrike',x:1620}).event.impact,sp.event.impact,'plane preview exact');
eq(step({...clearPlane,rng:777777},{kind:'airstrike',x:1620}).event.impact,sp.event.impact,'no hidden wind for locked aircraft');
const firstVictim=create(11,{names:roster.slice(0,4)});firstVictim.players[0].springs=1;
firstVictim.players[1].x=510;firstVictim.players[1].y=480;firstVictim.players[2].x=510;firstVictim.players[2].y=705;
const ff=step(firstVictim,{kind:'airstrike',x:510});eq(ff.event.impact.target,1,'first living target intercepts');eq(ff.event.damage[2],0,'lower player protected by target/terrain');
const water={kind:'throw',weapon:'sticky',direction:1,angle:0,power:100};
let st=step(close,water);
eq(st.event.damage,[0,14],'straight watergun direct hit and no self damage');
const feetPickup=clone(close);feetPickup.pickups=[{id:999,type:'feather',x:feetPickup.players[1].x,y:feetPickup.players[1].y}];const noGift=step(feetPickup,water);eq(noGift.state.players[1].hp,86,'stationary ranged hit does not heal from foot pickup');eq(noGift.event.pickups,[],'ranged attacks cannot pick up');eq(st.event.moves,[],'watergun no displacement');eq(st.state.players.map(p=>[p.x,p.y]),close.players.map(p=>[p.x,p.y]),'watergun position unchanged');
check(st.event.trajectory.every(p=>p.y===st.event.trajectory[0].y),'watergun trajectory straight');
eq(st.state.players[1].stuck,0,'watergun no flight debuff');
check(availableActions(st.state).some(a=>a.kind==='balloon'),'opponent can balloon');
const guard=step(close,{kind:'shield',direction:-1});eq(guard.state.players[0].guard,30,'umbrella activated');eq(guard.state.players[0].shields,1,'umbrella consumed');
eq(guard.state.active,0,'umbrella same actor');eq(guard.state.turn,0,'umbrella does not use turn');
check(guard.state.shieldUsedThisTurn,'umbrella action marked');throws(()=>step(guard.state,{kind:'shield',direction:1}),/unavailable/,'one umbrella per turn');
const moved=step(guard.state,{kind:'balloon',platform:'leftSofa',x:510});eq(moved.state.active,0,'umbrella+balloon same turn');eq(step(moved.state,{kind:'pass'}).state.turn,1,'third action ends turn');
const guarded=clone(close);guarded.players[1].guard=30;guarded.players[1].guardDirection=-1;
const shieldHit=step(guarded,water);eq(shieldHit.event.damage[1],0,'facing umbrella blocks watergun');eq(shieldHit.state.players[1].guard,16,'durability persists');check(shieldHit.event.status.some(x=>x.type==='shield-block'&&x.absorbed===14),'actual absorption event');
const back=clone(guarded);back.players[1].guardDirection=1;
const behind=step(back,water);eq(behind.event.damage[1],14,'rear attack bypass');eq(behind.state.players[1].guard,30,'rear guard unchanged');
const partial=clone(guarded);partial.players[1].guard=6;const broken=step(partial,water);eq(broken.event.damage[1],8,'excess penetrates');eq(broken.state.players[1].guard,0,'umbrella depleted');
const meleeGuard=step(guarded,{kind:'melee',direction:1,charge:60});eq(meleeGuard.event.damage[1],meleeDamage(60).target,'melee bypasses umbrella');eq(meleeGuard.state.players[1].guard,30,'umbrella untouched by melee');
const rain=clone(clearPlane);rain.players[1].guard=30;rain.players[1].guardDirection=1;
const rainHit=step(rain,{kind:'airstrike',x:1620});eq(rainHit.event.damage[1],0,'canopy blocks vertical plane');eq(rainHit.state.players[1].guard,10,'plane consumes 20 durability');
const riceState=clone(close);riceState.players[0].rice=1;
const riceAction=availableActions(riceState).find(a=>a.weapon==='rice'&&step(riceState,a).event.damage[1]>0);
check(!!riceAction,'rice can hit opponent');
const riceResult=step(riceState,riceAction);eq(riceResult.event.fragments.length,9,'nine deterministic grain trajectories');eq(riceResult.event.moves,[],'rice no displacement');eq(riceResult.state.players.map(p=>[p.x,p.y]),riceState.players.map(p=>[p.x,p.y]),'rice position unchanged');eq(riceResult.event.damage[0],0,'rice no actor damage');eq(riceResult.state.players[0].rice,0,'rice spent');
check(riceResult.event.fragments.every(f=>Array.isArray(f.path)&&f.path.length>0&&f.impact),'grain trajectories and impacts');
check(riceResult.event.fragments.reduce((n,f)=>n+f.damage,0)<=RULES.riceDamageCap,'grain cap');
eq(riceResult,step(clone(riceState),riceAction),'rice deterministic');
const riceGuard=clone(riceState);riceGuard.players[1].guard=30;riceGuard.players[1].guardDirection=-1;
const riceShield=step(riceGuard,riceAction);check(riceShield.event.status.some(x=>x.type==='shield-block'),'rice grains can be intercepted');
const splash=clone(close);splash.players[0].tokens=1;
for(const a of availableActions(splash).filter(a=>a.weapon==='token')){
 const r=step(splash,a);eq(r.event.damage[0],0,'waterball never self damages');eq(r.event.moves,[],'waterball no displacement');eq(r.state.players.map(p=>[p.x,p.y]),splash.players.map(p=>[p.x,p.y]),'waterball positions unchanged');
}
// All ranged damage types are incapable of throwing a victim off a high ledge.
const highRanged=clone(top);Object.assign(highRanged.players[0],{tokens:1,springs:1,stickies:1,rice:1});
for(const weapon of ['token','spring','sticky','rice']){
 const hit=availableActions(highRanged).find(a=>a.weapon===weapon&&step(highRanged,a).event.damage[1]>0);
 check(!!hit,'find high platform '+weapon+' hit');
 const r=step(highRanged,hit);eq(r.event.moves,[],'upper platform '+weapon+' no displacement');eq(r.state.players.map(p=>[p.x,p.y]),highRanged.players.map(p=>[p.x,p.y]),'high platform positions unchanged');
}
check(Object.values(WEAPONS).filter(w=>w.stock).every(w=>w.knockback===0),'ranged weapon config knockback zero');
eq(WEAPONS.pillow.damage,meleeDamage(1).target,'pillow metadata matches actual light damage');
throws(()=>compilePolicy({version:1,expression:['eval','process.exit()']}),/invalid/,'no code');
throws(()=>compilePolicy({version:1,weights:{unknown:1}}),/invalid/,'unknown feature');
throws(()=>compilePolicy({version:1,expression:['constructor',1]}),/invalid/,'prototype rejection');
let recursive=['abs',0];for(let i=0;i<13;i++)recursive=['abs',recursive];throws(()=>compilePolicy({version:1,expression:recursive}),/budget/,'bounded AST');
const sample=runMatch(991,BASELINE_POLICY,BASELINE_POLICY,{seatSwap:true,first:1});eq(sample,runMatch(991,BASELINE_POLICY,BASELINE_POLICY,{seatSwap:true,first:1}),'match repeat');check(verifyReplay(sample).verified,'duel replay');
const tamper=clone(sample);tamper.stateHashes[1]='wrong';throws(()=>verifyReplay(tamper),/hash differs/,'tamper rejected');
const wrong=clone(sample);wrong.rulesVersion='2.2.4';throws(()=>verifyReplay(wrong),/rules version/,'old replay rejected');
let rng=982331039;const rand=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
// Survival is the only terminal criterion. Caps and simultaneous KOs remain undecided.
const cap=create(987,{names:roster.slice(0,4)});cap.players[0].hp=13;cap.players[1].hp=62;cap.players[2].damageDealt=777;
let waiting=cap;while(waiting.winner===null)waiting=step(waiting,{kind:'pass'}).state;
eq(waiting.resultReason,'turn-limit','turn cap unresolved');eq(waiting.winners,[],'cap no winner despite HP/damage gaps');eq(waiting.placements,[[0,1,2,3]],'alive group not split by stats');eq(waiting.replayCandidates,[0,1,2,3],'all surviving candidates remain unresolved');
const cross=create(778,{names:roster.slice(0,4),qualify:2});Object.assign(cross.players[0],{x:850,y:700,hp:8,damageDealt:1000});Object.assign(cross.players[1],{x:930,y:700,hp:18,damageDealt:0});Object.assign(cross.players[3],{hp:0,alive:false});cross.eliminated=[[3]];
const edgeTie=step(cross,{kind:'melee',charge:100,direction:1}).state;
eq(edgeTie.resultReason,'qualification-tie','cross-boundary tie unresolved');eq(edgeTie.qualifiers,[2],'only definite survivor advances');eq(edgeTie.replayCandidates,[0,1],'simultaneous group stays tied');eq(edgeTie.unresolvedSlots,1,'one remaining slot');eq(edgeTie.placements,[[2],[0,1],[3]],'rank order actual eliminations only');
const normalQual=create(779,{names:roster.slice(0,4),qualify:2});Object.assign(normalQual.players[0],{x:850,y:700,hp:100});Object.assign(normalQual.players[1],{x:930,y:700,hp:18});Object.assign(normalQual.players[3],{hp:0,alive:false});normalQual.eliminated=[[3]];
const qq=step(normalQual,{kind:'melee',charge:100,direction:1}).state;
eq(qq.resultReason,'qualified','two actual survivors qualify');eq(qq.qualifiers,[0,2],'survivors only');check(qq.resolved,'normal qualification resolved');

// Every initial participant has net one first-round opportunity. Schedule private, random, deterministic.
let timingPatterns=new Set();
for(const n of [2,4,8])for(let first=0;first<n;first++){
 let t=create(197+first,{names:roster.slice(0,n),first}),seen=new Set();
 for(let k=0;k<n;k++){seen.add(t.active);const r=step(t,{kind:'pass'});eq(r.event.spawned,[],'zero initial round spawns');eq(r.state.pickups,[],'zero initial round pickups');t=r.state;}
 eq(seen.size,n,'everyone completed first turn');eq(t.roundIndex,1,'round index advanced');
 const slots=[];
 for(let k=0;k<n;k++){const r=step(t,{kind:'pass'});for(const z of r.event.spawned){slots.push(k+1);check(t.players.every(p=>!p.alive||Math.hypot(p.x-z.x,p.y-z.y)>RULES.pickupDistance),'spawn not under living player');check(LANDINGS.some(l=>l.x===z.x&&l.y===z.y),'legal supply position');}t=r.state;}
 eq(slots.length,Math.ceil(n/2),'round density');if(n===4)timingPatterns.add(slots.join(','));
}
check(timingPatterns.size>1,'scheduled random boundaries vary with seed');
const firstDeath=create(44,{names:roster.slice(0,4),first:2});Object.assign(firstDeath.players[2],{x:850,y:700,hp:8});Object.assign(firstDeath.players[3],{x:930,y:700,hp:18});
let firstDeathStep=step(firstDeath,{kind:'melee',charge:100,direction:1});eq(firstDeathStep.state.roundPending,[0,1],'simultaneous first-round KOs do not block round');eq(firstDeathStep.state.pickups,[],'first round after KO still empty');
let liveRound=step(step(firstDeathStep.state,{kind:'pass'}).state,{kind:'pass'}).state;eq(liveRound.roundIndex,1,'initial survivors finish opening round');eq(liveRound.pickups,[],'no boundary gifts');
const privateA=create(88,{names:roster.slice(0,4)});let privateState=privateA;for(let k=0;k<4;k++)privateState=step(privateState,{kind:'pass'}).state;
const privateB={...privateState,rng:777777777,supplyRng:987654321,supplySlots:[1,2,3,4]};eq(preview(privateState,{kind:'pass'}),preview(privateB,{kind:'pass'}),'public preview does not leak supply schedule');
check(!('supplyRng'in observe(privateState))&&!('supplySlots'in observe(privateState)),'private supply fields hidden');
eq(preview(observe(privateState),{kind:'pass'}),preview(privateState,{kind:'pass'}),'public state can be estimated safely');
eq(evaluate(observe(privateState),{kind:'pass'}),evaluate(privateState,{kind:'pass'}),'policy features equal on visible state');
throws(()=>step(observe(privateState),{kind:'pass'}),/authoritative referee state/,'public copy cannot commit referee action');

// Controlled path fixture verifies immediate chronological pickup, full stock retained, no duplicate.
// Start on floor x315 in a clear lane, inventory zero, HP70; fly upward past five items.
const pickupFixture=create(89);Object.assign(pickupFixture.players[0],{x:315,y:830,hp:70});Object.assign(pickupFixture.players[1],{x:1485,y:830});
pickupFixture.pickups=[{id:500,type:'token',x:315,y:780},{id:501,type:'token',x:315,y:700},{id:502,type:'token',x:315,y:620},{id:503,type:'feather',x:315,y:580},{id:504,type:'rice',x:315,y:540}];
const unchanged=clone(pickupFixture);let flightPos={x:315,y:830},flightPath=[],overlay=createBalloonPickupPreview(pickupFixture);
for(let k=0;k<85;k++){flightPos=balloonTick(pickupFixture,flightPos,{x:315,y:500});flightPath.push(flightPos);overlay=advanceBalloonPickup(overlay,flightPos);}
eq(pickupFixture,unchanged,'incremental preview never mutates formal state');
eq(overlay.player.tokens,2,'two tokens picked on contact');eq(overlay.player.hp,88,'feather heals immediately in preview');eq(overlay.player.rice,1,'rice collected during flight');check(overlay.pickups.some(p=>p.id===502),'full inventory item remains');
eq(overlay.events.map(e=>e.id),[500,501,503,504],'chronological unique pickups');
eq(previewBalloonPickup(pickupFixture,flightPath),overlay,'incremental and full-prefix preview agree');
const flyStep=step(pickupFixture,{kind:'balloon',path:flightPath});
eq(flyStep.event.pickups.filter(z=>z.phase==='flight'),overlay.events,'formal flight pickup events exact preview');eq(flyStep.state.players[0].tokens,2,'formal inventory committed once');eq(flyStep.state.active,0,'same turn after pickup');check(availableActions(flyStep.state).some(a=>a.weapon==='token'),'picked weapon immediately usable');
for(const e of flyStep.event.pickups){eq(flyStep.event.moves[0].path[e.pathIndex],e.at,'exact playback contact frame');check(Math.hypot(e.at.x-e.x,e.at.y-e.y)<RULES.pickupDistance,'valid contact radius');}
check(flyStep.state.pickups.some(z=>z.id===502),'full stock survives actual fall path');
const falling=create(90);Object.assign(falling.players[0],{x:315,y:830});Object.assign(falling.players[1],{x:1485,y:830});falling.pickups=[{id:505,type:'spring',x:52,y:830}];
let pos2={x:315,y:830},fallPath=[];
for(let k=0;k<160;k++){pos2=balloonTick(falling,pos2,{x:315,y:195});fallPath.push(pos2);}
for(let k=0;k<70;k++){pos2=balloonTick(falling,pos2,{x:52,y:195});fallPath.push(pos2);}
const fallingStep=step(falling,{kind:'balloon',path:fallPath});check(fallingStep.event.pickups.some(e=>e.id===505&&e.phase==='fall'),'pickup obtained before landing while descending');eq(fallingStep.state.players[0].springs,1,'fall path pickup committed');
const recoilFixture=clone(close);recoilFixture.pickups=[{id:601,type:'rice',x:975,y:700},{id:602,type:'spring',x:810,y:700}];
const recoilStep=step(recoilFixture,{kind:'melee',direction:1,charge:100});check(recoilStep.event.pickups.some(e=>e.phase==='recoil'),'melee recoil can touch supplies along path');
for(const e of recoilStep.event.pickups){const m=recoilStep.event.moves.find(m=>m.player===e.player);eq(m.path[e.pathIndex],e.at,'recoil pickup exact path frame');}
let randomMatches=24,randomActions=0,randomHits=0,randomBlocked=0;
for(let i=0;i<randomMatches;i++){
 let s=create(Math.floor(rand()*4294967294)+1,{names:roster.slice(0,i%2===0?2:8),seatSwap:i%3===0,first:i%2});
 invariant(s);
 while(s.winner===null){
  const arr=availableActions(s),a=arr[Math.floor(rand()*arr.length)];
  const {state,event}=step(s,a);invariant(state);
  if(event.type==='throw'){eq(event.moves,[],'ranged always zero moves');eq(state.players.map(p=>[p.x,p.y]),s.players.map(p=>[p.x,p.y]),'all ranged preserve locations');}
  check(event.damage.length===state.players.length&&event.damage.every(d=>d>=0&&d<=RULES.feathers),'damage bounds');
  check(event.trajectory.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)),'trajectory finite');
  if(event.impact?.blocked)randomBlocked++;
  if(event.damage.some((d,id)=>d>0&&id!==s.active))randomHits++;
  for(const move of event.moves)eq(move.to,{x:state.players[move.player].x,y:state.players[move.player].y},'path endpoint');
  randomActions++;s=state;
 }
 check(s.placements.flat().length===s.players.length&&new Set(s.placements.flat()).size===s.players.length,'complete unique placements');
 check(availableActions(s).length===0,'no post-finish actions');
}
let ffa=[],duels=[],qualifiers=[],finals=[];
for(let i=0;i<8;i++){
 const m=runFreeForAll((1357919*(i+1))>>>0,Array(8).fill(BASELINE_POLICY),{names:roster,first:i,seatSwap:i%2===1});
 check(verifyReplay(m).verified,'FFA replay');
 check(m.result.placements.flat().length===8,'FFA ranks 8');
 ffa.push({turn:m.result.turn,actions:m.actions.length,alive:m.result.players.filter(a=>a.alive).length,winner:m.result.winner,hits:m.stats.hits,shots:m.stats.shots,moves:m.stats.balloonMoves});
}
for(let i=0;i<12;i++){
 const first=i%2,m=runMatch((1597334677*(i+1))>>>0,BASELINE_POLICY,BASELINE_POLICY,{first,seatSwap:i%4>=2});
 check(verifyReplay(m).verified,'duel replay');
 duels.push({turn:m.result.turn,actions:m.actions.length,winner:m.result.winner,first,hits:m.stats.hits,shots:m.stats.shots,moves:m.stats.balloonMoves});
}
for(let i=0;i<8;i++){
 const m=runFreeForAll(78923*(i+1),Array(4).fill(BASELINE_POLICY),{names:roster.slice(0,4),first:i%4,qualify:2,seatSwap:i>=4});
 check(verifyReplay(m).verified,'qualifier replay');if(m.result.resolved)eq(m.result.qualifiers.length,2,'exactly two advance');else check(m.result.qualifiers.length<2&&m.result.unresolvedSlots===2-m.result.qualifiers.length,'unresolved qualification not fabricated');eq(m.result.winners,m.result.qualifiers,'winner ids');qualifiers.push({turn:m.result.turn,actions:m.actions.length,alive:m.result.players.filter(a=>a.alive).length,qualified:m.result.qualifiers,tiebreaks:m.result.tiebreaks});
}
for(let i=0;i<8;i++){
 const m=runFreeForAll(98731*(i+1),Array(4).fill(BASELINE_POLICY),{names:roster.slice(0,4),first:i%4,seatSwap:i>=4});
 check(verifyReplay(m).verified,'final replay');finals.push({turn:m.result.turn,actions:m.actions.length,alive:m.result.players.filter(a=>a.alive).length,winner:m.result.winner});
}
const report={tests,seconds:+((performance.now()-started)/1000).toFixed(2),random:{matches:randomMatches,actions:randomActions,hits:randomHits,blocked:randomBlocked},ffa,duels,qualifiers,finals,recoilMeasurements,rulesVersion:RULES.version};
console.log(JSON.stringify(report,null,2));if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
