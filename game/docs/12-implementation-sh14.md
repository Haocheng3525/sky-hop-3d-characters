# SH-14 实现与验收说明（圆润真实感建模 · 二段跳）

## 1. 用户口径

用户在 2026-12-19 追加两条要求：

1. 「地图的人物和背景环境都美化渲染一下，建模细节一点不要棱棱角角的，细化点，而且人物要有二段跳」；
2. 「让人物和背景天气和道具更真实一点」。

据此在 SH-13 / D-09 已冻结的「46 关长赛道 · 统一玩法 · 每关布局不同 · 横向卷轴」口径不变的前提下，升级 3D 建模/光照/天气/道具真实感，并给角色加入二段跳。关卡数据、基础物理值、判定与计分口径均不变。

## 2. 交付物与文件变更

| 文件 | 变更 |
|---|---|
| `index.html` | 单文件原生 WebGL1 游戏本体；新增二段跳物理与反馈、圆润高细分几何、平滑法线与半兰伯特+柔高光着色、FBM 天气天空与体积云/分层雾/光尘、角色/平台/尖刺/星星/旗/木箱的细节材质；改前备份 `index.html.beforePolish.bak` |
| `tests/double_jump.mjs` | 新增：二段跳物理自检（单跳/长按+二段/轻点+二段/无三段跳/落地重置/右移跨度） |
| `tests/polish_acceptance.mjs` | 新增：Edge headless + CDP 真实 WebGL 渲染 + 真实键盘二段跳 7 项验收 |
| `tests/mobile_acceptance.mjs` | 新增 A13 触屏连点「跳」键触发二段跳；逐帧记录器加 `maxAir`。18 项→19 项 |

最终 `index.html`：`sha256 1c2d7b25ac2de2e52b0d5e3904febe551aa5cdd5d30420109fc66d86f84fbfe9`，295093 bytes，mtime 2026-12-19 14:52:47 +0800。

## 3. 关键实现

### 3.1 二段跳
- `CONFIG.physics`：`maxAirJumps=1`、`airJumpVelocity=620`（其余基础值 `moveSpeed=240 / gravity=1500 / jumpVelocity=600 / jumpCutFactor=0.5` 不变）；`state.airJumpsUsed` 计数，落地 `airJumpsUsed=0` 重置。
- `stepPhysics`：地面跳/土狼跳要求 `coyoteTimer>0 && airJumpsUsed===0`；空中再按（边沿 `jumpPressed` → `jumpBufferTimer>0`）且 `!onGround && coyoteTimer<=0 && airJumpsUsed<maxAirJumps` 触发二段跳，`pl.vy=-airJumpVelocity`、`airJumpsUsed++`、`ev.doubleJumped=true`。
- 反馈：`handleEvents` 对 `ev.doubleJumped` 生成 'airjump' 粒子、`airJumpFx=.34` 脚下光环、`sfx(540,.13,'triangle',.06)`。
- 操作文案更新：键盘「空格/W/↑ 跳跃（空中再按一次触发二段跳）」；手机「跳键连点两次即可二段跳」。

### 3.2 圆润真实感建模与渲染
- 平滑法线：`triS/quadS` 逐顶点传入法线，消除平面着色棱角；`meshRoundedBox` 圆角立方、`meshLathe` 旋转体（浮岛/圆锥/斗篷）、高细分 `meshSphere`、`meshRidge` 用 Catmull-Rom 平滑山脊。
- 片元着色 `FS_MESH`：半兰伯特 + wrap diffuse + 天空补光 + Blinn-Phong 柔高光 + 柔化 rim + 平滑线性雾。
- 天空 `FS_SKY`：黄昏平滑渐变、太阳多层柔光与霞光、FBM 高层薄云、高空星点（随 `uTime/uCam` 变化）。
- 背景 `drawBackground`：多层太阳柔光、平滑远山、三层薄雾、体积感云朵、圆润小浮岛、16 个飘浮光尘/花粉。
- 角色 `drawPlayer`：落地投影阴影、二段跳脚下光环、圆润斗篷飘片、圆角靴身与鞋头、身体与肩部披肩、双手、围巾飘带、兜帽帽檐、脸部开口/眼点/脸颊暖光。
- 平台/道具：`drawPlatform` 圆角草皮、两端收边球、密排草沿垂坠、倒水滴泥体、柔和受光/阴影斑、圆石、圆润岩锥、小草/花点缀；`drawSpikes` 金属底座、投影、8 面圆锥尖刺、刃部与尖端高光；`drawStars` 双层柔光+十字星芒；`drawFlag` 木质旗杆/金属箍/顶球柔光/底座阴影；`drawCrate` 圆角木箱/木板条纹/金属包角/铆钉/投影。

### 3.3 性能取舍
软件渲染（无头 `--disable-gpu`）下高细分网格一度使验收耗时飙升至约 7m48s 并拖低帧率。收敛细分与重复绘制后：
- 网格顶点：`box 324 / island 504 / cone 288 / cape 216 / spikeCone 48 / sphere 960 / sphereLow 240 / star 120 / ridgeFar 336 / ridgeMid 288 / ridgeNear 288`
- 草沿密度 `r.w/18 → r.w/26`、光尘 `24 → 16`、`meshSphere(14,24) → (10,16)`、`meshRoundedBox(4,.16) → (3,.18)`、`island 18→14`、`cone 16→12`、`cape 14→12`
- 实机验收耗时由约 7m48s 降至约 40s，圆润观感保留。

### 3.4 实机测试时序处理
P5（真实键盘二段跳）与 A13（触屏连点二段跳）早期受 headless 软件渲染低帧率 + CDP 往返延迟影响而偶发误判：等待第一跳接近顶点时玩家易已落地，第二次按键退化为普通地面跳。改为「第一跳一起飞（`vy<-120`）即松键、轮询 `prevJumpHeld` 归零后再按、轮询 `airJumpsUsed>=1` 确认触发 + 落地重试」，两次实机均一次通过。

## 4. 验收命令与结果（全部退出码 0 / 0 失败项）

| 命令 | 结论 |
|---|---|
| `node --check tests/_fullscript_check.js` | SYNTAX_OK |
| `node tests/selfcheck.mjs` | 0 失败；46 关 / 1596 星 / 宽度 2485~5186 / 46 种布局 |
| `node tests/render_smoke.mjs` | 0 失败；开始/游玩/4 类覆盖界面渲染无异常 |
| `python -X utf8 tests/level_selfcheck_46.py` | 0 失败；总星 1596；46/46 布局签名与平台序列唯一 |
| `node tests/playthrough46.mjs` | 46/46 可通关；874 跳；模拟总耗时 702.3s；单关 9.83~21.4s |
| `node tests/double_jump.mjs` | 0 失败；单跳 120px、长按+二段 247.917px、轻点+二段 164.042px、无三段跳、落地重置 |
| `node tests/_webgl_probe.mjs --disable-gpu` | WebGL 1.0 可用；EXCEPTIONS [] |
| `node tests/levels46_acceptance.mjs --disable-gpu` | 46 关逐关渲染 glError=0；卷轴相机+视锥剔除+进度条；46→通关+重开重置；异常 0 |
| `node tests/mobile_acceptance.mjs --disable-gpu` | 19/19（A13 触屏连点二段跳 gain=205.3px、maxAir=1）；异常 0 |
| `node tests/polish_acceptance.mjs --disable-gpu` | 7/7（P5 真实键盘二段跳 gain=201.1px、maxAir=1、tries=1）；异常 0 |

截图：`tests/evidence/SH14_polish_00_start.png`、`SH14_polish_01_playing.png`、`SH14_polish_02_doublejump.png`、`SH14_polish_03_landscape.png`、`SH11_mobile_02_landscape_playing.png`。结果：`tests/evidence/SH14_polish_results.json`、`SH11_mobile_results.json`。

## 5. 已知取舍与待测
- 二段跳提高了容错与移动跨度（右移跨度 480px vs 单跳 192px），但关卡仍严格按单跳包络设计，故单跳即可全通，二段跳用于手感与抄近路/救场，不破坏 46 关可达性。
- 物理/判定/计分与 SH-13 完全一致，46 关布局数据未改动。
- 真人试玩、真实手机多点触控延迟、30/60/144fps 真机帧率、音频设备输出仍待验证。
