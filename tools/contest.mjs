#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {create,step,choosePolicy,BASELINE_POLICY,compilePolicy,RULES,SDK} from '../src/engine.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.resolve(here,'..');
const ENGINE=path.join(ROOT,'src','engine.mjs');
export const PUBLIC_SEEDS=[1297,4421,7139,12893,65327,82151,147257,999983,1342189,2163901,3145721,5242879];
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const engineDigest=()=>sha(fs.readFileSync(ENGINE));
export const hashState=s=>sha(JSON.stringify(s));
function fail(m){throw Error(m);}
const write=(f,x)=>{fs.mkdirSync(path.dirname(path.resolve(f)),{recursive:true});fs.writeFileSync(f,JSON.stringify(x,null,2)+'\n');};
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const policyFile=(f)=>{if(fs.statSync(f).size>32768)fail('policy exceeds 32 KiB');let bytes=fs.readFileSync(f),policy=JSON.parse(bytes);compilePolicy(policy);return {policy,digest:sha(bytes),file:path.resolve(f)};};
const nameOf=(p,idx=0)=>p.name&&typeof p.name==='string'?p.name.slice(0,24):'Policy '+(idx+1);
function seedCheck(nums){if(!Array.isArray(nums)||nums.length===0||nums.length>500||nums.some(n=>!Number.isInteger(n)||n<1||n>4294967295)||new Set(nums).size!==nums.length)fail('seeds must be unique 32-bit positive integers (1–500 values)');return nums;}
export function newStats(n){return {shots:0,hits:0,balloonMoves:0,damage:Array(n).fill(0)};}
export function tally(stats,event){
 const otherDamage=event.damage.reduce((sum,d,id)=>id===event.actor?sum:sum+d,0);
 if(event.type==='throw'||event.type==='melee'){stats.shots++;stats.hits+=otherDamage>0?1:0;}
 else if(event.type==='balloon')stats.balloonMoves++;
 stats.damage[event.actor]+=otherDamage;
}
export function resultOf(s,st){return {winner:s.winner,turn:s.turn,players:s.players.map(p=>({...p})),damage:st.damage,winners:s.winners,placements:s.placements,qualifiers:s.qualifiers,tiebreaks:s.tiebreaks,resolved:s.resolved,resultReason:s.resultReason,unresolvedSlots:s.unresolvedSlots,replayCandidates:s.replayCandidates};}
export function runFreeForAll(seed,policies,{first=0,seatSwap=false,names=policies.map(nameOf),qualify=1}={}){
 if(!Array.isArray(policies)||policies.length<2||policies.length>8||names.length!==policies.length)fail('2–8 policies and names required');
 let options={names,first,seatSwap,qualify},s=create(seed,options),actions=[],stateHashes=[hashState(s)],compiled=policies.map(compilePolicy),stats=newStats(policies.length);
 while(s.winner===null){
  const action=choosePolicy(s,compiled[s.active]);
  if(!action)fail('no legal action');
  const {state,event}=step(s,action);
  actions.push(action);stateHashes.push(hashState(state));tally(stats,event);s=state;
 }
 const result=resultOf(s,stats);
 return {version:1,rulesVersion:RULES.version,seed,options,actions,stateHashes,result,stats};
}
export function runMatch(seed,p0,p1,options={}){return runFreeForAll(seed,[p0,p1],options);}
export function verifyReplay(replay){
 if(!replay||replay.version!==1||replay.rulesVersion!==RULES.version||!Array.isArray(replay.actions)||!Array.isArray(replay.stateHashes)||replay.stateHashes.length!==replay.actions.length+1)fail('invalid replay structure or rules version');
 seedCheck([replay.seed]);
 const o=replay.options;
 if(!o||!Array.isArray(o.names)||o.names.length<2||o.names.length>8||!Number.isInteger(o.first)||o.first<0||o.first>=o.names.length||typeof o.seatSwap!=='boolean')fail('invalid replay options');
 let s=create(replay.seed,o),stats=newStats(o.names.length);
 if(replay.actions.length>s.maxTurns*3)fail('too many actions');
 if(hashState(s)!==replay.stateHashes[0])fail('initial state hash differs');
 for(let i=0;i<replay.actions.length;i++){
   const {state,event}=step(s,replay.actions[i]);s=state;tally(stats,event);
   if(hashState(s)!==replay.stateHashes[i+1])fail('state hash differs after action '+(i+1));
 }
 const result=resultOf(s,stats);
 if(s.winner===null||!replay.result||Object.keys(result).some(k=>JSON.stringify(result[k])!==JSON.stringify(replay.result[k])))fail('replay result differs');
 if(JSON.stringify(replay.stats)!==JSON.stringify(stats)||JSON.stringify(replay.result.damage)!==JSON.stringify(stats.damage))fail('replay statistics differ');
 return {verified:true,turns:s.turn,actions:s.actionIndex,winner:s.winner,resolved:s.resolved,resultReason:s.resultReason,qualifiers:s.qualifiers,unresolvedSlots:s.unresolvedSlots,finalHash:hashState(s)};
}
function league(records,seeds,outdir=null){
 const standings=records.map((r,id)=>({name:nameOf(r.policy,id),digest:r.digest,played:0,win:0,loss:0,draw:0,points:0,unresolved:0}));
 const pairings=[];let matches=0,turns=0,shots=0,hits=0,balloonMoves=0,unresolved=0;
 for(let i=0;i<records.length;i++)for(let j=i+1;j<records.length;j++){
  const pair={i,j,matches:0,wins:[0,0],draws:0,avgTurns:0};
  for(const seed of seeds)for(const seatSwap of [false,true])for(const first of [0,1]){
   const replay=runMatch(seed,records[i].policy,records[j].policy,{first,seatSwap,names:[standings[i].name,standings[j].name]});
   const a=standings[i],b=standings[j],f=replay.result.winner;
   a.played++;b.played++;
   if(!replay.result.resolved){a.draw++;b.draw++;a.unresolved++;b.unresolved++;pair.draws++;unresolved++;}
   else if(f===0){a.win++;b.loss++;a.points++;pair.wins[0]++;}
   else{a.loss++;b.win++;b.points++;pair.wins[1]++;}
   pair.matches++;pair.avgTurns+=replay.result.turn;matches++;turns+=replay.result.turn;
   shots+=replay.stats.shots;hits+=replay.stats.hits;balloonMoves+=replay.stats.balloonMoves;
   if(outdir)write(path.join(outdir,'replays',`p${i}-p${j}-seed${seed}-first${first}-swap${Number(seatSwap)}.json`),replay);
  }
  pair.avgTurns=+(pair.avgTurns/pair.matches).toFixed(2);
  pairings.push(pair);
 }
 standings.sort((a,b)=>b.win-a.win||a.name.localeCompare(b.name));
 for(let i=0;i<standings.length;i++)standings[i].rank=i>0&&standings[i].win===standings[i-1].win?standings[i-1].rank:i+1;
 return {version:1,rulesVersion:RULES.version,SDK:SDK.version,engineDigest:engineDigest(),seeds,records:standings,pairings,stats:{matches,unresolved,avgTurns:+(turns/matches).toFixed(2),shots,hits,hitRate:shots?+(hits/shots).toFixed(4):0,balloonMoves}};
}
function frozenManifest(out,files){
 if(files.length<2||files.length>8)fail('need 2–8 independent policy JSON files');
 if(fs.existsSync(out))fail('manifest already exists; preserve original freeze or choose a new path');
 const records=files.map(policyFile);
 if(new Set(records.map(r=>r.digest)).size!==records.length)fail('duplicate policy bytes');
 if(new Set(records.map((r,i)=>nameOf(r.policy,i))).size!==records.length)fail('policy names must be unique');
 const dir=path.dirname(path.resolve(out));const body={format:'PillowFightFreeze/1',frozenAt:new Date().toISOString(),rulesVersion:RULES.version,sdk:SDK.version,engineDigest:engineDigest(),policyFiles:records.map((r,i)=>({name:nameOf(r.policy,i),sha256:r.digest,file:path.relative(dir,r.file).split(path.sep).join('/')}))};
 write(out,body);return {manifest:out,sha256:sha(fs.readFileSync(out)),policies:body.policyFiles};
}
function loadFrozen(file){
 const m=read(file);if(m.format!=='PillowFightFreeze/1'||m.rulesVersion!==RULES.version||m.sdk!==SDK.version||m.engineDigest!==engineDigest()||!Array.isArray(m.policyFiles)||m.policyFiles.length<2||m.policyFiles.length>8)fail('manifest rules/engine mismatch');
 const dir=path.dirname(path.resolve(file));
 return m.policyFiles.map((a,i)=>{let r=policyFile(path.resolve(dir,a.file));if(r.digest!==a.sha256||nameOf(r.policy,i)!==a.name)fail('frozen policy digest/name mismatch: '+a.name);return r;});
}
function main(argv){
 const [cmd,...args]=argv;
 const base={policy:BASELINE_POLICY,digest:sha(JSON.stringify(BASELINE_POLICY))};
 if(cmd==='match'){
  const [seedText,p0,p1,out]=args;const [seed]=seedCheck([Number(seedText)]);if(!p0||!p1)fail('provide 2 policy files or baseline');
  const rec=runMatch(seed,p0==='baseline'?BASELINE_POLICY:policyFile(p0).policy,p1==='baseline'?BASELINE_POLICY:policyFile(p1).policy);
  if(out)write(out,rec);
  console.log(JSON.stringify({result:rec.result,stats:rec.stats,replay:out??null},null,2));
 }else if(cmd==='ffa'){
 const [seedText,out,...files]=args;const [seed]=seedCheck([Number(seedText)]);if(!out)fail('FFA replay output required');
 const roster=['GPT','Claude','DeepSeek','Gemini','Grok','Qwen','Kimi','GLM'];
 const qarg=files.find(x=>x.startsWith('--qualify=')),policyArgs=files.filter(x=>!x.startsWith('--qualify=')),qualify=qarg?Number(qarg.slice(10)):1;
 const ps=policyArgs.length?policyArgs:Array(4).fill('baseline');
 const rec=runFreeForAll(seed,ps.map(f=>f==='baseline'?BASELINE_POLICY:policyFile(f).policy),{qualify,names:ps.map((f,i)=>f==='baseline'?roster[i]:nameOf(policyFile(f).policy,i))});
 write(out,rec);console.log(JSON.stringify({result:rec.result,stats:rec.stats,replay:out,algorithm:'demonstration unless a policy file supplied'},null,2));
 } else if(cmd==='verify'){console.log(JSON.stringify(verifyReplay(read(args[0])),null,2));}
 else if(cmd==='train'){
   const [file,out]=args;if(!file)fail('train accepts only one submitted policy vs public baseline');
   const r=policyFile(file),report=league([r,base],PUBLIC_SEEDS,out??null);report.stage='public training against baseline only';if(out)write(path.join(out,'results.json'),report);console.log(JSON.stringify(report,null,2));
 }else if(cmd==='freeze'){
   const [out,...files]=args;console.log(JSON.stringify(frozenManifest(out,files),null,2));
 }else if(cmd==='finals'){
   const [manifest,seedfile,out]=args;if(!manifest||!seedfile||!out)fail('finals requires frozen manifest, external seed JSON file, new output directory');
   const records=loadFrozen(manifest),seeds=seedCheck(read(seedfile));
   if(seeds.some(n=>PUBLIC_SEEDS.includes(n)))fail('finals seeds must be disjoint from public training seeds');
   if(fs.existsSync(out))fail('new output directory required');
   const report=league(records,seeds,out);report.stage='finals';report.freezeDigest=sha(fs.readFileSync(manifest));report.seedFileDigest=sha(fs.readFileSync(seedfile));write(path.join(out,'results.json'),report);console.log(JSON.stringify(report,null,2));
 } else if(cmd==='public-seeds')console.log(JSON.stringify(PUBLIC_SEEDS));
 else {
   console.log('Usage: node tools/contest.mjs match <seed> <policy.json|baseline> <policy.json|baseline> [replay.json]\n       node tools/contest.mjs ffa <seed> <replay.json> [--qualify=2] [2–8 policy.json|baseline]\n       node tools/contest.mjs verify <replay.json>\n       node tools/contest.mjs train <policy.json> [outdir]\n       node tools/contest.mjs freeze <manifest.json> <policy1.json> ...\n       node tools/contest.mjs finals <manifest.json> <external-seeds.json> <new-outdir>\n       node tools/contest.mjs public-seeds');
   if(cmd&&cmd!=='--help')process.exitCode=1;
 }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))try{main(process.argv.slice(2));}catch(e){console.error('ERROR:',e.message);process.exitCode=1;}
