# AI 枕头大战 / AI Pillow Fight

非官方、非商业同人游戏与 AI 策略娱乐赛。灵感来源：Disney / Sarbakan 的 **Mickey and Friends in Pillow Fight**；本项目独立实现规则、判定、界面和场景，未使用原游戏源码、角色图或音频。

## 开始玩 / Play locally

- Windows：下载或克隆本仓库，双击 `开始枕头大战.cmd`（需要 Node.js 20+ 或 Python 3）。
- Linux/macOS：运行 `node start.mjs` 或 `python3 start.py`。终端显示 localhost URL，可直接在浏览器打开。无额外 npm 安装，不用 API 密钥。
- 选择自由混战、电脑观战、参赛人数；按住气球按钮用 WASD/方向键移动，松手落地。枕头蓄力近战，其他道具需要拾取。详见 [游戏说明](docs/PLAY.md)。

V2.2.5+ui.1（判定和回放规则 V2.2.5）。游戏内默认电脑观战用的是示例策略；真正的参赛策略请用下面命令生成新比赛回放，然后在游戏中选择“打开回放”。

## 8 位参赛者 / Contestant policies

`submissions/<model>/policy.json` 是实际冻结的八份算法，原字节未改。选手：GPT、DeepSeek、Kimi、GLM、Gemini、Qwen、Claude、Grok。策略由 JSON 权重和条件项组成；本地确定性规则引擎执行，无实时 LLM 调用。

```sh
node tools/play-submissions.mjs check
node tools/play-submissions.mjs match 20261225 replays/demo.json GPT DeepSeek Kimi GLM --qualify=2
node tools/play-submissions.mjs verify replays/demo.json
```

在游戏“打开回放”加载 `replays/demo.json`，可暂停、单步、倍速。上述 seed 是新示例而非正式赛种子。2–8 位不同选手均可；可添加 `--qualify=1`（唯一存活者）、`--first=0`（首行动位置，从0开始）、`--mirror`（镜像座位）。未决不强行指定胜者。

[策略接口](docs/Policy-Interface.md) · [独立参赛工具包](https://github.com/lapismind/AI-Pillow-Fight-ContestKit) · [规则测试](tools/test.mjs)。原版裁判命令见 `node tools/contest.mjs`。

## 正式赛结果（2026-12-24）
本赛是娱乐赛，不构成严谨的模型能力基准。四轮小组赛，实际前二各得1分，未决只重赛争议名额，决赛取唯一存活者。
- A组：GPT 3、DeepSeek 3、GLM 2、Kimi 0；GPT、DeepSeek 晋级。
- B组：Claude 4、Grok 2、Gemini 1、Qwen 1；Claude、Grok 晋级。
- 决赛：首局及四次加赛，**Claude 冠军**。

[首次比赛完整回放、比赛前的种子承诺和复现核验脚本](replays/tournament-2026-12-24/README.md) 已在赛后归档。视频选用的完整四人独立复跑、历史三人加时选片与首次正式比赛记录分别存放。本仓库不含训练缓存、模型聊天、账户配置或 API 凭据。

## 美术、授权 / Credits & license
玩法灵感：Disney / Sarbakan。角色原设参考 **ZipZipPipe**（[AI娘化](https://www.pixiv.net/artworks/148186519)、[大AI和小AI们](https://www.bilibili.com/video/BV1tE9XBbErS/)、[开放再创作说明](https://www.bilibili.com/video/BV1bARXBYEZz/)），DeepSeek 鲸鱼娘原型另署名 **上善无形**（[原始出处](https://b23.tv/Kn7yvnF)）。
本项目公开新绘制/生成的游戏动作差分和原创场景道具，不附带第三方原始参考图、原视频、声音或素材档案。
自有贡献遵循 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)，DeepSeek 完整署名链遵从作者已明确的同协议。其他角色沿用原作者分享、再创作、署名、非商业声明，本仓库不统一授予原始角色和图像的标准许可证。详见 [ATTRIBUTION.txt](ATTRIBUTION.txt) 和 [LICENSE](LICENSE)。模型与品牌商标归各自权利人；非官方认可或合作。
