# SH-15 实现与验收说明（每关玩法不同 · 怪兽 · 天降陷阱 · 动漫赛璐璐 3D）

## 1. 用户口径（覆盖 D-09 / SH-13「玩法统一」）

用户在 2026-12-19 追加要求：

1. 「每一关的玩法都要不一样的，不要光有地刺，来点怪兽或者是那种从天上掉下来的那种陷阱，难一点关卡」；
2. 「建模还是不够细节，人物太假了，我要那种偏真实点的动漫风格的人物和背景天气」。

美术路线经用户确认：AI 图像生成因权限拒绝，改走**精细 3D + 赛璐璐描边**（零积分、单文件、保留 3D 视差与二段跳）。据此覆盖 D-09 的「46 关玩法统一、hint 全关一致、无新机制」：

- 玩法差异化：46 关按 12 种机制递进组合，前 7 关逐一引入新机制，之后 2~4 种组合，45 种玩法配方、45 种差异化 hint；
- 新增危险物：地面巡逻怪 walker、空中飞行怪 flyer、天降陷阱 falling（落石 rock / 落刺 spike，带地面脉动预警红圈）；
- 难度提升：平台略窄、间隙略放大、尖刺与危险物密度随关号递增、时间目标收紧约 12%；
- 动漫化：赛璐璐 3 阶柔阶光照 + 清晰边缘描边，精细动漫人物（分层发片、大眼虹膜高光、腮红、围巾飘带、分段四肢、腰带金属扣），三套程序化天气主题（黄昏晴空云海 / 薄雾晨光 / 暮色星雨）。

物理基础终值（SH-02 §2.1 + SH-14 二段跳）、星星扫掠拾取、尖刺命中盒、终点触发盒、46 关横向长赛道与卷轴相机均不变。

## 2. 交付物与文件变更

| 文件 | 变更 |
|---|---|
| `index.html` | 单文件原生 WebGL1 3D 游戏本体；新增怪兽/天降陷阱物理判定、赛璐璐着色、动漫人物细化、三套天气主题、UI 文案与失败标题；改前备份 `index.html.beforeSH15.bak` |
| `docs/01-levels-46-v2.json` | SH-15 46 关数据：1585 星 / 213 刺 / 54 巡逻怪 / 45 飞行怪 / 62 天降陷阱 / 宽 2141~5304 / 46 项 `parSeconds` / 45 种 hint；旧版 `01-levels-46.json` 保留 |
| `tests/gen_levels_v2.py` | 新生成器，固定种子 20261220，可复现；内嵌 46 关硬约束断言 |
| `tests/integrate_sh15_core.py` / `_render.py` / `_actors.py` | 核心层 / 渲染基础 / 角色怪兽绘制三段集成脚本 |
| `tests/sh15_acceptance.mjs` | 新增：Edge headless + CDP 10 项实机验收与 6 张截图 |
| `tests/selfcheck.mjs` | 同步 SH-15 口径：v2 数据、hazards 契约、怪兽/天降阶段与命中盒自检 |

最终 `index.html`：`sha256 8a8807747331b0f722b829b6cc64722bd6d6460857dfc679c969ab99f4910dbe`，188587 bytes，mtime 2026-12-19 16:07:36 +0800。

## 3. 关键实现

### 3.1 玩法机制与危险物（CORE 纯函数，判定与渲染共用）
- `CONFIG.hazards`：walker `34×30 / speed 50~110 px/s / hitbox [4,4,4,2] / 踩头弹起 -440 / +150 分`；flyer `36×28 / amp 18~40 / freq 0.45~0.90Hz / hitbox [4,4,4,4]`；falling `32×32 / period 2.4~3.6s / warn 0.65~0.90s / dropSpeed 520~720 / rest 0.45s / startOffsetY -260 / hitbox [4,4,4,3]`。
- `computeMonsterRect(m,t)`：walker 在 `[minX,maxX]` 三角波往返；flyer 按 `baseY + amp*sin(2π*speed*t+phase)` 巡游并小幅横摆。
- `computeFallingRect(f,t)`：周期内 `warn→drop→rest→idle` 四阶段；仅 `drop/rest` 有碰撞体，`warn` 阶段地面脉动红圈预警、安全无碰撞。
- `stepPhysics`：新增踩头判定（`pl.vy>0 && prevBottom<=r.y+16` → 消灭 walker、`vy=-440`、`ev.stomped`、+150 分），其余怪兽/天降碰撞即死；`ev.diedBy` 区分 spike/monster/flyer/falling_rock/falling_spike/fall，失败标题按死因显示。踩头粒子/音效已移出 CORE 至 `handleEvents`，保持 CORE 纯函数可被逻辑自检与自动试玩复用。

### 3.2 赛璐璐描边与精细动漫人物
- `FS_MESH` 增加 `uToon`：半兰伯特基础叠加 3 阶柔阶调（`smoothstep` 过渡保留圆润体积）、更集中的动漫高光、随 `uToon` 增强的边缘收暗描边；环境 `uToon=0`，角色/怪兽/陷阱 `uToon=1`。
- `drawPlayer`：视觉放大 `VS=1.38`（脚底对齐、物理仍 28×34），新增分层发片刘海与鬓发（`meshLathe` 发片）、大眼（眼白/虹膜/瞳孔/高光/眉）、腮红与嘴、双层围巾与分节飘带、腰带金属扣、分段双臂与双腿、跑步摆臂摆腿、跳跃收腿、二段跳张臂。
- 新增网格 `hairStrand`（144 顶点）、`wing`（144 顶点）。

### 3.3 怪兽 / 天降陷阱 / 三套天气
- `drawMonsters`：walker 圆润毛绒身体 + 浅色肚皮 + 双角 + 发光琥珀眼 + 小爪 + 投影；flyer 蝙蝠翅膜扇动 + 发光红眼 + 尖耳，均走 `toon=1`。
- `drawFalling`：地面脉动预警红圈 + 落石（平滑球 + 暖光核）/落刺（圆锥 + 刃高光）。
- 三套天气主题（`WEATHER`/`WC`/`applyWeather`，按关号分段：1-16 黄昏晴空、17-32 薄雾晨光、33-46 暮色星雨）：天空色板、太阳柔光、雾色、光照色温随主题切换；`FS_SKY` 增 `uWeather` 控制星点密度与斜落雨丝，星点改为径向柔光圆点；`drawWeatherFX` 叠加光尘/花瓣/雨丝粒子层。

## 4. 验收命令与结果（全部退出码 0 / 0 失败项）

| 命令 | 结论 |
|---|---|
| `node --check tests/_fullscript_check.js` | SYNTAX_OK |
| `node tests/selfcheck.mjs` | 0 失败；46 关 / 1585 星 / 54 巡逻怪 / 45 飞行怪 / 62 天降 / 宽度 2141~5304 |
| `node tests/render_smoke.mjs` | 0 失败；开始/游玩/4 类覆盖界面渲染无异常 |
| `node tests/playthrough46.mjs` | 46/46 可通关（含怪兽/天降陷阱判定）；800 跳；模拟总耗时 662.6s |
| `node tests/_webgl_probe.mjs --disable-gpu` | WebGL 1.0 可用；EXCEPTIONS [] |
| `node tests/sh15_acceptance.mjs --disable-gpu` | 10/10；含真实键盘起跳、二段跳物理、踩头弹起+150、三套天气、46 关 glError=0 |
| `node tests/mobile_acceptance.mjs --disable-gpu` | 19/19（含 A13 触屏连点二段跳）；异常 0 |
| `node tests/levels46_acceptance.mjs --disable-gpu` | 逐关渲染/卷轴相机/视锥剔除/进度条/通关链路全 true；异常 0 |
| `node tests/double_jump.mjs` | 0 失败；单跳 120 / 长按+二段 247.9 / 轻点+二段 164.0px |
| `python -X utf8 tests/gen_levels_v2.py` | 46/46 玩法+布局签名唯一，45 种玩法配方，硬约束断言全通过 |

截图：`tests/evidence/SH15_00_start.png`、`SH15_01_dusk_playing.png`、`SH15_02_mist_L23.png`、`SH15_03_starrain_L46.png`、`SH15_04_doublejump.png`、`SH15_05_hazards_closeup.png`。结果：`SH15_acceptance_results.json`。

## 5. 已知取舍与待测
- 关卡按单跳包络设计，46 关单跳即可通关；二段跳与踩头用于容错、抄近路与主动打怪，不破坏可达性。
- 怪兽与天降陷阱的判定与渲染共用 `computeMonsterRect`/`computeFallingRect`，保证所见即所判；预警阶段无碰撞，留有 ≥0.65s 反应时间。
- AI 立绘因权限拒绝未采用，人物为程序化精细 3D + 赛璐璐风格，非贴图立绘级；若后续恢复图像生成权限可再升级。
- 真人试玩、真实手机多点触控延迟、真机帧率与音频设备输出仍待测。
