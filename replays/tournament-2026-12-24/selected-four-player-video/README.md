# 四人完整决赛选片 / Selected four-player complete final

此份为视频所用的独立四人决赛复跑，事后筛选出一局打到唯一幸存者的完整对战，不进入加时。与原始正式比赛记录、此前独立三人加时选片分别保存；原始记录和冠军结果未被更改。

保持首次决赛的原始阵容和开局选项：GPT、DeepSeek、Claude、Grok，Claude 首发，非镜像座位布局，唯一幸存者胜；裁判、四份冻结算法、规则 2.2.5 均不变，只换新种子。

- 180 次新种子尝试，15 局 Claude 独存；其中 13 局在 64 回合上限前结束。
- 最终选中第 126 次，种子 1328937491，61 回合、104 个完整行动，Claude 以 43 HP 唯一存活。
- Grok 先被 GPT 淘汰；Claude 击败 GPT，最后 DeepSeek（74 HP）与 Claude（45 HP）单挑，经过真实 15 个行动双方均有攻击和有效伤害，Claude 获胜。
- `Final-Selected-FourPlayers.json`：完整回放。
- `selection-results.json`：全部 180 个新种子的结果及选择指标；非模型能力评测。
- `selection.mjs`：离线筛选程序。

从仓库根目录执行以下命令可重新验证，并用冻结策略重新生成完全相同的行动：

```sh
node tools/play-submissions.mjs verify replays/tournament-2026-12-24/selected-four-player-video/Final-Selected-FourPlayers.json
node tools/play-submissions.mjs match 1328937491 replays/reproduced-four-player.json GPT DeepSeek Claude Grok --qualify=1 --first=2
```

选种筛选的原两批范围分别为 1–100、101–180。程序默认运行首批并输出到新目录。可使用空字符串代表内置仓库路径（从项目根目录运行）：

```sh
node replays/tournament-2026-12-24/selected-four-player-video/selection.mjs "" "" "" 100 selection-reproduction-four-1 0
node replays/tournament-2026-12-24/selected-four-player-video/selection.mjs "" "" "" 80 selection-reproduction-four-2 100
```

无 LLM API 调用。所选回放经原裁判鉴别为唯一幸存者胜，且实际在回合上限前结束。
