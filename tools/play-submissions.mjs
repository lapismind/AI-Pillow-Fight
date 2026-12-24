import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
import {RULES,compilePolicy} from '../src/engine.mjs';
import {runFreeForAll,verifyReplay} from './contest.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const names=['GPT','DeepSeek','Kimi','GLM','Gemini','Qwen','Claude','Grok'];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function fail(m){throw Error(m)}
function load(){
 const manifest=fs.readFileSync(path.join(ROOT,'SHA256SUMS.txt'),'utf8').trim().split(/\r?\n/);
 const expected={};for(const l of manifest){const m=l.match(/^([0-9a-f]{64})  submissions\/([A-Za-z]+)\/policy\.json$/);if(!m||!names.includes(m[2])||expected[m[2]])fail('Invalid manifest');expected[m[2]]=m[1]}
 const p={};for(const n of names){const f=path.join(ROOT,'submissions',n,'policy.json'),b=fs.readFileSync(f);if(!expected[n]||sha(b)!==expected[n])fail('Hash mismatch: '+n);const policy=JSON.parse(b);compilePolicy(policy);p[n]=policy;}
 if(sha(fs.readFileSync(path.join(ROOT,'src','engine.mjs')))!=='2e02f5671f078084756a91e3cba6a9b4a94fc799c3983449b83cdabef25ac94a')fail('Referee engine hash mismatch');
 if(sha(fs.readFileSync(path.join(ROOT,'tools','contest.mjs')))!=='4898abdfda675e8e0c03b062c1f35a5791957ddc617712aa84bd71ba4da3d3a8')fail('Contest hash mismatch');
 return p;
}
try{
 const [cmd='check',...args]=process.argv.slice(2);const policies=load();
 if(cmd==='check'){console.log('Eight frozen submissions and referee V'+RULES.version+' verified.');}
 else if(cmd==='match'){
  const [seedText,out,...a]=args,seed=Number(seedText),ns=a.filter(x=>!x.startsWith('--'));
  const q=Number(a.find(x=>x.startsWith('--qualify='))?.split('=')[1]??1),first=Number(a.find(x=>x.startsWith('--first='))?.split('=')[1]??0),seatSwap=a.includes('--mirror');
  if(a.filter(x=>x.startsWith('--')).some(x=>!/^(--qualify=\d+|--first=\d+|--mirror)$/.test(x)))fail('Unknown option');
  if(!Number.isSafeInteger(seed)||seed<=0||seed>4294967295||!out||ns.length<2||ns.length>8||new Set(ns).size!==ns.length||!ns.every(x=>names.includes(x)))fail('Provide a seed, new output path and 2–8 distinct model names');
  if(!Number.isInteger(q)||q<1||q>=ns.length||!Number.isInteger(first)||first<0||first>=ns.length)fail('Invalid qualifier count or first player');
  const dest=path.resolve(out);if(fs.existsSync(dest))fail('Refusing to overwrite replay');
  const r=runFreeForAll(seed,ns.map(n=>policies[n]),{names:ns,first,seatSwap,qualify:q});verifyReplay(r);
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(r,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({mode:'new demonstration, not the official tournament',seed,qualifiers:r.result.qualifiers.map(i=>ns[i]),resolved:r.result.resolved,reason:r.result.resultReason,replayCandidates:r.result.replayCandidates.map(i=>ns[i]),unresolvedSlots:r.result.unresolvedSlots,verified:true,replay:dest},null,2));
 }else if(cmd==='verify'){
  if(args.length!==1)fail('Provide one replay path');console.log(JSON.stringify(verifyReplay(JSON.parse(fs.readFileSync(args[0],'utf8'))),null,2));
 }else fail('Usage: node tools/play-submissions.mjs check | match <seed> <new-replay.json> <model> <model> [...models] [--qualify=N] [--first=N] [--mirror] | verify <replay.json>');
}catch(e){console.error('ERROR:',e.message);process.exitCode=1}