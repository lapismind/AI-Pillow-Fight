# 历史三人加时选片 / Earlier selected overtime

首次正式决赛的四人首局保留：GPT 在该局被淘汰，剩余 DeepSeek、Claude、Grok。曾另行选用本目录中这场三人加时作为视频备选内容，以同一冻结裁判和同一组冻结策略重新抽取新种子，独立于 2026-12-24 原始正式比赛。正式比赛 5 局及冠军结果完整保存在相邻的 `first-run`。

这不是模型能力评估。对局筛选条件包括 Claude 唯一幸存、真实双向伤害、攻防往返、击飞、道具多样性、低空转。

最终的视频选片改为相邻的 `selected-four-player-video` 完整四人决赛，本目录仅保留历史方案。

## 选中对局

- 种子：3471989786；首发为 DeepSeek（索引 0），镜像座位；唯一幸存者，不计伤害榜。
- 80 局事后新种子中选中第 10 局。75 局时限未决、3 局 Grok 独存、2 局 Claude 独存；两局 Claude 唯一幸存候选中，本局有更长的有效交锋；另一局分数较低。
- 36 回合、66 个行动；先淘汰 DeepSeek，留下 Claude vs Grok，最后 17 个行动双方发生 5 次有效命中、4 次枕头击退、0 次主动跳过。Claude 最终剩余 50 HP。
- `Final-Selected-Overtime.json`：完整回放。
- `selection-results.json`：80 次新尝试的种子、首发、结果和筛选指标。分数仅为观赏性编辑指标。
- `selection.mjs`：确定性的候选生成和排序规则，不更改裁判。

在仓库根目录执行：

```sh
node tools/play-submissions.mjs verify replays/tournament-2026-12-24/selected-for-video/Final-Selected-Overtime.json
node tools/play-submissions.mjs match 3471989786 replays/reproduced-overtime.json DeepSeek Claude Grok --qualify=1 --first=0 --mirror
```

全量 80 次选择过程可选复现（CPU 运行约数分钟，不调用任何 LLM API），输出至新目录：

```sh
node replays/tournament-2026-12-24/selected-for-video/selection.mjs
```
