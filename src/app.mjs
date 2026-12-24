import {create,step,preview,availableActions,chooseBaseline,RULES,LANDINGS,ARENA,WEAPONS,balloonTick,moveTargets,meleeDamage,createBalloonPickupPreview,advanceBalloonPickup} from './engine.mjs';
import {Renderer,presentationAt} from './render.mjs';
import {attackDelayMs,isAttack,balloonDisplayMs} from './timing.mjs';
import {getVolume,setVolume,soundReady,playSound,actionSound,impactSound,endSound} from './sound.mjs';
const $=i=>document.getElementById(i),q=s=>document.querySelectorAll(s);
const cs=['Claude','DeepSeek','GPT','Gemini','Grok','Qwen','Kimi','GLM'],plLabel={left:'左书柜顶',leftSofa:'左沙发',leftInner:'左壁柜',center:'茶几',centerHigh:'二楼连廊',rightInner:'右壁柜',rightSofa:'右沙发',right:'右书柜顶',floor:'地板'},labels={pillow:'枕头',token:'水球',balloon:'气球',spring:'纸飞机',sticky:'水枪',rice:'白米饭',shield:'雨伞',feather:'羽毛',pass:'结束回合'};
let names=cs.slice(0,4),seed=1224,mode='human',init,state,history=[],snapshots=[],stats,saved=null,skins=[],kind='pillow',direction=1,angle=35,power=42,lockX=900,anim=null,wait=0,fl=0,stopped=false,single=false,speed=1,ready=false,tip=[],action=null,episode=0,overrideLanding=null,drag=null,cameraX=null,cameraY=null,overview=false,leftMs=15000,flight=null,botPending=null,botSeq=0,charging=null,pendingThink=null,koHoldMs=0,resultPending=false;const flightKeys=new Set();
const HUD_THEMES={GPT:'#acb9ff',Claude:'#e6a57c',DeepSeek:'#83bafa',Gemini:'#baa6ff',Grok:'#e8b47a',Qwen:'#a1a8fa',Kimi:'#c4c5e7',GLM:'#becce1'};
const TURN_MS=15000;
const renderer=new Renderer($('arena')),enc=new TextEncoder(),message=x=>$('comment').textContent=x;
const live=()=>state.players.filter(p=>p.alive);
const near=()=>live().filter(p=>p.id!==state.active).sort((a,b)=>Math.hypot(a.x-state.players[state.active].x,a.y-state.players[state.active].y)-Math.hypot(b.x-state.players[state.active].x,b.y-state.players[state.active].y))[0];
function visiblePresentation(){
 if(flight?.pickupPreview){const f=flight.pickupPreview;return {players:state.players.map(p=>p.id===flight.player?f.player:p),pickups:f.pickups,events:f.events};}
 if(anim)return presentationAt(anim.before,state,anim.event,Math.min(1,anim.t/anim.len),anim.dropOnly);
 return {players:state.players,pickups:state.pickups,events:[]};
}
const stock=(me,k)=>k==='pillow'?Infinity:k==='balloon'?Number(!state.movedThisTurn):k==='shield'?(!state.shieldUsedThisTurn?me.shields:0):me[WEAPONS[k]?.stock]||0;
const canAct=()=>ready&&mode==='human'&&!anim&&!flight&&!koHoldMs&&state.winner===null&&state.active===0&&state.players[0].alive;
const capTurns=()=>state.maxTurns||RULES.maxTurns;
const digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify(x)))),v=>v.toString(16).padStart(2,'0')).join('');
let worker=null;try{worker=new Worker(new URL('./bot-worker.mjs',import.meta.url),{type:'module'});}catch{}
function cancelBot(){botPending=null}
if(worker){worker.onmessage=e=>{if(botPending&&e.data.id===botPending.id){botPending.action=e.data.action;botPending.error=e.data.error}};worker.onerror=()=>{worker=null;if(botPending)botPending.error='worker fallback'}};
function bot(){
 if(!botPending){botPending={id:++botSeq};if(worker)worker.postMessage({id:botPending.id,state});else botPending.action=chooseBaseline(state);return null}
 if(botPending.error){const a=chooseBaseline(state);botPending=null;return a}
 if(botPending.action){const a=botPending.action;botPending=null;return a}return null
}
function setOverview(v){overview=v;document.body.classList.toggle('whole-room',v)}
function follow(reset=false){setOverview(false);cameraX=null;cameraY=null;if(reset)renderer.resetCamera?.();$('follow').setAttribute('aria-pressed','true');$('overview').setAttribute('aria-pressed','false')}
function focus(p){if(!p.alive)return;setOverview(false);cameraX=Math.max(0,Math.min(ARENA.width-1000,p.x-500));cameraY=Math.max(0,Math.min(ARENA.height-520,p.y-340));$('follow').setAttribute('aria-pressed','false');$('overview').setAttribute('aria-pressed','false')}
function mapDraw(){const box=$('mapdots');box.replaceChildren();for(const p of ARENA.platforms){const d=document.createElement('div');d.className='mapplatform';Object.assign(d.style,{left:(100*p.x1/ARENA.width)+'%',width:(100*(p.x2-p.x1)/ARENA.width)+'%',top:(100*p.y/ARENA.height)+'%'});box.append(d)}
 for(const p of live()){const d=document.createElement('div');d.className='mapdot'+(p.id===state.active?' active':'');d.title=p.name;d.dataset.player=String(p.id);d.style.left=100*p.x/ARENA.width+'%';d.style.top=100*(p.y-35)/ARENA.height+'%';box.append(d)}
}
function updateScore(){
 const r=$('roster');r.dataset.count=String(state.players.length);r.replaceChildren();
 for(const p of state.players){const card=document.createElement('button');card.dataset.player=p.id;card.className='seat'+(!p.alive?' isOut':p.id===state.active?' isActive':'');card.title=p.name+(p.alive?' · 点击查看位置':' · 已淘汰');card.onclick=()=>focus(p);
 const im=document.createElement('img');im.src='assets/players/'+skins[p.id]+'/idle.webp';im.alt='';const name=document.createElement('strong');name.textContent=p.name;const hp=document.createElement('div');hp.className='hp-wrap';hp.title=p.hp+' / '+p.maxHp+' HP';const bar=document.createElement('div');bar.className='hp-track';const fill=document.createElement('i');fill.style.width=(100*p.hp/p.maxHp)+'%';if(p.hp<=30)fill.classList.add('danger');bar.append(fill);const val=document.createElement('b');val.textContent=Math.round(p.hp)+' / '+p.maxHp;hp.append(bar,val)
 const stat=document.createElement('small');stat.textContent=!p.alive?'淘汰':(p.guard?'☂'+p.guard+' '+(p.guardDirection===-1?'←':'→')+' ':'')+(mode==='human'&&p.id===0?'你':p.id===state.active?'行动中':'等待');if(mode==='human'&&p.id===0)stat.className='isMe';card.append(im,name,hp,stat);r.append(card)}
 $('wind').textContent='风 '+(state.wind<0?'←':'→')+' '+('▮'.repeat(Math.min(5,1+Math.floor(Math.abs(state.wind)/.008))))+' / 阵风';
 updateTurnHud();
 $('matchmeta').textContent=({2:'双人练习',4:'四人混战',8:'八人混战'}[state.players.length]??state.players.length+'人混战')+' · '+live().length+'/'+state.players.length+' 在场';mapDraw()
}
function hudInventoryButtons(p,stocks){
 if(mode!=='human'||(!flight&&!anim)||p.id!==0)return;
 for(const [kind,key] of stocks){const b=document.querySelector('[data-kind="'+kind+'"] b');if(b)b.textContent=String(p[key]??0);}
}
function updateTurnHud(paused=false){
 const frame=anim?.before??state,actor=anim?.event?.actor??frame.active,skin=skins[actor]??cs[0];
 const visible=visiblePresentation(),p=visible.players[actor]??frame.players[actor];
 const currentStocks=[['token','tokens'],['spring','springs'],['sticky','stickies'],['rice','rice'],['shield','shields']];
 const stockKey=currentStocks.map(([k,key])=>p[key]??0).join(',');
 const inv=$('hudStocks');
 if(inv.dataset.key!==stockKey){
  inv.dataset.key=stockKey;inv.replaceChildren();
  for(const [k,key] of currentStocks){const n=p[key]??0;if(!n)continue;const chip=document.createElement('span');chip.className='stock-item';chip.title=labels[k]+' ×'+n;chip.dataset.stockKind=k;const i=document.createElement('img');i.src='assets/props/'+k+'.webp';i.alt=labels[k];chip.append(i,document.createTextNode('×'+n));inv.append(chip);}
  if(!inv.childElementCount)inv.textContent='暂无道具';
 }
 hudInventoryButtons(p,currentStocks);
 // The regular roster displays true health at the same revealed moment.
 for(const x of visible.players){const card=$('roster').querySelector('[data-player="'+x.id+'"]');if(!card)continue;const fill=card.querySelector('.hp-track i'),val=card.querySelector('.hp-wrap b');fill.style.width=100*x.hp/x.maxHp+'%';fill.classList.toggle('danger',x.hp<=30);val.textContent=x.hp+' / '+x.maxHp;}
 $('turnHud').dataset.pickupsRemaining=visible.pickups.length;
 $('turnHud').dataset.actionIndex=frame.actionIndex;
 $('turnHud').dataset.progress=anim?(Math.min(1,anim.t/anim.len)).toFixed(3):'0';
 $('turnHud').dataset.pickupIds=visible.pickups.map(z=>z.id).join(',');
 const human=mode==='human'&&actor===0,finished=state.winner!==null&&!anim;
 const isLive=human&&!anim&&!finished;
 const time=human?Math.max(0,leftMs):TURN_MS;
 const phase=koHoldMs>0?'淘汰确认':finished?'比赛结束':paused?'暂停':anim?'动作播放':human?(flight?'气球飞行':charging?'枕头蓄力':'行动时间'):mode==='replay'?'回放 · 时限参考':pendingThink?'思考演出 · 时限参考':'AI · 时限参考';
 const hud=$('turnHud'),portrait=$('hudPortrait'),src='assets/players/'+skin+'/idle.webp';
 if(hud.dataset.actor!==String(actor)||hud.dataset.skin!==skin){
  hud.dataset.actor=actor;hud.dataset.skin=skin;hud.style.setProperty('--actor-color',HUD_THEMES[skin]??'#a9c9e4');
 }
 if(portrait.getAttribute('src')!==src)portrait.src=src;
 $('activeTag').textContent='TURN '+String(Math.min(capTurns(),Math.max(1,frame.turn+(finished?0:1)))).padStart(2,'0');
 $('hudName').textContent=p.name;$('hudName').title=p.name;
 $('hudHp').textContent=p.hp+' / '+p.maxHp;
 $('hudHpTrack').setAttribute('aria-valuenow',String(p.hp));$('hudHpTrack').setAttribute('aria-valuemax',String(p.maxHp));$('hudHpTrack').setAttribute('aria-valuemin','0');
 $('hudHpFill').style.width=(100*p.hp/p.maxHp)+'%';
 $('hudTime').textContent=finished?'—':Math.ceil(time/1000)+'s';
 $('hudPhase').textContent=phase;$('hudClockFill').style.width=(finished?0:100*time/TURN_MS)+'%';
 hud.classList.toggle('hud-low',isLive&&time<4500);
 hud.classList.toggle('hud-frozen',!isLive||paused);
 hud.dataset.phase=phase;hud.dataset.clockMs=Math.round(time);
 $('timerNum').textContent=$('hudTime').textContent;$('timerLabel').textContent=phase;
 $('timerbar').style.width=$('hudClockFill').style.width;$('timerbar').classList.toggle('low',isLive&&time<4500);
}
function landingOpts(){
 let found=availableActions(state).filter(a=>a.kind==='balloon'&&typeof a.platform==='string');$('landing').replaceChildren();for(const a of found){const l=moveTargets(state).find(p=>p.platform===a.platform&&p.x===a.x);if(!l)continue;const z=state.pickups.find(z=>Math.hypot(z.x-l.x,z.y-l.y)<38),opt=document.createElement('option');opt.value=a.platform+':'+a.x;opt.textContent=(plLabel[a.platform]??a.platform)+' '+a.x+(z?' · '+labels[z.type]:'');$('landing').append(opt)}
 const n=found.find(a=>a.platform+':'+a.x===overrideLanding)??found.find(a=>state.pickups.some(z=>z.x===a.x&&z.y===moveTargets(state).find(x=>x.platform===a.platform&&x.x===a.x)?.y))??found[0];if(n)$('landing').value=n.platform+':'+n.x
}
function calc(){
 const can=canAct(),me=state.players[state.active];if(stock(me,kind)<=0)kind='pillow';
 const manual=kind==='balloon';let minAngle=kind==='sticky'?-75:15,maxAngle=kind==='sticky'?75:85;angle=Math.max(minAngle,Math.min(maxAngle,angle));$('angle').min=minAngle;$('angle').max=maxAngle;action=(kind==='shield'?{kind:'shield',direction}:manual?{kind:'balloon'}:kind==='pillow'?{kind:'melee',charge:charging?Math.max(1,Math.min(100,Math.round(charging.elapsed/12))):1,direction}:kind==='spring'?{kind:'airstrike',weapon:'spring',x:lockX}:{kind:'throw',weapon:kind,direction,angle,power});tip=[];
 if(can&&action.kind==='throw')try{const e=preview(state,action).event;tip=e.trajectory.slice(0,Math.max(3,Math.floor(e.trajectory.length*.70)))}catch{}
 $('aval').textContent=angle+'°';$('pval').textContent=power+'%';$('angle').value=angle;$('power').value=power;$('dir').textContent=direction===1?'向右 →':'← 向左';$('throws').hidden=manual||kind==='shield'||kind==='pillow'||kind==='spring';$('airstrike').hidden=kind!=='spring';$('lockX').value=lockX;$('lockval').textContent=lockX+' px';$('melee').hidden=kind!=='pillow';$('meleeTurn').textContent=direction===1?'朝右 →':'← 朝左';$('chargeReadout').textContent=(charging?Math.max(1,Math.min(100,Math.round(charging.elapsed/12))):0)+'%';$('chargeFill').style.width=(charging?Math.max(1,Math.min(100,Math.round(charging.elapsed/12))):0)+'%';let chargeValue=action.charge??1,dm=meleeDamage(chargeValue);$('chargeTier').textContent='命中 '+dm.target+' / 反震 '+dm.self+' HP';$('fly').hidden=!manual;$('guard-info').hidden=kind!=='shield';$('shieldDir').textContent=direction===-1?'伞面朝左 ←':'伞面朝右 →';
 q('[data-kind]').forEach(b=>{const n=b.dataset.kind,k=stock(me,n);b.setAttribute('aria-pressed',String(kind===n));b.disabled=!can||k<=0;b.querySelector('b').textContent=k===Infinity?'∞':String(k)});
 $('actioncount').textContent=(state.movedThisTurn?'已飞行':'气球可用')+' · '+(state.shieldUsedThisTurn?'已架伞':'可架伞');for(const i of ['angle','power','dir','landing'])$(i).disabled=!can;
 $('go').disabled=!can&&!flight;const quick=$('quickfly');if(quick)quick.disabled=!can||kind!=='balloon'||!$('landing').value;$('pass').disabled=!can;
 $('go').firstChild.textContent=flight?'松开气球 ':can?({pillow:charging?'松开挥出枕头 ':'按住蓄力 ',token:'抛出水球 ',spring:'锁定空袭 ',sticky:'发射水枪 ',shield:'撑起雨伞 ',rice:'抛出米饭 ',balloon:'按住气球起飞 '}[kind]):(state.winner!==null?'本场已结束 ':anim?'动作进行中 ':'其他选手行动 ');
 $('hint').textContent=flight?'WASD / 方向键飞行；松开鼠标左键落下。注意过高坠落。':({pillow:'枕头是近战，以击退对手为主。蓄力越强，挥击范围越远、击退和反震越强；命中才扣血。',token:'水球命中 '+WEAPONS.token.damage+' HP、飞溅 '+WEAPONS.token.splashDamage+' HP；只伤血，不击退。',spring:'锁定横向位置，垂直空袭 '+WEAPONS.spring.damage+' HP；实体可挡，不击退。',sticky:'直线喷射 '+WEAPONS.sticky.damage+' HP，可向上、水平或向下；不击退。',shield:'选择朝向架伞：同方向远程伤害由 '+RULES.guardDurability+' 点伞耐久抵挡，不耗行动。',rice:'高空爆散米粒，每粒 '+WEAPONS.rice.grainDamage+' HP、单个对手最多 '+RULES.riceDamageCap+' HP；不击退。',balloon:'按住起飞，用 WASD / 方向键移动；松开左键降落。'})[kind];$('fly').querySelector('label').textContent='快捷飞行落点（可选）';$('fly').querySelector('p').textContent='按住起飞键或画面，用 WASD / 方向键移动，松手降落。'
}
function panel(){const human=mode==='human';$('playerctrl').hidden=!human;$('observer').hidden=human;$('human').setAttribute('aria-pressed',String(human));$('watch').setAttribute('aria-pressed',String(!human));$('activity').textContent={human:'自由混战',watch:'基线表演赛',replay:'赛后回放'}[mode];$('observerLabel').textContent=mode==='replay'?'比赛回放':'示范观战';$('obnote').textContent=mode==='replay'?'正在重放校验过的动作，不再询问模型。':'所有席位使用同一公开陪练策略，形象不代表模型正式参赛。';$('pause').textContent=stopped?'播放':'暂停';$('speed').textContent=speed+'×';$('seedtag').textContent='SEED '+String(state.seed).padStart(5,'0');$('save').disabled=state.winner===null||!!anim||resultPending}
function statsFor(n){return {shots:0,hits:0,balloonMoves:0,damage:Array(n).fill(0)}}
function tally(st,e){if(e.type==='throw'||e.type==='melee'){st.shots++;st.hits+=Number(e.damage.some((d,i)=>i!==e.actor&&d>0))}else if(e.type==='balloon')st.balloonMoves++;
 st.damage[e.actor]+=e.damage.reduce((sum,d,i)=>sum+(i!==e.actor?d:0),0)}
function reset(m=mode,replay=null){
 episode++;cancelBot();pendingThink=null;koHoldMs=0;resultPending=false;clearKoBanner();delete $('comment').dataset.thinkMs;mode=m;saved=replay;init=replay?{names:replay.options.names.slice(),first:replay.options.first,seatSwap:replay.options.seatSwap,...(replay.options.qualify?{qualify:replay.options.qualify}:{})}:{names:names.slice(),first:0,seatSwap:false};state=create(replay?replay.seed:seed,init);skins=init.names.map((n,i)=>cs.find(x=>String(n).toLowerCase().includes(x.toLowerCase()))??cs[i%cs.length]);history=[];snapshots=[state];stats=statsFor(state.players.length);anim=null;single=false;stopped=false;wait=600;kind='pillow';overrideLanding=null;flight=null;flightKeys.clear();drag=null;leftMs=15000;charging=null;direction=Math.sign((near()?.x??state.players[0].x+1)-state.players[0].x)||1;$('splash').hidden=true;follow(true);landingOpts();updateScore();panel();calc();message(m==='human'?'先乘气球抢补给，或直接攻击。你的回合有 15 秒。高台易守，但击落代价更大。':m==='replay'?'回放校验通过。':'公开陪练策略混战。')}
function makeMove(a,interactive=false){
 if(!a||anim||koHoldMs>0||state.winner!==null)return;charging=null;pendingThink=null;delete $('comment').dataset.thinkMs;let o,before=state;try{o=step(state,a)}catch(e){message('动作不能执行：'+e.message);return false}let e=o.event;state=o.state;history.push(e.action??a);snapshots.push(state);tally(stats,e);follow();let display=e;

 let len=e.type==='balloon'?balloonDisplayMs(e.moves[0],interactive):e.type==='melee'?850:e.type==='throw'?Math.max(1250,Math.min(2300,(e.trajectory?.length??50)*14+500)):420;
 const maxFall=Math.max(0,...(e.moves??[]).map(m=>m.fallHeight??0));if(maxFall>145)len+=Math.min(1050,Math.round(maxFall*1.2));anim={before,event:display,original:e,dropOnly:interactive,t:0,len,sounded:false};if(!interactive)actionSound(e);else playSound('balloon-release');cancelBot();message(before.players[e.actor].name+' · '+(e.type==='balloon'?'气球移动中':e.type==='melee'?'枕头挥击':e.type==='throw'?(e.action.kind==='airstrike'?'纸飞机空袭':'蓄力投掷'):e.type==='shield'?'撑起雨伞':'结束回合'));calc();panel();return true
}
function clearKoBanner(){
 $('koBanner').hidden=true;$('turnHud').classList.remove('ko-visible');
}
function announceKo(ids){
 const text=ids.map(i=>state.players[i].name).join('、')+(ids.length>1?' 同时淘汰':' 淘汰');
 const remaining='剩余 '+live().length+' / '+state.players.length+' 人';
 $('koNames').textContent=text;$('koRemaining').textContent=remaining;
 $('koBanner').hidden=false;$('turnHud').classList.add('ko-visible');
 // Real-time minimum reading interval, independent of the engine clock.
 // A terminal double KO is fully animated before this extra pause begins.
 koHoldMs=state.winner!==null?Math.max(1100,1300/speed):Math.max(800,1150/speed);
 return text+' · '+remaining;
}
function showResult(s){
 const byId=i=>s.players[i]?.name??String(i),join=ids=>ids.map(byId).join('、');
 const alive=s.players.filter(p=>p.alive).map(p=>p.id),qualified=s.qualifiers??[];
 const normalWin=s.resolved&&s.resultReason==='survivor'&&typeof s.winner==='number';
 const normalQualification=s.resolved&&s.resultReason==='qualified';
 $('splash').hidden=false;$('rankings').replaceChildren();
 let title,note='仅以存活与淘汰顺序判定，不比较羽毛余量或输出。';
 const add=t=>{const li=document.createElement('li');li.textContent=t;$('rankings').append(li)};
 if(normalWin){title=byId(s.winner)+' 获胜';$('finalLabel').textContent='FINAL · 唯一存活者';add('冠军：'+byId(s.winner));}
 else if(normalQualification){title=join(qualified)+' 晋级';$('finalLabel').textContent='FINAL · 已晋级';add('晋级：'+join(qualified));}
 else{
  title='本局未决，建议重赛';$('finalLabel').textContent='FINAL · 未决';
  if(qualified.length&&s.qualify>1)add('已确认晋级：'+join(qualified));
  if(s.resultReason==='turn-limit'){note='达到防挂上限，仍有多名选手存活，不按羽毛或输出强判。';add('仍在场：'+join(alive));}
  else if(s.resultReason==='double-ko'){note='最后选手同时淘汰，没有唯一存活者。';}
  else{note='同次淘汰跨越晋级线，剩余名额待重赛。';add('仍在场：'+join(alive));}
  if(s.qualify>1)add('待决名额：'+(s.unresolvedSlots??Math.max(0,s.qualify-qualified.length)));
  if(s.replayCandidates?.length)add('待重赛选手：'+join(s.replayCandidates));
 }
 const groups=(s.eliminated??[]).slice().reverse();
 for(let i=0;i<groups.length;i++)add((groups[i].length>1?'同时淘汰：':'淘汰：')+join(groups[i]));
 $('winner').textContent=title;$('finishnote').textContent=note+' '+s.turn+' 回合。';
 $('again').textContent=mode==='replay'?'再次回放 ↗':normalWin||normalQualification?'再来一局 ↗':'开始重赛 ↗';
}
function arrive(){
 const e=anim.original??anim.event,prev=anim.before;endSound(e);anim=null;let line=state.players[e.actor].name+'：'+e.summary;
 if(e.damage.some(d=>d>0))line+=' '+e.damage.map((d,i)=>d?state.players[i].name+' −'+d+' HP':'').filter(Boolean).join('，');
 if(e.pickups?.length)line+=' · '+e.pickups.map(z=>state.players[z.player].name+' 拾取'+labels[z.type]).join('、');
 if(e.spawned?.length)line+=' · 新补给：'+e.spawned.map(z=>labels[z.type]).join('、');
 const eliminated=prev.players.filter(p=>p.alive&&!state.players[p.id].alive).map(p=>p.id);
 if(eliminated.length){line=announceKo(eliminated)+' · '+line;}
 message(line);if(state.winner!==null){
  if(eliminated.length)resultPending=true;else showResult(state);
 }
 else if(state.active!==prev.active||state.turn!==prev.turn){leftMs=15000;kind='pillow';overrideLanding=null;direction=Math.sign((near()?.x??state.players[state.active].x+1)-state.players[state.active].x)||1}
 else if(mode==='human'&&state.active===0){kind='pillow';direction=Math.sign((near()?.x??state.players[0].x+1)-state.players[0].x)||1}
 if(single){single=false;stopped=true}wait=mode==='human'?380:470;landingOpts();updateScore();calc();panel()
}
function startCharge(){if(!canAct()||kind!=='pillow'||charging)return;charging={elapsed:0};playSound('pillow-windup');calc()}
function releaseCharge(){if(!charging)return;const n=Math.max(1,Math.min(100,Math.round(charging.elapsed/12)));charging=null;makeMove({kind:'melee',charge:n,direction});calc()}
function startFlight(){if(!canAct())return;const p=state.players[0];flightKeys.clear();flight={player:0,x:p.x,y:p.y,path:[],pickupPreview:createBalloonPickupPreview(state),liftY:Math.max(RULES.balloonMinY??80,p.y-25),acc:0,heldBy:null};follow();playSound('balloon-inflate');calc();message('按住飞行：WASD / 方向键移动，松开鼠标左键落下。')}
function releaseFlight(){if(!flight)return;let f=flight;flight=null;flightKeys.clear();if(!f.path.length)f.path.push(balloonTick(state,{x:f.x,y:f.y},{x:f.x,y:f.y}));if(!makeMove({kind:'balloon',path:f.path},true)){message('未能完成飞行');calc()}}
function frameFlight(dt){if(!flight)return;flight.acc+=dt;while(flight&&flight.acc>=1000/60){let f=flight;f.acc-=1000/60;const has=(a,b)=>flightKeys.has(a)||flightKeys.has(b),dx=Number(has('d','arrowright'))-Number(has('a','arrowleft')),dy=Number(has('s','arrowdown'))-Number(has('w','arrowup'));let target={x:f.x,y:f.y};if(dx||dy){const d=Math.hypot(dx,dy);target={x:f.x+100*dx/d,y:f.y+100*dy/d};f.liftY=null}else if(f.liftY!=null){target.y=f.liftY;if(Math.abs(f.y-f.liftY)<1)f.liftY=null}const n=balloonTick(state,{x:f.x,y:f.y},target);f.x=n.x;f.y=n.y;f.path.push(n);const prevCount=f.pickupPreview.events.length;f.pickupPreview=advanceBalloonPickup(f.pickupPreview,n);if(f.pickupPreview.events.length>prevCount){const won=f.pickupPreview.events.slice(prevCount);message('获得 '+won.map(z=>labels[z.type]).join('、')+' · 飞行中');}if(f.path.length>=RULES.balloonFrames||leftMs<=0){releaseFlight();break}}}
function cameraUI(){if(flight){const d=Array.from($('mapdots').children).find(x=>x.dataset.player===String(flight.player));if(d){d.style.left=100*flight.x/ARENA.width+'%';d.style.top=100*(flight.y-35)/ARENA.height+'%'}}const r=$('cameraRange');r.style.left=(100*(renderer.cameraX||0)/ARENA.width)+'%';r.style.width=Math.min(100,100*(renderer.viewWidth||1000)/ARENA.width)+'%';r.style.top=(100*Math.max(0,renderer.cameraY||0)/ARENA.height)+'%';r.style.height=Math.min(100,100*(renderer.viewHeight||520)/ARENA.height)+'%'}
function tick(time){
 const dt=fl?Math.min(150,time-fl):0;fl=time;
 if(ready){
  if(koHoldMs>0&&!document.hidden&&!$('modal').open&&(mode==='human'||!stopped||single||resultPending)){koHoldMs=Math.max(0,koHoldMs-dt);if(!koHoldMs){clearKoBanner();if(resultPending){resultPending=false;showResult(state)}calc();panel()}}
  const pause=(mode!=='human'&&stopped&&!single)||$('modal').open||koHoldMs>0,factor=mode==='human'?1:speed,hum=mode==='human'&&state.active===0&&state.winner===null&&!anim&&!koHoldMs;
  if(hum&&!pause&&!document.hidden){leftMs=Math.max(0,leftMs-dt);if(flight)frameFlight(dt);if(charging){charging.elapsed=Math.min(1200,charging.elapsed+dt);calc()}if(leftMs<=0&&!anim&&!flight){if(charging)releaseCharge();else makeMove({kind:'pass'})}}
  updateTurnHud(pause||document.hidden);
  if(anim){if(!pause)anim.t+=dt*factor;let p=Math.min(1,anim.t/anim.len);if(!anim.sounded&&p>=(anim.event.type==='melee'?.38:.68)){anim.sounded=true;impactSound(anim.event)}renderer.draw(state,{event:anim.event,before:anim.before,progress:p,balloonDropOnly:anim.dropOnly,skinNames:skins,showTrails:true,cameraX,cameraY,overview});if(p>=1)arrive()}
  else{renderer.draw(state,{assist:canAct()&&$('assist').checked?tip:[],aimAction:canAct()&&['throw','melee','airstrike'].includes(action?.kind)?{...action,charging:!!charging}:null,skinNames:skins,cameraX,cameraY,overview,freezeCamera:!!drag,balloonFlight:flight});if(!pause&&state.winner===null&&!flight&&(mode!=='human'||state.active!==0)){if(pendingThink){pendingThink.remaining-=dt*factor;if(pendingThink.remaining<=0){const a=pendingThink.action;pendingThink=null;makeMove(a)}}else{wait-=dt*factor;if(wait<=0){const a=mode==='replay'?saved.actions[history.length]:bot();if(a){if(isAttack(a)){const ms=attackDelayMs(state.seed,state.actionIndex,state.active);pendingThink={action:a,remaining:ms};$('comment').dataset.thinkMs=String(ms);message(state.players[state.active].name+' 正在思考攻击…')}else makeMove(a)}}}}}
  cameraUI();
 }requestAnimationFrame(tick)
}
function putDialog(html){if(flight)releaseFlight();$('modalcontent').innerHTML=html;if(!$('modal').open)$('modal').showModal()}
$('close').onclick=()=>$('modal').close();$('modal').onclick=e=>{if(e.target===$('modal'))$('modal').close()};
$('setup').onclick=()=>{let pairs=names.slice();putDialog('<small class="latin">PILLOW PARTY</small><h2>选手、人数与种子</h2><label class="smalllabel" for="size">模式</label><select id="size"><option value="4">四人自由混战</option><option value="8">八人自由混战</option><option value="2">双人练习</option></select><span class="smalllabel">我来打时由你扮演的角色</span><div id="choices0" class="picklist"></div><span id="rightLabel" class="smalllabel">陪练对手</span><div id="choices1" class="picklist"></div><label class="smalllabel" for="setseed">对局种子</label><input type="number" id="setseed" min="1" max="4294967295"><button class="primary" id="confirm">按此设置重新开局</button>');
 $('size').value=String(names.length);$('setseed').value=seed;const draw=()=>{for(let i=0;i<2;i++){$('choices'+i).replaceChildren();for(const n of cs){let b=document.createElement('button'),im=document.createElement('img');im.src='assets/players/'+n+'/idle.webp';im.alt='';b.append(im,document.createTextNode(n));b.setAttribute('aria-pressed',String(pairs[i]===n));b.onclick=()=>{if(pairs[1-i]===n)pairs[1-i]=pairs[i];pairs[i]=n;draw()};$('choices'+i).append(b)}}$('choices1').hidden=$('rightLabel').hidden=$('size').value!=='2'};draw();$('size').onchange=draw;
 $('confirm').onclick=()=>{let n=Number($('setseed').value);if(!Number.isInteger(n)||n<1||n>4294967295){$('setseed').reportValidity();return}seed=n;names=+$('size').value>2?[pairs[0],...cs.filter(n=>n!==pairs[0])].slice(0,+$('size').value):[pairs[0],pairs[1]??cs.find(x=>x!==pairs[0])];$('modal').close();reset(mode==='watch'?'watch':'human')}}
$('help').onclick=()=>{
 const weak=meleeDamage(1),full=meleeDamage(100),w=WEAPONS;
 putDialog('<small class="latin">HOUSE RULES</small><h2>谁能留到最后？</h2><p>仅以最后存活决定胜负；同时淘汰或防挂上限导致无法确定胜负时，未决重赛，不比较余量或输出。每位选手从'+RULES.feathers+' HP 开始。一回合15秒，可飞一次气球、架一次雨伞、攻击一次；架伞不结束回合，攻击或超时结束。</p><ol><li>枕头是近战、无限使用，也是唯一会击退对手的攻击。靠近后按住空格或攻击按钮蓄力，松手挥击。直接伤害 '+weak.target+'–'+full.target+' HP，自身反震 '+weak.self+'–'+full.self+' HP；蓄力越强，击退、反冲与攻击距离越大。打空不扣血。</li><li>按住鼠标左键起飞，WASD 或方向键移动，松开落地。高处坠落额外损失 '+RULES.fallDamage+' 或 '+RULES.highFallDamage+' HP；羽毛补给恢复 '+RULES.healAmount+' HP。</li><li>四种远程道具只伤害，不击退，也不消耗攻击者 HP。水球直击 '+w.token.damage+'、飞溅 '+w.token.splashDamage+'；水枪直线 '+w.sticky.damage+'；纸飞机空袭 '+w.spring.damage+'（头顶家具会拦截）；白米饭每粒 '+w.rice.grainDamage+'、单个对手上限 '+RULES.riceDamageCap+'。</li><li>雨伞有 '+RULES.guardDurability+' 点耐久，持续阻挡对应方向非近战攻击，枕头无视雨伞。每回合最多架一次，不耗本回合攻击机会。</li></ol><p>小地图可在横纵两方向查看远端，点击选手聚焦。近战按住空格蓄力，松手挥击；远程道具调角度、力度或锁定坐标。</p>');
};
$('credits').onclick=()=>putDialog('<small class="latin">CREDITS</small><h2>感谢与来源</h2><p>枕头大战玩法原型：Disney / Sarbakan <i>Mickey and Friends in Pillow Fight</i>。本作规则、场景、代码和素材皆重新制作；未使用原作代码或画面。</p><p>AI 娘形象参考 ZipZipPipe《AI娘化》，DeepSeek 鲸鱼娘原型上善无形（溟月），女仆二设 ZipZipPipe。非官方非商业同人改编 CC BY-NC-SA 4.0；上游版权和商标权仍归各权利人。<a href="ATTRIBUTION.txt" target="_blank" rel="noopener">完整署名</a></p>');
let shortcut=document.createElement('button');shortcut.textContent='快捷飞到落点';shortcut.id='quickfly';shortcut.style.cssText='padding:5px 8px;width:100%;font-size:11px;margin-top:6px';$('fly').append(shortcut);shortcut.onclick=()=>{if(canAct()&&$('landing').value){let [platform,x]=$('landing').value.split(':');makeMove({kind:'balloon',platform,x:+x})}};
for(const b of q('[data-kind]'))b.onclick=()=>{kind=b.dataset.kind;if(kind==='spring')lockX=Math.max(25,Math.min(ARENA.width-25,Math.round(near()?.x??state.players[state.active].x)));calc()};$('angle').oninput=e=>{angle=+e.target.value;calc()};$('power').oninput=e=>{power=+e.target.value;calc()};$('lockX').oninput=e=>{lockX=+e.target.value;calc()};$('dir').onclick=()=>{direction=-direction;calc()};$('landing').onchange=()=>{overrideLanding=$('landing').value;calc()};$('go').onpointerdown=e=>{if(canAct()&&kind==='pillow'){e.preventDefault();$('go').setPointerCapture(e.pointerId);startCharge()}else if(canAct()&&kind==='balloon'&&e.button===0){e.preventDefault();$('go').setPointerCapture(e.pointerId);startFlight();if(flight)flight.heldBy='pointer'}};$('go').onpointerup=e=>{if(charging){e.preventDefault();releaseCharge()}else if(flight?.heldBy==='pointer'){e.preventDefault();releaseFlight()}};$('go').onpointercancel=()=>{if(charging){charging=null;calc()}if(flight?.heldBy==='pointer')releaseFlight()};$('go').onclick=()=>{if(flight)releaseFlight();else if(canAct()){if(kind!=='balloon'&&kind!=='pillow')makeMove(action)}};$('pass').onclick=()=>{if(canAct())makeMove({kind:'pass'})};
$('human').onclick=()=>{if(mode!=='human')reset('human')};$('watch').onclick=()=>{if(mode!=='watch')reset('watch')};$('pause').onclick=()=>{stopped=!stopped;single=false;panel()};$('step').onclick=()=>{stopped=true;single=true;wait=0;panel()};$('speed').onclick=()=>{speed=({1:2,2:4,4:1})[speed];panel()};$('again').onclick=()=>{if(mode==='replay')reset('replay',saved);else{seed=crypto.getRandomValues(new Uint32Array(1))[0]||1;reset()}};$('expand').onclick=()=>document.body.classList.toggle('cinema');
$('follow').onclick=()=>follow();$('overview').onclick=()=>{setOverview(!overview);cameraX=null;cameraY=null;$('overview').setAttribute('aria-pressed',String(overview));$('follow').setAttribute('aria-pressed',String(!overview))};
const panTo=e=>{if(flight)return;let r=$('maptrack').getBoundingClientRect();setOverview(false);cameraX=Math.max(0,Math.min(ARENA.width-1000,(e.clientX-r.left)/r.width*ARENA.width-500));cameraY=Math.max(0,Math.min(ARENA.height-520,(e.clientY-r.top)/r.height*ARENA.height-260));$('overview').setAttribute('aria-pressed','false');$('follow').setAttribute('aria-pressed','false')};
$('maptrack').onpointerdown=e=>{$('maptrack').setPointerCapture(e.pointerId);panTo(e)};$('maptrack').onpointermove=e=>{if(e.buttons)panTo(e)};$('maptrack').onkeydown=e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();setOverview(false);if(e.key==='ArrowUp'||e.key==='ArrowDown')cameraY=Math.max(0,Math.min(ARENA.height-520,(cameraY??renderer.cameraY)+(e.key==='ArrowDown'?80:-80)));else cameraX=e.key==='Home'?0:e.key==='End'?ARENA.width-1000:Math.max(0,Math.min(ARENA.width-1000,(cameraX??renderer.cameraX)+(e.key==='ArrowRight'?100:-100)));$('follow').setAttribute('aria-pressed','false')}};
function aimDrag(e){let pos=renderer.worldPoint(e.clientX,e.clientY),dx=pos.x-drag.x,dy=drag.y-pos.y;if(Math.hypot(dx,dy)<6)return;direction=Math.sign(dx)||direction;angle=Math.max(kind==='sticky'?-75:15,Math.min(kind==='sticky'?75:85,Math.round(Math.atan2(kind==='sticky'?dy:Math.max(0,dy),Math.abs(dx))*180/Math.PI)));power=Math.min(100,Math.max(20,Math.round(Math.hypot(dx,dy)/3.4)));calc()}
$('arena').onpointerdown=e=>{if(flight)return;if(!canAct())return;if(kind==='balloon'&&e.button===0){e.preventDefault();$('arena').setPointerCapture(e.pointerId);startFlight();if(flight)flight.heldBy='pointer';return}if(action.kind==='airstrike'){const p=renderer.worldPoint(e.clientX,e.clientY);lockX=Math.max(25,Math.min(ARENA.width-25,Math.round(p.x)));calc();return}if(action.kind==='melee'){let p=renderer.worldPoint(e.clientX,e.clientY);direction=Math.sign(p.x-state.players[0].x)||direction;$('arena').setPointerCapture(e.pointerId);startCharge();return}if(action.kind!=='throw')return;drag=renderer.worldPoint(e.clientX,e.clientY);$('arena').setPointerCapture(e.pointerId)};
$('arena').onpointermove=e=>{if(flight)return;else if(charging){const p=renderer.worldPoint(e.clientX,e.clientY);direction=Math.sign(p.x-state.players[0].x)||direction;calc()}else if(drag)aimDrag(e)};$('arena').onpointerup=()=>{if(flight?.heldBy==='pointer')releaseFlight();else if(charging)releaseCharge();drag=null};$('arena').onpointercancel=()=>{drag=null;if(flight?.heldBy==='pointer')releaseFlight();if(charging){charging=null;calc()}};
$('shieldDir').onclick=()=>{direction=-direction;calc()};$('meleeTurn').onclick=()=>{direction=-direction;calc()};window.addEventListener('keyup',e=>{let k=e.key.toLowerCase();if(flightKeys.has(k)){e.preventDefault();flightKeys.delete(k)}if(e.code==='Space'&&flight?.heldBy==='keyboard'){e.preventDefault();releaseFlight();return}if(e.code==='Space'&&charging){e.preventDefault();releaseCharge()}});window.addEventListener('blur',()=>{flightKeys.clear();if(flight)releaseFlight();if(charging){charging=null;calc()}});window.addEventListener('keydown',e=>{let k=e.key.toLowerCase();if(flight&&['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'].includes(k)){e.preventDefault();flightKeys.add(k);return}if(e.key==='Escape'){document.body.classList.remove('cinema');return}if($('modal').open||e.ctrlKey||e.metaKey||!ready||e.target.tagName==='TEXTAREA')return;if(e.code==='Space'&&(canAct()||flight)&&(!e.target.matches('button')||e.target.matches('#dir,[data-kind],#go'))){e.preventDefault();if(!e.repeat){if(kind==='pillow'&&!flight)startCharge();else if(kind==='balloon'&&!flight){startFlight();if(flight)flight.heldBy='keyboard'}else if(!flight)$('go').click()}return}if(['INPUT','SELECT','BUTTON'].includes(e.target.tagName))return;if(canAct()){if(e.key==='ArrowUp')angle=Math.min(kind==='sticky'?75:85,angle+1);else if(e.key==='ArrowDown')angle=Math.max(kind==='sticky'?-75:15,angle-1);else if(e.key==='ArrowRight')power=Math.min(100,power+1);else if(e.key==='ArrowLeft')power=Math.max(20,power-1);else if(e.key.toLowerCase()==='f')direction*=-1;else return;e.preventDefault();calc()}});
function resultOf(s,st){return {winner:s.winner,turn:s.turn,players:s.players.map(p=>({...p})),damage:st.damage,winners:s.winners,placements:s.placements,qualifiers:s.qualifiers,tiebreaks:s.tiebreaks,resolved:s.resolved,resultReason:s.resultReason,unresolvedSlots:s.unresolvedSlots,replayCandidates:s.replayCandidates}}
$('save').onclick=async()=>{if(state.winner===null)return;const s=state,st=structuredClone(stats),o=init;const replay={version:1,rulesVersion:RULES.version,seed:s.seed,options:o,actions:history.slice(),stateHashes:await Promise.all(snapshots.slice().map(digest)),result:resultOf(s,st),stats:st};const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(replay,null,2)],{type:'application/json'}));a.href=u;a.download='PillowParty-'+s.seed+'-'+s.turn+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
$('open').onclick=()=>$('infile').click();$('infile').onchange=async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>12000000)throw Error('文件过大');const r=JSON.parse(await f.text());if(r.version!==1||r.rulesVersion!==RULES.version||!Number.isInteger(r.seed)||r.seed<1||r.seed>4294967295||!Array.isArray(r.actions)||!r.actions.length||r.actions.length>400||r.stateHashes?.length!==r.actions.length+1||!Array.isArray(r.options?.names)||r.options.names.length<2||r.options.names.length>8||r.options.names.some(n=>typeof n!=='string'||n.length>24)||!Number.isInteger(r.options.first)||r.options.first<0||r.options.first>=r.options.names.length||typeof r.options.seatSwap!=='boolean')throw Error('不是此版本的完整回放');let s=create(r.seed,r.options),arr=[s],ts=statsFor(s.players.length);for(const a of r.actions){let z=step(s,a);s=z.state;tally(ts,z.event);arr.push(s)}const hs=await Promise.all(arr.map(digest));const res=resultOf(s,ts);if(hs.some((x,i)=>x!==r.stateHashes[i])||s.winner===null||Object.keys(res).some(k=>JSON.stringify(res[k])!==JSON.stringify(r.result[k]))||JSON.stringify(ts)!==JSON.stringify(r.stats))throw Error('回放校验不符');reset('replay',r)}catch(err){message('不能播放：'+err.message)}};
$('vol').value=Math.round(getVolume()*100);$('vol').disabled=!soundReady();$('volstate').textContent=soundReady()?'音效音量':'音效资源待接入';$('vol').oninput=e=>setVolume(+e.target.value/100);reset('human');renderer.load().then(()=>{ready=true;leftMs=15000;calc();requestAnimationFrame(tick)}).catch(err=>{message('画面未能加载：'+err.message);console.error(err)});
