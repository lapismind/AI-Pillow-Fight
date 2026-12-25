import fs from 'node:fs';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import path from 'node:path';
import crypto from 'node:crypto';
import {pathToFileURL,fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const game=process.argv[2]||path.resolve(here,'..','..','..');
const submissions=process.argv[3]||path.join(game,'submissions');
const planPath=process.argv[4]||path.resolve(here,'..','first-run','seed-plan.json');
const limit=+(process.argv[5]||100);
const output=path.resolve(process.argv[6]||'selection-reproduction-four');
if(isMainThread){if(fs.existsSync(output))throw Error('Output directory already exists; choose a new one');fs.mkdirSync(output,{recursive:true});}
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f));
const engineFile=path.join(game,'src','engine.mjs'), contestFile=path.join(game,'tools','contest.mjs');
const plan=read(planPath);
if(hash(fs.readFileSync(engineFile))!==plan.engineSHA||hash(fs.readFileSync(contestFile))!==plan.contestSHA)throw Error('frozen refereeing sources changed');
const {create,step,compilePolicy,RULES}=await import(pathToFileURL(engineFile));
const {runFreeForAll,verifyReplay,PUBLIC_SEEDS}=await import(pathToFileURL(contestFile));
const opening=read(path.join(path.dirname(planPath),'replays','Final-01.json'));
const names=opening.options.names;
if(JSON.stringify(names)!==JSON.stringify(['GPT','DeepSeek','Claude','Grok']))throw Error('Unexpected original four-player lineup');
const policies=names.map(n=>{
const b=fs.readFileSync(path.join(submissions,n,'policy.json'));
if(hash(b)!==plan.policyHashes[n])throw Error('frozen policy changed: '+n);
const p=JSON.parse(b);compilePolicy(p);return p;});
const used=new Set([...PUBLIC_SEEDS,...Object.values(plan.attempts).flat().map(a=>a.seed)]);
function seedAt(i){let digest=crypto.createHash('sha256').update('PillowFight-Video-Selection-FourPlayers-2026-12-25/'+i).digest(),seed=digest.readUInt32LE(0);while(!seed||used.has(seed))seed=(seed+1)>>>0;used.add(seed);return{seed,first:opening.options.first,seatSwap:opening.options.seatSwap}}
function inspect(r,detail=false){
 let s=create(r.seed,r.options),duelStart=null,lastOpponent=null,duelHits=Array(names.length).fill(0),duelDamage=Array(names.length).fill(0),duelShots=Array(names.length).fill(0),duelPass=Array(names.length).fill(0),duelOther=Array(names.length).fill(0),duelTurns=0,duelVariety=new Set(),allVariety=new Set(),maxHpEdge=0,minClaude=100,allDirectDamage=Array(names.length).fill(0),allHits=Array(names.length).fill(0),allPasses=0,allKnockbacks=0,duelKnockbacks=0,events=[],duelHp=null,leadChange=0,lastLead=0,longestQuiet=0,quiet=0;
 const cj=names.indexOf('Claude');
 for(let i=0;i<r.actions.length;i++){
  const before=s,alive=s.players.filter(p=>p.alive).map(p=>p.id);
  if(alive.length===2&&alive.includes(cj)&&duelStart===null){duelStart=i;lastOpponent=alive.find(n=>n!==cj);duelHp=alive.map(j=>({name:names[j],hp:s.players[j].hp}));}
  const z=step(s,r.actions[i]),e=z.event; s=z.state;
  const actor=e.actor,kind=e.action.kind,item=e.action.weapon??e.action.item??kind;
  const otherDamage=e.damage.reduce((n,d,j)=>n+(j!==actor?Math.max(d,0):0),0);
  const hit=otherDamage>0&&(e.type==='throw'||e.type==='melee');
  const attack=e.type==='throw'||e.type==='melee';
  if(attack)allVariety.add(item);
  if(hit){allHits[actor]++;allDirectDamage[actor]+=otherDamage;}
  if(kind==='pass')allPasses++;
  if(e.type==='melee'&&hit)allKnockbacks++;
  const ko=before.players.filter((p,j)=>p.alive&&!s.players[j].alive).map(p=>p.name);
  if(duelStart!==null){
   if(attack){duelShots[actor]++;duelVariety.add(item);}
   if(hit){duelHits[actor]++;duelDamage[actor]+=otherDamage;quiet=0;}
   else quiet++;
   longestQuiet=Math.max(longestQuiet,quiet);
   if(kind==='pass')duelPass[actor]++;
   if(kind!=='pass')duelOther[actor]++;
   if(hit&&e.type==='melee')duelKnockbacks++;
   duelTurns=s.turn-before.turn+duelTurns;
   const other=s.players[lastOpponent],claude=s.players[cj];minClaude=Math.min(minClaude,claude.hp);
   const lead=Math.sign(claude.hp-other.hp);if(lead&&lastLead&&lead!==lastLead)leadChange++;if(lead)lastLead=lead;
   maxHpEdge=Math.max(maxHpEdge,Math.abs(claude.hp-other.hp));
  }
  if(detail)events.push({index:i,turn:before.turn,actor:names[actor],kind,weapon:item,damage:e.damage,otherDamage,hit,ko,hp:s.players.map(p=>p.hp),alive:s.players.filter(p=>p.alive).map(p=>p.name),positions:s.players.map(p=>[p.x,p.y]),summary:e.summary});
 }
 const won=r.result.resolved&&r.result.winners.length===1&&r.result.winners[0]===cj&&r.result.players.filter(p=>p.alive).length===1&&r.result.players[cj].alive;
 const dh=duelStart===null?0:duelHits[lastOpponent],dd=duelStart===null?0:duelDamage[lastOpponent],cs=duelShots[cj],ds=duelStart===null?0:duelShots[lastOpponent],dActs=duelStart===null?0:r.actions.length-duelStart;
 const score=won? (names[lastOpponent]==='DeepSeek'?40:0)+Math.min(10,dh)*8+Math.min(85,dd)*.55+Math.min(8,duelHits[cj])*4+Math.min(70,duelDamage[cj])*.15+Math.min(8,ds)*1.7+Math.min(4,duelVariety.size)*2+Math.min(3,duelKnockbacks)*3+leadChange*6+Math.min(18,100-minClaude)*.2+Math.min(10,allHits.reduce((a,b)=>a+b,0))*1.4+allVariety.size*2 +Math.min(3,allKnockbacks)*2 -Math.max(0,longestQuiet-6)*1.3 -Math.max(0,dActs-50)*.16 -allPasses*.2 -Math.max(0,r.result.turn-45)*1.5 -(dActs<5?15:0):null;
 return {seed:r.seed,first:r.options.first,seatSwap:r.options.seatSwap,score:score===null?null:+score.toFixed(2),winner:r.result.resolved?names[r.result.winner]:null,reason:r.result.resultReason,turns:r.result.turn,actions:r.actions.length,duelStart,duelOpponent:lastOpponent===null?null:names[lastOpponent],duelHp,duelActions:dActs,duelTurns,duelHits,duelDamage,duelShots,duelPass,duelOther,duelVariety:[...duelVariety],allVariety:[...allVariety],allDirectDamage,allHits,allPasses,allKnockbacks,duelKnockbacks,leadChange,minClaude,longestQuiet,finalHp:r.result.players.map(p=>p.hp),...(detail?{events}:{})}
}


const outFile=path.join(output,'Four-Player-selection-results.json');
const replayFile=path.join(output,'Final-Selected-FourPlayers.json');
const detailFile=path.join(output,'Final-Selected-FourPlayers-events.json');
if(!isMainThread){
 parentPort.on('message', ({attempt,opt})=>{
  const r=runFreeForAll(opt.seed,policies,{names,first:opt.first,seatSwap:opt.seatSwap,qualify:1}),x=inspect(r);
  const eligible=r.result.resolved&&r.result.resultReason==='survivor'&&r.result.winner===names.indexOf('Claude')&&r.result.players.filter(p=>p.alive).length===1;
  const c=names.indexOf('Claude'),o=names.indexOf(x.duelOpponent),oppDamage=o>=0?x.duelDamage[o]:0,oppHits=o>=0?x.duelHits[o]:0;
  const good=eligible&&oppHits>=2&&oppDamage>=25&&x.duelHits[c]>=2&&x.duelDamage[c]>=25&&x.actions<=96&&x.duelActions>=8&&x.duelActions<=30&&x.longestQuiet<=10;
  // Prioritize dual-sided final exchanges, and short but real complete match.
  x.score=null;
  // Deliberate explicit numeric formula: ternary only for preference, separately.
  if(eligible)x.score=+(12*(o>=0)+Math.min(60,oppDamage)*.8+Math.min(7,oppHits)*7+Math.min(60,x.duelDamage[c])*.35+Math.min(5,x.duelHits[c])*5+Math.min(4,x.duelKnockbacks)*4+Math.min(3,x.leadChange)*5+Math.min(4,x.duelVariety.length)*3+Math.min(25,x.allHits.reduce((a,b)=>a+b,0))*.7+Math.min(4,x.allKnockbacks)*1.5-Math.max(0,x.actions-65)*.5-Math.max(0,x.longestQuiet-6)*1.7-Math.max(0,x.allPasses-8)*.4+(x.duelOpponent==='DeepSeek'?10:0)).toFixed(2);
  parentPort.postMessage({attempt,x,eligible,good,...(eligible?{r,details:inspect(r,true)}:{})});
 });
} else {
 const start=Date.now(),rows=[],workers=[],candidates=[],threads=Math.min(3,Math.max(1,Number(process.env.PILLOW_THREADS||3)));
 const attemptStart=Number(process.argv[7]||0);
 const reserved=[],seen=new Set([...PUBLIC_SEEDS,...Object.values(plan.attempts).flat().map(a=>a.seed)]);
 for(let i=0;i<attemptStart+limit;i++){const opt=seedAt(i);if(seen.has(opt.seed))throw Error('Unexpected duplicate');seen.add(opt.seed);if(i>=attemptStart)reserved.push({attempt:i+1,opt});}
 let next=0,busy=0,stop=false;
 const report=()=>fs.writeFileSync(outFile,JSON.stringify({format:'PillowFightVideoSelectionFourPlayers/1',attempts:rows.length,attemptRange:[attemptStart+1,attemptStart+limit],plannedLimit:limit,names,options:opening.options,ruleVersion:RULES.version,policyHashes:Object.fromEntries(names.map(n=>[n,plan.policyHashes[n]])),seedDerivation:'SHA256 PillowFight-Video-Selection-FourPlayers-2026-12-25/<zero-based index>, LE uint32 at 0; collision increments; exact original Final-01 names, first player, mirror and qualifier options; exclude public seeds and first-run committed seeds',criteria:'Claude sole survivor, choose actual two-way combat and compact total action-count; early stop if both sides at least 2 hits/25 damage and 8–30 duel actions; <=96 full actions and no extended inactivity',selected:candidates[0]?.x??null,rows:[...rows].sort((a,b)=>a.attempt-b.attempt)},null,2)+'\n');
 const assign=w=>{if(stop||next>=reserved.length){if(!busy){report();for(const k of workers)k.terminate();console.log('DONE',rows.length,Date.now()-start,JSON.stringify(candidates.map(c=>({attempt:c.attempt,...c.x}))));}return;}busy++;w.postMessage(reserved[next++]);};
 for(let j=0;j<threads;j++){
  const w=new Worker(new URL(import.meta.url),{argv:process.argv.slice(2)});workers.push(w);
  w.on('error',e=>{console.error(e);process.exit(1)});
  w.on('message',m=>{
   busy--;rows.push({attempt:m.attempt,...m.x,eligible:m.eligible,good:m.good});
   if(m.eligible){
    const q=verifyReplay(m.r),c={attempt:m.attempt,x:m.x,r:m.r};candidates.push(c);candidates.sort((a,b)=>b.x.score-a.x.score||a.attempt-b.attempt);while(candidates.length>4)candidates.pop();
    if(candidates[0]===c){
     fs.writeFileSync(replayFile,JSON.stringify(m.r,null,2)+'\n');fs.writeFileSync(detailFile,JSON.stringify({verification:q,attempt:m.attempt,...m.details},null,2)+'\n');
     console.log('BEST-CANDIDATE',m.attempt,JSON.stringify(m.x));
    }
    if(m.good){stop=true;console.log('EARLY-STOP',m.attempt);}
   }
   report();
   if(rows.length%5===0)console.log('PROGRESS',rows.length,'of',limit,'ms',Date.now()-start,'eligible',rows.filter(r=>r.eligible).length);
   assign(w);
  });
 }
 for(const w of workers)assign(w);
}
