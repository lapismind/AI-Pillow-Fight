# 2026-12-24 首次比赛记录 / Original tournament

- `first-run/replays/`：原始首次比赛完整 16 局（A 组 4 局、B 组 7 局、决赛 5 局）。逐字节保留，包括未决的加时。
- `first-run/seed-plan.json` 与 `seed-plan.sha256`：赛事开始前生成的随机种子计划、原始 SHA-256 承诺，赛事已结束后公开。
- `first-run/Replay-SHA256SUMS.txt`：16 份原始回放文件各自的 SHA-256。
- `first-run/verify-original.mjs`：从原赛事主持脚本移植的只读核验版本，采用仓库内冻结规则与选手策略，核验种子计划、座次、首发、每个行动及最终状态，再重算积分与晋级。
- `selected-for-video/`：此前独立、事后筛选的三人决赛加时选片（历史版本，视频最终未采用）。沿用首局淘汰 GPT 后原规则的加时方式、原选手策略和裁判；不是首次正式比赛的第 2–5 场，不替代其原始档案，也不用于重新计算比赛结果。

- `selected-four-player-video/`：最终视频选用的完整四人决赛复跑，一场决出唯一幸存者，不进入加时；与首次正式比赛和历史三人选片均独立。

## 原始结果

A 组：GPT 3 | DeepSeek 3 | GLM 2 | Kimi 0。
B 组：Claude 4 | Grok 2 | Gemini 1 | Qwen 1。
决赛：Claude 冠军（第 5 场决出唯一幸存者）。

## 验证 / Verify

从本仓库根目录执行：

```sh
node replays/tournament-2026-12-24/first-run/verify-original.mjs
node tools/play-submissions.mjs verify replays/tournament-2026-12-24/selected-for-video/Final-Selected-Overtime.json
node tools/play-submissions.mjs verify replays/tournament-2026-12-24/selected-four-player-video/Final-Selected-FourPlayers.json
```

回放可从游戏中的“打开回放”直接载入。浏览首场：`first-run/replays/Final-01.json`。本次为娱乐向比赛，不是严谨的模型能力测评或统计基准。
