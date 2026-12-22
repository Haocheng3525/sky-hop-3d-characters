# SH-13 实现与验收说明（长赛道 · 统一玩法 · 每关不同）

## 1. 用户口径变更（覆盖 SH-07 / D-08）

用户在 2026-12-19 追加两条明确要求，合并后为：

1. 「46 关卡，每个关卡玩法都一样，不要那么短的距离」——46 关玩法规则完全一致，但每关横向距离要显著拉长；
2. 「每个关卡都不要一样」——46 关的地形/布局必须逐关不同，不能是同一张图重复。

据此推翻 SH-07「7 章一关一机制递进」与 D-08「46 关总宽拟合到 960」的旧口径：

- 玩法统一：全 46 关只有「左右移动 + 跳跃 + 收集星星 + 躲尖刺 + 抵达红旗」，取消移动平台与章节新机制，hint 全关一致；
- 距离拉长：每关 `width` 2485~5186px（约 2.6~5.4 屏），14~25 个静态平台、13~24 次跳跃；
- 布局互异：8 套高度模板 × 6 套宽度节奏 × 6 套尖刺策略 × 4 套星星路线 × 逐关相位/长度扰动，46/46 布局签名与平台序列互不重复。

## 2. 交付物与文件变更

| 文件 | 变更 |
|---|---|
| `docs/01-levels-46.json` | 由 `tests/gen_levels_long.py` 重生成；46 关 / 1596 星 / 220 刺 / 每关 `width` / 46 项 `parSeconds`；短版备份 `docs/01-levels-46.short.bak.json` |
| `index.html` | 内嵌 46 关与 46 项 `T_par`、`timeBonusCap=600`、物理 x 钳制改按 `level.width`、卷轴相机跟随 + 视差背景平移 + 视锥剔除、HUD 进度条与「进度/剩余」文本、手机 CSS、失败闪屏颜色修复；改前备份 `index.html.beforeSH13.bak` |
| `tests/gen_levels_long.py` | 新生成器，固定种子 20261219，可复现 |
| `tests/level_selfcheck_46.py` | 边界改按 `level.width`，新增长距离/统一玩法/布局唯一性断言 |
| `tests/selfcheck.mjs` | 同步 46 项 `parSeconds`、1596 星、宽度与布局唯一性断言 |
| `tests/playthrough46.mjs` | 新增：用同一套 `stepPhysics` + 落地决策 DFS 回溯 + 完整回放，自动试玩 46 关 |
| `tests/mobile_acceptance.mjs` | 新增：手机横竖屏 + 真实 CDP 触屏事件 18 项验收，页面内逐帧记录器消除 CDP 往返抖动 |
| `tests/levels46_acceptance.mjs` | 新增：46 关逐关真实 WebGL 渲染、卷轴相机/视锥剔除/进度条、通关链路 |
| `tests/evidence/` | 保存结果 JSON 与 6 张截图 |

## 3. 关键实现

- 物理 x 钳制：`pl.x = clamp(pl.x + pl.vx * dt, 0, (state.level.width || CONFIG.canvas.width) - pl.w)`，旧版写死 960 会把玩家挡在第一屏。
- 卷轴相机：`targetCam = clamp(player.x + w/2, 480, max(480, width - 480))`，指数平滑 `camWorldX`，整体平移 `eye/center` 保持 38° 斜俯视不变；`loadLevel` 复位相机到 480。
- 背景视差：远山/太阳/云/雾霭/背景小浮岛随 `off = camWorldX - 480` 平移，任何位置背景都填满视窗。
- 视锥剔除 `inViewX`：只绘制视野 ±180~260px 内的平台/尖刺/星星/旗/木箱，避免 25 平台 × 45 星每帧全部绘制。
- HUD 进度条 `#prog/#progFill/#progTxt`：显示完成百分比与剩余距离。
- 时间目标：`T_par = round(40 + width/60)`，46 项 86~126s（合计 4715s）；`timeBonusCap` 由 300 提至 600 以适配长赛道。
- 缺陷修复：失败闪屏 `C.textDanger`（不存在，会让 `uniform3fv` 抛 TypeError）改为 `C.spikeLight`。

## 4. 真实测试结果（命令 / 退出码 / 结论）

| # | 命令 | 退出码 | 结果 |
|---|---|---|---|
| 1 | `node --check tests/_fullscript_check.js` | 0 | 全脚本语法通过 |
| 2 | `node tests/selfcheck.mjs` | 0 | 合计失败项 0；46 关 / 1596 星 / 宽度 2485~5186 / 46 种布局；跳高 120.000px、跨度 192.000px |
| 3 | `python -X utf8 tests/level_selfcheck_46.py` | 0 | 合计失败项 0；统一 hint 1 种、平台序列 46/46、布局签名 46/46 |
| 4 | `node tests/render_smoke.mjs` | 0 | 渲染冒烟失败项 0 |
| 5 | `node tests/_webgl_probe.mjs --disable-gpu` | 0 | WebGL 1.0 可用，`levels:46`，`hLevel:1/46`，`EXCEPTIONS: []` |
| 6 | `node tests/playthrough46.mjs` | 0 | **46 关全部可通关**；874 次跳跃、模拟总耗时 704.0s、单关 9.83~21.4s |
| 7 | `node tests/mobile_acceptance.mjs --disable-gpu`（连跑 3 次） | 0 | 18/18 ×3 全通过；横竖屏 HUD/虚拟按键不溢出、触屏移动/跳跃生效、`Runtime.exceptionThrown=0` |
| 8 | `node tests/levels46_acceptance.mjs --disable-gpu` | 0 | 46 关逐关 WebGL 渲染无异常 `glError=0`；卷轴相机跟随/视锥剔除/进度条通过；第 46 关→victory→再玩一次重置通过 |

最终 `index.html`：sha256 `0690bba131849a91f40ca11582eac5e5e9dcee05d37da6462470da6da611e589`，284834 bytes，mtime 2026-12-19 13:58:35 +0800。

## 5. 已知取舍与待测项

- 自动试玩使用「落地决策 DFS 回溯」，证明存在合法输入序列通关，不等于真人手感和真实触屏多点延迟；真人试玩与 30/60/144fps 真机帧率仍待测。
- 时间奖励 `T_par` 对最优路线较宽松（cap 易触顶），目的是让首次游玩的普通玩家不至于因距离变长而频繁超时；如需竞速向区分度可调低 `parSeconds`。
- 相机斜俯视与像素级判定容差 16px 的屏幕映射张力沿用 SH-09 记录，未做真机校准。
- 手机竖屏可玩但提示「横屏游玩体验更佳」，推荐横屏。
