import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
const game=path.resolve(dir,'..','..','..');
const archive=path.join(game,'submissions');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const ENGINE_SHA='2e02f5671f078084756a91e3cba6a9b4a94fc799c3983449b83cdabef25ac94a';
const CONTEST_SHA='4898abdfda675e8e0c03b062c1f35a5791957ddc617712aa84bd71ba4da3d3a8';
const COMMIT='67a247bfc729bf968687df15038522f1c035e54a';
const GROUPS={A:['GPT','DeepSeek','Kimi','GLM'],B:['Gemini','Qwen','Claude','Grok']};
const allNames=[...GROUPS.A,...GROUPS.B];
const PLANS=path.join(dir,'seed-plan.json'), COMMITMENT=path.join(dir,'seed-plan.sha256');
const OUT=path.join(dir,'replays');
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const must=(x,m)=>{if(!x)throw new Error(m)};
const file=(n)=>path.join(archive,n,'policy.json');
function refereeCheck(){
  must(sha(fs.readFileSync(path.join(game,'src','engine.mjs')))===ENGINE_SHA,'Engine SHA mismatch');
  must(sha(fs.readFileSync(path.join(game,'tools','contest.mjs')))===CONTEST_SHA,'Referee SHA mismatch');
}
refereeCheck();
const {compilePolicy,RULES,SDK,BASELINE_POLICY,create}=await import(pathToFileURL(path.join(game,'src','engine.mjs')).href);
const {runFreeForAll,verifyReplay,PUBLIC_SEEDS}=await import(pathToFileURL(path.join(game,'tools','contest.mjs')).href);
must(RULES.version==='2.2.5','Expected V2.2.5');
function validate(){
 const manifest=fs.readFileSync(path.join(game,'SHA256SUMS.txt'),'utf8').trim().split(/\r?\n/);
 const hashes={};
 for(const l of manifest){const m=l.match(/^([0-9a-f]{64})  submissions\/([A-Za-z]+)\/policy\.json$/);must(m && allNames.includes(m[2]) && !hashes[m[2]],'Bad manifest');hashes[m[2]]=m[1];}
 must(Object.keys(hashes).length===8,'Expected eight named policies');
 const policies={};
 for(const n of allNames){const b=fs.readFileSync(file(n));must(b.length<=32768 && sha(b)===hashes[n],'Invalid frozen hash: '+n);const p=JSON.parse(b.toString('utf8'));compilePolicy(p);policies[n]=p;}
 must(new Set(Object.values(hashes)).size===8,'Duplicate policy hashes');
 return {hashes,policies};
}
function prepare(){
 must(!fs.existsSync(PLANS)&&!fs.existsSync(COMMITMENT),'Plan already committed; do not change official seeds');
 const {hashes}=validate();const seen=new Set(PUBLIC_SEEDS);
 function seed(){let v;do{v=crypto.randomInt(1,4294967296)}while(seen.has(v));seen.add(v);return v;}
 const attempts={};
 for(const stage of ['A','B','Final'])attempts[stage]=Array.from({length:50},()=>({seed:seed(),firstWord:crypto.randomInt(0,4294967296),seatSwap:!!crypto.randomInt(2)}));
 const p={format:'PillowFightTournament/1',rulesVersion:RULES.version,sdk:SDK.version,submissionCommit:COMMIT,engineSHA:ENGINE_SHA,contestSHA:CONTEST_SHA,policyHashes:hashes,groups:GROUPS,createdAt:new Date().toISOString(),attempts};
 const body=JSON.stringify(p,null,2)+'\n';fs.writeFileSync(PLANS,body,{flag:'wx'});fs.writeFileSync(COMMITMENT,sha(body)+'\n',{flag:'wx'});
 console.log('Private seed plan committed; no official match run. SHA256='+sha(body));
}
function getPlan(hashes){
 const b=fs.readFileSync(PLANS);must(sha(b)===fs.readFileSync(COMMITMENT,'utf8').trim(),'Private plan changed');
 const p=JSON.parse(b.toString('utf8'));must(p.format==='PillowFightTournament/1'&&p.rulesVersion===RULES.version&&p.sdk===SDK.version&&p.submissionCommit===COMMIT&&p.engineSHA===ENGINE_SHA&&p.contestSHA===CONTEST_SHA&&equal(p.groups,GROUPS)&&allNames.every(n=>hashes[n]===p.policyHashes[n]),'Plan manifest differs from frozen archive');
 const seeds=new Set(PUBLIC_SEEDS);for(const stage of ['A','B','Final']){must(Array.isArray(p.attempts[stage])&&p.attempts[stage].length===50,'Seed count');for(const a of p.attempts[stage]){must(Number.isInteger(a.seed)&&a.seed>0&&a.seed<=4294967295&&!seeds.has(a.seed)&&Number.isInteger(a.firstWord)&&a.firstWord>=0&&a.firstWord<=4294967295&&typeof a.seatSwap==='boolean','Bad or repeated seed');seeds.add(a.seed);}}
 return p;
}

function fileFor(stage,i){return path.join(OUT,stage+'-'+String(i+1).padStart(2,'0')+'.json')}
const ROUNDS=4;
function leagueSchedule(plan,stage,roster){
 // Old committed seeds 0..3; retain mirror decisions. Correct the engine's seed-driven
 // identity rotation by assigning names to the four actual floor seats from left to right.
 const seatOffset=plan.attempts[stage][0].firstWord%4;
 const firstOffset=plan.attempts[stage][1].firstWord%4;
 return plan.attempts[stage].slice(0,4).map((a,r)=>{
   const layout=create(a.seed,{names:roster,seatSwap:a.seatSwap,first:0,qualify:2});
   const indices=layout.players.slice().sort((p,q)=>p.x-q.x).map(p=>p.id);
   const names=Array(4);
   indices.forEach((id,s)=>{names[id]=roster[(s+seatOffset+r)%4]});
   return {seed:a.seed,names,first:names.indexOf(roster[(firstOffset+r)%4]),seatSwap:a.seatSwap,qualify:2};
 });
}
function initialContest(roster,slots){return {qualified:[],remaining:roster.slice(),need:slots,attempts:0}}
function initialStage(stage,roster){
 return {stage,roster,phase:stage==='Final'?'final':'league',scores:Object.fromEntries(roster.map(n=>[n,0])),
 rounds:[],qualified:[],next:0,extra:stage==='Final'?0:ROUNDS,contest:initialContest(roster,stage==='Final'?1:2),last:null};
}
function expected(plan,t){
 const c=t.contest;
 must(t.phase!=='done'&&c.need>=1&&c.need<c.remaining.length,'Unresolved qualification cannot be restarted automatically; no arbitrary tiebreak');
 if(t.phase==='league'&&c.attempts===0)return leagueSchedule(plan,t.stage,t.roster)[t.rounds.length];
 const a=plan.attempts[t.stage][t.extra];must(a,'Precommitted replay plan exhausted; no further match');
 return {seed:a.seed,names:c.remaining.slice(),first:a.firstWord%c.remaining.length,seatSwap:a.seatSwap,qualify:c.need};
}
function rankGroup(t){
 const ranked=t.roster.slice().sort((a,b)=>t.scores[b]-t.scores[a]);
 const cut=t.scores[ranked[1]],above=ranked.filter(n=>t.scores[n]>cut),tie=ranked.filter(n=>t.scores[n]===cut);
 const need=2-above.length;
 t.qualified=above;
 if(tie.length===need){t.qualified.push(...tie);t.phase='done';t.contest=null;}
 else {must(tie.length>need,'Invalid league ranking');t.phase='tiebreak';t.contest=initialContest(tie,need);}
}
function applyResult(t,a,names){
 const c=t.contest;
 const take=(ids,k)=>{must(Array.isArray(ids)&&new Set(ids).size===ids.length&&ids.every(i=>Number.isInteger(i)&&i>=0&&i<names.length),'Invalid '+k);return ids.map(i=>names[i]);};
 const confirmed=take(a.qualifiers,'qualifiers'),candidates=take(a.replayCandidates,'replayCandidates');
 must(confirmed.length<=c.need&&!confirmed.some(n=>candidates.includes(n))&&!confirmed.some(n=>c.qualified.includes(n)),'Bad terminal qualifications');
 must(equal(names.slice().sort(),c.remaining.slice().sort()),'Unexpected contestants');
 c.qualified.push(...confirmed);
 c.need-=confirmed.length;
 must((a.resolved&&c.need===0)||(!a.resolved&&c.need===a.unresolvedSlots&&c.need>0),'Invalid unresolved slots');
 c.remaining=a.resolved?[]:t.roster.filter(n=>candidates.includes(n));
 if(t.phase!=='league'||c.attempts>0)t.extra++;
 c.attempts++;t.next++;t.last={reason:a.resultReason,resolved:a.resolved,turns:a.turn,confirmed,remaining:c.remaining.slice()};
 if(c.need>0){must(c.remaining.length>0,'No replay candidates: no winner declared');return;}
 if(t.phase==='league'){
   must(c.qualified.length===2,'Expected two scorers');
   for(const n of c.qualified)t.scores[n]++;
   t.rounds.push({round:t.rounds.length+1,scorers:c.qualified.slice(),attempts:c.attempts});
   if(t.rounds.length===ROUNDS)rankGroup(t);
   else t.contest=initialContest(t.roster,2);
 }else{
   t.qualified.push(...c.qualified);t.phase='done';t.contest=null;
 }
}
function verifyAndAdvance(plan,t,r){
 verifyReplay(r);
 const exp=expected(plan,t);
 must(r.seed===exp.seed&&equal(r.options,{names:exp.names,first:exp.first,seatSwap:exp.seatSwap,qualify:exp.qualify}),'Replay plan mismatch');
 applyResult(t,r.result,exp.names);
}
function stateOf(plan,stage,roster){
 const t=initialStage(stage,roster);
 const names=fs.existsSync(OUT)?fs.readdirSync(OUT).filter(f=>f.startsWith(stage+'-')&&f.endsWith('.json')).sort():[];
 for(let i=0;i<names.length;i++){
   must(names[i]===path.basename(fileFor(stage,i)),'Replay gap or invalid filename');
   must(t.phase!=='done','Replay after resolution');
   verifyAndAdvance(plan,t,read(fileFor(stage,i)));
 }
 return t;
}
function states(plan){
 const A=stateOf(plan,'A',GROUPS.A),B=stateOf(plan,'B',GROUPS.B);
 const roster=A.phase==='done'&&B.phase==='done'?[...A.qualified,...B.qualified]:null;
 const Final=roster?stateOf(plan,'Final',roster):null;
 if(!roster)must(!fs.existsSync(fileFor('Final',0)),'Final replay before group qualification');
 return {A,B,Final};
}
function display(s){
 for(const stage of ['A','B','Final']){
   const t=s[stage];
   if(!t){console.log(stage+': waiting for both groups');continue;}
   const c=t.contest;
   console.log(stage+': '+(t.phase==='done'?'COMPLETE':t.phase==='league'?'Round '+(t.rounds.length+1)+'/4':t.phase==='tiebreak'?'QUALIFICATION TIEBREAK':'FINAL')+' | qualified='+(t.qualified.join(', ')||'-')+' | matches='+t.next);
   if(stage!=='Final'){
     console.log('  SCORE: '+t.roster.map(n=>n+' '+t.scores[n]).join(' | '));
     for(const r of t.rounds)console.log('  R'+r.round+': '+r.scorers.join(', ')+' +1 each ('+r.attempts+' match(es))');
   }
   if(c)console.log('  Next: '+c.remaining.join(', ')+' | open slots='+c.need+(c.qualified.length?' | confirmed for current contest='+c.qualified.join(', '):'')+(c.attempts?' | REPLAY':''));
 }
}
function scheduleCheck(plan){
 for(const stage of ['A','B']){
   const roster=GROUPS[stage],sched=leagueSchedule(plan,stage,roster);
   for(const n of roster){
     const positions=sched.map(a=>create(a.seed,a).players.sort((p,q)=>p.x-q.x).findIndex(p=>p.name===n));
     must(new Set(positions).size===4,'Seat balance failure');
     must(sched.filter(a=>a.names[a.first]===n).length===1,'First-player balance failure');
   }
 }
}
function selftest(plan){
 scheduleCheck(plan);
 const names=['Practice A','Practice B','Practice C','Practice D'];
 const r=runFreeForAll(1297,Array(4).fill(BASELINE_POLICY),{first:0,seatSwap:false,names,qualify:2});
 verifyReplay(r);
 // Synthetic adjudications exercise all scoring, partial resolution and cutline cases.
 const t=initialStage('A',names);
 const done=(ids)=>({qualifiers:ids,replayCandidates:[],resolved:true,unresolvedSlots:0,resultReason:'qualified'});
 applyResult(t,done([0,1]),names);
 applyResult(t,done([0,2]),names);
 applyResult(t,{qualifiers:[0],replayCandidates:[1,2],resolved:false,unresolvedSlots:1,resultReason:'qualification-tie'},names);
 must(t.rounds.length===2&&t.scores[names[0]]===2&&t.contest.qualified[0]===names[0],'Partial score must not finalize');
 applyResult(t,done([0]),[names[1],names[2]]);
 applyResult(t,done([2,3]),names);
 must(t.phase==='tiebreak'&&equal(t.qualified,[names[0]])&&equal(t.contest.remaining,[names[1],names[2]])&&t.contest.need===1,'Cutline tie failed');
 applyResult(t,done([1]),[names[1],names[2]]);
 must(t.phase==='done'&&equal(t.qualified,[names[0],names[2]])&&Object.values(t.scores).reduce((a,b)=>a+b)===8,'Final qualifiers failed');
 console.log('PASS: 4 seats / 4 first opportunities each; synthetic partial replay and cutline tie; baseline replay verified. No official policies run.');
}
function main(){
 const cmd='status',stage=undefined;
 must(cmd!=='prepare','Existing private seed plan retained; no regeneration permitted');
 const {hashes,policies}=validate(),plan=getPlan(hashes);
 scheduleCheck(plan);
 if(cmd==='selftest'){selftest(plan);return}
 const s=states(plan);
 if(cmd==='status'){console.log('8 frozen submissions verified, rules '+RULES.version+' | Four-round group stage, 1 point per qualifier');display(s);console.log('Seed commitment: '+fs.readFileSync(COMMITMENT,'utf8').trim());return}
 must(cmd==='run'&&['A','B','Final'].includes(stage),'Usage: node tournament.mjs status | run A | run B | run Final');
 const t=s[stage];must(t,'Both groups must resolve first');must(t.phase!=='done','Stage already complete');
 const exp=expected(plan,t);
 const r=runFreeForAll(exp.seed,exp.names.map(n=>policies[n]),{first:exp.first,seatSwap:exp.seatSwap,names:exp.names,qualify:exp.qualify});
 const f=fileFor(stage,t.next);verifyAndAdvance(plan,t,r);fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(f,JSON.stringify(r,null,2)+'\n',{flag:'wx'});verifyReplay(read(f));
 console.log('Verified replay: '+f);console.log('Result: '+r.result.resultReason);
 display(s);
}
try{main()}catch(e){console.error('ERROR: '+e.message);process.exitCode=1}
