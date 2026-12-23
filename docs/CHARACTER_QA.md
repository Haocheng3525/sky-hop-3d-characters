# 四个角色模型 / 贴图 / 动画校验报告（2026-12-22）

## 1. 来源核对
从 GitHub 仓库 `Haocheng3525/sky-hop-3d-characters` 的 `main` 分支读取文件树，并用 Git blob SHA 与本地模型逐一比对：

| 角色 | 仓库路径 | 大小 | blob SHA（前 12） | 一致 |
|---|---|---|---|---|
| 小黄人 | `01-minion/character.glb` | 53,095,120 | `87f4c9fada21` | 是 |
| 憨豆先生 | `02-bean/character.glb` | 44,899,528 | `f48575de744d` | 是 |
| 跑酷主角 | `03-runner/character.glb` | 53,893,612 | `dca66bf1a388` | 是 |
| 怪兽伙伴 | `04-monster/character.glb` | 43,721,084 | `80f33ea7ab92` | 是 |

> 说明：整仓压缩下载在当前网络下多次超时，因此使用字节完全一致（SHA 校验通过）的本地副本继续作业。

## 2. 模型与贴图逐项校验
| 角色 | 顶点 / 三角面 | 水密（按位置焊接 1e-5） | 非流形 | UV 面积和 | 贴图 | 结论 |
|---|---|---|---|---|---|---|
| 小黄人 | 299,434 / 500,000 | 0 边界边 | 0 | 0.5356 | 3×4096² PNG | 通过（1 个退化 UV 三角，不影响渲染） |
| 憨豆先生 | 292,466 / 499,284 | 0 边界边 | 0 | 0.5554 | 3×4096² PNG | 通过 |
| 跑酷主角 | 308,655 / 499,780 | 0 边界边 | 0 | 0.5012 | 3×4096² PNG | 通过 |
| 怪兽伙伴 | 267,255 / 500,000 | 0 边界边 | 0 | 0.6259 | 3×4096² PNG | 通过 |

每角色 3 张内嵌贴图：Normal（均值约 127/127/254，法线朝外）、BaseColor（各角色色彩分布正常）、MetallicRoughness（R=255 金属通道，G/B 变化正常）。12 张 PNG 全部通过 PIL 解码校验，无损坏、无整片黑/白。

## 3. 骨骼与动画现状
- 原始四个 GLB：`animations: 0`、`skins: 0`，**没有骨骼、没有蒙皮、没有现成动画**。
- 因源模型是单 mesh 静态雕塑，强行自动绑骨会产生严重权重错误；本次采用**节点级动画**（glTF Animation 直接驱动根节点 TRS）：
  - `Idle`：2.4 秒循环，轻微呼吸缩放、左右摇摆、重心浮动；
  - `Jump`：0.86 秒，蓄力下蹲 → 起跳拉伸 → 空中姿态 → 落地压缩 → 恢复。
- 动画已写入每个 Web GLB，可在 three.js / Godot / Unity 中作为 AnimationClip 播放；这不是骨骼动画，无法做逐关节动作（如单独挥手）。

## 4. 统一比例、朝向与材质
- 四个 Web GLB 统一：身高 **1.0 单位**、脚底 `y=0`、X/Z 几何居中、正面朝 **+Z**；游戏内统一映射到 34 单位（影棚）/ 64 像素（关卡）。
- 贴图从 4096² 缩至 1024² JPEG（法线 quality 92，其余 88），Web 模型体积降到 14.8–16.4 MB；材质槽位、材质名、PBR 绑定保持不变。
- 四张卡片预览图：`assets/characters/cards/*.png`，480×600，透明背景，统一影棚光照（曝光 0.82，避免发白）。

## 5. 实机测试结果
使用无头 Chromium + 调试协议真实加载 `index.html`：
- `ThreeApp.ready=true`，4 个角色均加载成功，每个角色动作列表为 `['Idle','Jump']`；
- 点击第 0/1/2/3 张卡片后 `selectedChar` 分别为 0/1/2/3，高亮与主展示角色同步切换；
- 点击「跳跃预览」后当前角色动画从 `Idle` 切到 `Jump`；
- 进入游戏后强制离地，角色动画切到 `Jump`，落地后回到 `Idle`；
- 浏览器控制台无报错，贴图未丢失。

## 6. Web 关卡 3D 背景/地板缺失与人物重影修复（2026-12-23）
用户反馈：进游戏后「背景和地板都没有了，人物走过的地方都有重影」。用无头 Edge（真实 WebGL，经本地 HTTP 加载 GLTF）复现并定位到两处根因，均在同一文件 `game/assets/three-app.js`：

| 现象 | 根因 | 修复 |
|---|---|---|
| 背景（彩色云/远树/岩台）与地板（平台/草丛）全部消失，只剩角色和 2D 星空 | `initGame()` 里调用的 `loadFresh(file)` 从未定义，24 个关卡模型全部加载失败并被静默跳过（`ThreeApp.models` 为空，`gameReady` 却仍为 `true`） | 第 26 行新增 `const loadFresh=url=>A.loader.loadAsync(BASE+url)`；模型加载数 0 → 28 |
| 人物走过之处留拖影，残影叠满后遮住底层天空 | 叠层画布开启 `preserveDrawingBuffer:true` + `autoClear:false`，而 `renderGame()` 只清深度 `clear(false,true,false)`，颜色缓冲逐帧累积 | `renderGame()` 改为 `setScissorTest(false)` + `setClearColor(0x000000,0)` + `clear(true,true,true)`，每帧清成透明再绘制 |

回归脚本 `tests/three_bg_regression.mjs`（真实 Edge + CDP，走「开始界面→角色选择影棚→用此角色开始游戏→移动→暂停→继续」全流程）：

- R1 28 个关卡模型全部载入（`plat/grass/cloudA/cloudB/cloudC/star/flag/tree/rock/enemy` 无缺失）；
- R2 影棚 `screen=select`、`#gl3d` 显示正常（见 `SH17_01_studio.png`）；
- R3 点击「用此角色开始游戏」后 `screen=playing`；
- R4 3D 叠层不透明像素占比 0.213（<0.42），透出底层天空，无影棚底残留；
- R5 静止 0.9s 前后占比 0.213 → 0.213，无残影累积；
- R6 右移后占比 0.213，人物无拖影（对比修复前 `before_03_walk_end.png` 与修复后 `SH17_03_walk_mid.png`）；
- R7 暂停/继续后占比 0.212，流程正常；R8 全流程 0 个页面异常；
- 结论：`RESULT: ALL PASS`（8/8）。
