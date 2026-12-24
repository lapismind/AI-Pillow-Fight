# AI 枕头大战 · 游戏规则与算法接口 v2.2.5

规则 2.2.5，原创实现，玩法灵感来自早期网页游戏 Mickey and Friends in Pillow Fight；无原版代码或素材。当前支持 2–8 人自由混战，默认 4 人正式对局、2 人练习。淘汰赛两组各 4 人，前两位晋级后进行 4 人决赛。默认算法与样例均是演示，未调用也不代表实际 AI 模型；参赛包等完整游戏试玩确认后再定。

## 游戏规则
- 大厅宽 1800、高 900，地面 y830，左右高书柜、双层壁柜/沙发、中央桌与高处夹层形成多层立体活动区。实体家具能挡住投掷与人物移动。2 人练习从场地左右两端开始，8 人自由混战在不同位置开局。
- 每人 100 点羽毛值。所有选手开局在 y830 的底层地面，按 seed 分配对称分位、随机座位身份；2/4人模式初始互相分散，距离超过最大近战范围。可选的8人乱斗因为现有家具只有6个安全底层间隙，中央两处各安排两名选手（中心间距58px，身体直径42px），不会穿模但较拥挤，可能立即近战；不额外加入初始免疫。普通枕头为无限近战挥击，不可远程投掷；所有其他道具开局为零，实际从地图拾取。
- 每回合可选择一次气球移动（不消耗化库存、每个人的下一回合再次可用），然后挥击或使用已捡得的远程道具。也可以不移动直接攻击。攻击或主动结束才结束回合；雨伞不结束回合；下一个仍活着的玩家接续。人类回合有 15 秒预算，UI 负责计时，不使用计时器改变物理引擎的确定性。
- 持气球时用鼠标控制浮动，点击释放；沿途可以碰到并收集补给。最多 540 个仿真 tick（约9秒），每 tick 最多 4 像素（60Hz约240世界像素/秒），脚底飞行高度最小 y195（为头顶气球及绳索保留空间），松开后实际自由落地；落差超过145像素损12点羽毛，超过360像素损25点羽毛。可用气球追逐补给和调整站位。
- 枕头蓄力1–100；实际命中才消耗己方羽毛并反向击退。命中敌伤害随蓄力从8线性增长至18，己方自损从3至8，击退/反冲随蓄力变强；受击者原力不变，攻击者横向反冲力22–69（受击者54–166），初始向上速度3.2（受击者6.2），空旷同层实测反冲距离约为受击者1/3、跳高约29%。高台边缘满蓄仍可能反冲坠落。攻击方向水平距离48–106、脚底高度差不超过40、家具遮挡则无法命中。击飞后按落差额外损12/25羽毛。水球直击24、爆点66px内12；纸飞机锁定横坐标后从场景上方垂直俯冲，命中20，可被上方家具截住，不受风影响。水枪直线射出，角度−75°..75°（0水平、负值向下），力量决定100–290px射程，伤害14，不影响气球。米粒炸弹在空中或碰撞早于爆开时散射9粒，每粒8、每个受害者每发最多22点粒伤（额外摔落伤害独立）。所有非枕头攻击只扣羽毛值、不会消耗攻击者自己的羽毛，也完全不会改变命中目标的速度或落点。只有枕头挥击有击退和反冲，因位置变化而出现的12/25坠落伤害保留。
- 雨伞为持久方向防御，选左/右，消耗一把即获得30耐久；来自面向一侧的远程或从上方陡降命中的伤害，按数值扣耐久，超出部分仍伤角色，背面攻击绕过。枕头近战不被雨伞拦截。每回合可展开/替换一次雨伞，不花费回合、不妨碍气球，仍可挥击或投掷。
- 各有限道具库存上限2，拾取羽毛恢复18、上限100。初始地图零补给，所有人仅枕头和气球。首整轮所有初始参与者都结束一次回合或已被淘汰后，下一整轮才开始补给。每个后续整轮以轮首存活人数为基准，种子从不同回合结束边界中随机抽取 ceil(人数/2) 个各刷新一件（若本轮淘汰导致结束提前，最后补齐未执行的名额；地图达11份上限或无合法空位时跳过，不移除旧拾取物）。种类与平台合法位置随机，不直接落在任何存活玩家脚下，独立私有 RNG 和计划不对算法观察/估计公开。
- 实际飞行/下落/近战击退路径首次进入38像素接触范围，若对应库存未满即拾取，立即更新该路径临时库存并移除该拾取物；满库存不消失、再次经过不重复获得。收集途中羽毛先按接触时恢复，落地坠伤按实际落差结算后可拾取落点羽毛；死亡角色不再收集。原地受到远程攻击、原地用伞或主动pass不会捡补给。投掷撞家具或越界中止，风值公开，释放后小阵风扰动≤0.035；轨迹只估计。
- 淘汰后跳过行动；唯一胜负依据是存活。恰好1位存活则冠军，资格赛恰好余2人则两人晋级。若同次淘汰跨晋级名额边界、全员同归于尽，规则只确认已存活晋级名额，其他资格未决、相关选手同规则重赛；不以血量、总伤害、击杀数、选手 id 裁决。双人50完整回合、多人16×人数防挂机上限仅停止模拟并标未决，不给存活者按HP排行。淘汰名次逆序按同次淘汰组并列，仍存活者是同一组。无任何真实API调用。

## 本地试玩对局与可验证回放

Node.js 18+，无需 npm 安装或联网：
```text
node tools/contest.mjs match 112 baseline policies/example-aggressive.json qa/demo-replay.json
node tools/contest.mjs ffa 12345 qa/demo-ffa-replay.json --qualify=2
node tools/contest.mjs verify qa/demo-ffa-replay.json
node tools/test.mjs
```
FFA 命令默认四人演示算法，亦可在输出路径后依次提供 2–8 个策略 JSON 或 baseline。名字作为显示标签不能证明算法来源。回放记录 seed、初始选项、每个有效行动与 SHA-256 状态摘要。旧 v1/v2.0/v2.1/v2.2.0–2.2.4 系列与 v2.2.5 回放故意不兼容：旧 qa/demo-replay-v1.json 保留历史资料，不可在本版规则下验证。

## 引擎与动作
游戏界面和 CLI 共用 src/engine.mjs。
- create(seed,{names,first=0,seatSwap=false,qualify=1}) 支持 2–8 名角色，默认2名。状态玩家 id 连续0..N-1，active 为当前行动者。state.turn 统计完成回合；state.actionIndex 统计动作次数。state.movedThisTurn 为气球使用标志。players[].balloons 仅兼容显示0/1本回合气球可用性，players[].hp/maxHp 为实际100点制，guard 为耐久、guardDirection 为方向，rice 为米粒炸弹库存；state.shieldUsedThisTurn 表示本回合是否已经展开雨伞，不是资源库存。state.winner 为 null/玩家id/'draw'（draw 是非单冠军结束哨兵）。state.resolved 表示结果完整确定，resultReason=survivor/qualified/qualification-tie/double-ko/turn-limit，winners/qualifiers 只记录实际确认的存活晋级者，unresolvedSlots 是尚待重赛的名额数，replayCandidates 为相关未决选手。state.eliminated 按实际淘汰先后记录组，placements 为逆向淘汰顺序（同次淘汰并列、存活组并列）；tiebreaks 保留为空兼容字段。roundIndex=0代表首轮；roundPending记录本整轮等待行动的存活者，roundCompleted记录已结束边界数量。
- availableActions(state) 枚举候选：近战枕头的正反方向与15/45/75/100蓄力；库存水球/米粒炸弹正反方向、角度15..85每10度、力量20..100每5；水枪角度−60..75每15度；纸飞机则枚举各活着对手 x±24/12/0 的锁定列。shield 动作、合法气球安全落点以及 pass。validateAction 允许人类以整数角度和力量细调。
- 枕头挥击：{"kind":"melee","direction":1,"charge":75}。MELEE / meleeReach(charge) / meleeDamage(charge) / meleeTarget(state,direction,charge) 给出范围、伤害档位和攻击目标。投掷举例：{"kind":"throw","weapon":"token","direction":1,"angle":45,"power":75}，可选 token(水球)/sticky(水枪)/rice(米粒炸弹)。纸飞机为独立动作 {"kind":"airstrike","weapon":"spring","x":900}，锁定横坐标，无角度力度。
- 雨伞：{"kind":"shield","direction":-1}（左；1为右）；结束回合：{"kind":"pass"}。
- AI 气球：{"kind":"balloon","platform":"center","x":900}，安全落点取 moveTargets(state)，含 LANDINGS 和当前对手身边的动态落点。
- 人类气球：balloonTick(state,currentPoint,mouseWorldPoint) 返回限速、扫掠碰撞后的真实下一坐标 {x,y}；UI 记录该坐标序列（最多 RULES.balloonFrames=540，不含起点）。点击释放调用 step(state,{"kind":"balloon","path":[...samples]})；空数组合法，表示立即原地释放。引擎复核每个 tick 行程，按序拾取、执行重力落地及摔落伤害。event.moves[0].path 包括浮动及坠落，releaseIndex 指释放点，fallHeight/fallDamage 给出落差与伤害。
- step(state,action) 返回 {state,event}，原状态不变；event.type 为 melee/throw/balloon/shield/pass；远程事件 moves 始终为空，不修改任何角色位置，纸飞机同样发出 throw 事件，event.action.kind=airstrike，event.damage 为长度N的数组，trajectory、impact、moves、pickups、status（contact/shield/shield-block，后者含 x/y、absorbed、remaining、incomingX/Y）；米粒炸弹的 burstIndex 是主投掷路径爆点索引，fragments 分别包含各粒 path/impact/damage和 eliminated 记录效果。
- preview(state,action) 仅基于公开名义风估计，不预测下一风/补给；observe(state) 删除 PRNG、seed、私有补给 RNG 与刷新计划。preview/evaluate 可接受完整或公开状态，step 只接受裁判完整状态。createBalloonPickupPreview(state) 返回独立 {player,pickups,events,pathIndex} 临时快照；advanceBalloonPickup(preview,position) 返回下一合法物理采样对应的新快照；previewBalloonPickup(state,path) 可纯函数重放路径前缀。正式事件与每个 movement.pickups 中的 {player,id,type,x,y,at:{x,y},phase,pathIndex,stock,before,after} 记录首个有效接触、路径帧、之前之后库存。飞行路径起点index0，实际首tick index1。
- evaluate(state,action) 产生特征：对于投掷，各候选等预算地计算名义与正负阵风三种模拟，不读取下一回合隐藏风或生成补给。敌方伤害为对所有其它玩家的合计，候选伤害及恢复评分特征用20HP为1单位（实际状态仍为100点制）；雨伞增减以30耐久为1单位。
- compilePolicy(JSON), choosePolicy(state,JSON), chooseBaseline(state) 使用同一候选及固定解释器。

## 策略 JSON（预备）

单一 UTF-8 JSON 文件、32KiB 上限、固定表达式 96 节点/10 层深，不执行任意宿主代码、网络或第三方库。当前采用等候选评分程序，非开放式任意代码比赛。策略需独立开发、不得互看对手策略，后续正式比赛可能调整接口。参赛开发时间统一为20分钟，从实际开始阅读题包或开始开发（先发生者）计时；可自行本地模拟、迭代，时间到提交并冻结最终策略，开赛不再修改。以趣味为主，不强制统一硬件或额外 token 限额，参赛包尚未发布。

```json
{"version":1,"name":"示例","weights":{"expectedDamage":60,"expectedOwnDamage":-80,"healthGain":30,"tokenCost":-15},"expression":["if",[">","enemyHp",0.4],["*","tokenGain",14],0]}
```
权重乘特征后相加，再加 expression；高分动作优先，平分使用固定顺序。表达式支持 + - * / min max abs neg > < >= <= eq and or not if clamp，除近零返回0，分数有限并截断。FEATURE_NAMES 为完整特征列表。
常用特征 enemyDamage/ownDamage/expectedDamage/expectedOwnDamage/hitRobustness；win/loss/draw/eliminations；healthGain/enemyHeal；tokenCost/springCost/stickyCost/shieldCost/riceCost/balloonCost；tokenGain/springGain/stickyGain/shieldGain/riceGain；guards/enemyGuardUsed（enemyStuck保留为兼容0）；knockback/enemyHeightLoss/highGround/spread/nearPickup/centre/closest；moveAdvantage/moved/passed/meleeAction/meleeAvailable/charge/hasRanged/supplyNear；归一化坐标、角度力量、回合及血量、库存与风。敌方位置与生命特征取名义击中的玩家，否则优先最近活着的对手。
样例见 policies。原有 1v1 train/freeze/finals CLI 保留为技术测试，仅真实单存活胜利计1分，未决无胜分；同胜数并列，不按HP/伤害差破平：独立公开训练 seed、冻结引擎和策略 SHA-256 后外部给出非公开 seed，禁止重叠，四场先手座位轮换。现阶段四人资格赛/决赛赛制尚待美术和玩法评审，不把演示结果误当真实模型排名。无参赛包发布。


## V2.2.3 数值验证（演示算法，并非真实 AI 比赛）
枕头无限且主要靠高台击退：轻蓄直伤8、自损3，满蓄直伤18、自损8，原物理击退与反冲不变；实际高处跌落额外12/25点。水球24直击/12溅射(66px)，水枪14直击且100–290px射程，纸飞机20但被上方家具挡住，白米饭每粒8、单人每发实际粒伤最多22，均需拾取、库存各最多2，并且 **完全没有位移/击退/额外坠落伤害**。只有枕头击飞和气球主动飞行/坠落改变落点。雨伞30耐久、羽毛补给18；均保持原规则。

`node tools/balance-test.mjs qa/balance-v2.2.3.json` 以4个固定公开 seed、每 seed 4个座位/先手轮转，共16场四人局，比较4种规则相同的演示评分策略。自然结束17–29回合。近战击落/远程精准/补给防守胜场份额分别4.5/5/6.5，平均名次2.16/2.19/2.09；公开基线份额0、平均3.56，仅作为陪练与对照。近战策略平均对敌输出116.88最高，远程71.50、补给68.50；说明近战击落具备高输出，远程低风险与补给存活也有实际价值。全体207次近战挥击中，敌方直伤2043、坠伤1156，自身直接反伤935、反冲坠伤529。四种远程道具未造成任何击退坠伤或自伤。结果依赖示范策略和有限 seed，不能保证未来真实策略完全均衡，不据此宣称任何模型胜负。详细数据见 qa/balance-v2.2.3.json。


## V2.2.4 反作用力实测
空旷同层（中央宽连廊，不擦碰家具）轻/中/满蓄时，受击者位移41.031/83.108/126.085px，攻击者反冲13.669/28.134/42.879px，相对33.31%/33.85%/34.01%。受击者纵向最高跳起36.3px，攻击者10.5px（28.93%）。高书柜边缘 x120 对 x200 的满蓄命中，攻击者仍可反冲至地面，580px落差额外损25；被击者同样按原有跌落规则。上述数据来自真实 step() 轨迹，不调整动画或改动直接伤害、受击方物理和其他道具。历史 V2.2.3 平衡样本保留，但其反冲风险比当前版更高。

以相同4个公开 seed ×4个分位轮换复测 V2.2.4，16场四人演示局自然结束于12–24回合。近战击落/远程精准/补给防守胜场份额3/6/7，平均名次2.56/1.88/2.06，平均对敌伤害108.31/78.88/75.19；公开基线0胜、平均名次3.5，仍只作为公开陪练。190次近战敌直伤2074、坠伤1500，攻击者直接反伤939、反冲坠伤125（历史 V2.2.3 演示样本529）。所有远程位移/坠伤/自伤仍为0。参见 qa/balance-v2.2.4.json；样本只用于内部验证，不代表真实模型竞技，也不宣称穷举平衡。
