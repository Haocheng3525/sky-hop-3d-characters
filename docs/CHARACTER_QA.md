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

## 7. 角色「跑跳都没有动作」修复（2026-12-23）
用户反馈：所有人物都直挺挺站着，跑和跳都没有任何动作。用无头 Edge 逐帧采样角色 holder 姿态后确认：

- 四个角色 GLB 是**无骨骼的静态雕塑**，自带 `Idle`/`Jump` 只是根节点微幅 TRS（实测 `CharacterRoot` 缩放仅在 0.858~0.877 间抖动、位移 ±0.01，屏幕上看不出来）；
- 影棚（角色选择界面）传给 `renderStudio` 的是会冻结的 `state.levelTime`，`dt=0`，所以影棚里连这点微动都没有、人物完全静止；
- 关卡里旧的跑动叠加只有 `rotation.z ±0.025`、起伏 1.2 单位（约 2% 身高），几乎不可见。

修复（`game/assets/three-app.js` + `game/index.html` 各一处）：

1. 影棚改用 `performance.now()/1000` 真实时钟驱动（`index.html` `render()` 调用 `ThreeApp.renderStudio(...)` 处），待机加入呼吸缩放（±2.8%）、轻摇（±0.055 rad）、上下浮动（0.6 单位）；点击「跳跃预览」时腾空 4.8 单位 + 起跳拉伸 / 落地压缩。
2. 关卡内给角色加程序化跑跳动作层（以 `ch.anim` 记录步频相位、跑动权重、落地压缩）：
   - 奔跑：朝行进方向前倾约 0.20–0.25 rad、弹跳峰值约 8.4 单位、躯干左右扭 ±0.22 rad、触地挤压/腾起拉伸 ±7%；
   - 起跳离地：拉伸至 1.12 倍、收窄至 0.93、上浮 2.4 单位；下落 1.04 倍；落地 0.24 秒内压缩至约 0.84 再回弹；
   - 待机：呼吸缩放 + 约 1 单位上下浮动；
   - 角色朝向仍由 `facing.rotation.y=±π/2` 控制，缩放以脚底为原点，不改变碰撞与身高基准（`CharacterRoot` 归一化 1.0 不受影响）。

回归脚本 `tests/three_anim_regression.mjs`（真实 Edge + CDP，影棚待机 → 跳跃预览 → 进关卡原地跳 → 奔跑 → 待机）：

| 编号 | 检查 | 实测 |
|---|---|---|
| A1/A2 | 影棚待机呼吸/轻摇 | `scale.y` 34.01→34.95；`rotation.z` 0→0.052 |
| B1/B2 | 跳跃预览腾空与挤压拉伸 | 腾空峰值 4.77；`scale.y` 29.59→36.67 |
| C1/C2 | 关卡内起跳离地、身体拉伸 | 离地 7 帧采样；`scale.y/64` 峰值 1.138 |
| C3 | 落地恢复常态 | `scale.y/64` 最低 1.008，全程 onGround |
| D1/D2/D3 | 奔跑前倾/弹跳/扭身 | `rotation.z` 最低 −0.288；`dy` 峰值 8.45；`|rotation.y|` 峰值 0.217 |
| D4 | 奔跑测试有效（未掉落） | x 40→140，全程 onGround，screen=playing |
| E1/E2 | 关卡内待机微动、无异常 | `scale.y` 波动 0.013、`dy` 波动 0.83；0 异常 |

结论：`RESULT: ALL PASS`（14/14）；截图 `SH18_01_studio_idle_a.png` ~ `SH18_05_game_idle.png`。同时复跑 `three_bg_regression.mjs` 仍 8/8 通过。

> 说明：由于源模型没有骨骼/蒙皮，动作是整身程序化的前倾/弹跳/摇摆/挤压拉伸，无法做到摆臂、迈腿等分段关节动作；要分段动作需要换用带骨骼的模型或先做绑骨重定向。

## 8. 跑跳真动作：运行时自动蒙皮骨架（2026-12-23）
用户反馈：要的是「跑步时有跑步的动作、跳跃时有跳跃的动作」，上一轮的整身前倾/弹跳（只动根部节点、T 姿势手臂平举）不满足。源 GLB 仍是无骨骼静态雕塑，因此**在 Web 运行时为四个角色现场生成 12 骨骼蒙皮**（不改 GLB 文件，Godot/Unity 侧资产不受影响）：

实现（`game/assets/three-app.js`）：
- `buildPuppet(root, name)`：把单网格几何烘焙到角色根空间（脚底 y=0、身高 1、正面 +Z），按每角色实测关节比例表 `RIGS`（minion/bean/runner/monster 各自的 crotchY/hipY/kneeY/legX/shoulderY/armX0/elbowX/armBand/neckY/spineY/chestY）用 smoothstep 给每个顶点分配权重：手臂=超肩宽且位于手臂高度带，肘部平滑过渡；腿=裆以下，膝部过渡，裆中线左右混合防撕裂；头=颈以上；其余按高度分给 hips/spine/chest。每顶点取最大 4 个影响归一化。生成 `BONE_NAMES = hips, spine, chest, head, armL, foreL, armR, foreR, thighL, shinL, thighR, shinR`，`SkinnedMesh + Skeleton` 绑定，替换原网格（保留材质/贴图/阴影）。
- `posePuppet(ch, {runK, airK, landK, phase, t, rising})`：四元数驱动骨骼——
  - 待机：双臂从 T 姿势放下 1.28 rad 贴身（含微摆）、屈肘 0.30，双腿并拢微屈，胸/脊呼吸；
  - 奔跑：大腿前后摆 ±0.74 rad（+0.12 偏置），膝屈曲峰值约 1.36 rad，双臂放下 1.0 rad 屈肘 1.32 rad 并随步伐前后摆 ±0.92 rad（与同侧腿反向），躯干前倾 spine 0.17 + chest 0.10 rad、胸部随步伐扭转 ±0.30 rad、髋 ±0.10 rad，配合整体弹跳 5 单位；
  - 跳跃上升：前腿提膝（大腿 0.92、膝 1.20 rad）、后腿后蹬、双臂上举张开、微后仰；下落：双腿收拢屈膝准备；
  - 落地：0.26 s 内双膝屈至约 1.15 rad 缓冲后回正。
- 影棚（角色选择）与关卡共用同一骨架：影棚用真实时钟驱动待机 +「跳跃预览」（腾空 4.8、张臂、提膝、落地屈膝）；关卡按玩家 `vx/onGround/vy` 混合 `runK/airK/landK`。
- 同步重渲 4 张卡片缩略图 `assets/characters/cards/*.png`（480×600 透明 PNG，新待机垂臂站姿；由 `tests/_regen_cards.mjs` 生成）。

回归 `tests/three_anim_regression.mjs`（真实 Edge + CDP，骨骼四元数/欧拉角实测）：

| 编号 | 检查 | 实测 |
|---|---|---|
| R0 | 四角色均生成 12 骨骼蒙皮 | bones=[12,12,12,12]，SkinnedMesh=true |
| A1–A3 | 待机垂臂并拢且有呼吸微动 | armL quaternion.z=-0.60、armR=+0.60；thigh=-0.02；spine 波动 0.023 |
| B1–B3 | 影棚跳跃预览：腾空/提膝/张臂 | hop 峰值 4.55；thigh -0.92、knee 1.20；armL.z 0.18 |
| C1–C4 | 关卡起跳→落地→恢复 | 空中 3 帧采样、thigh -0.92/knee 1.20；落地膝角峰值 0.81 后 14 帧内回 0.06；末帧 armL.z -0.597、thigh -0.02 |
| D1–D7 | 奔跑摆腿/屈膝/摆臂/前倾/扭身/弹跳 | thigh -0.85…0.61；knee 峰值 1.28/1.31；臂摆幅 0.76/0.76；后段 spine 0.15–0.20；chest.y 摆幅 0.594；dy 峰值 5.45；全程 onGround、screen=playing |
| E1–E2 | 停步回待机、无异常 | armL.z -0.60、thigh -0.02、cur=Idle；0 异常 |
| F1 | 卡片缩略图已更新 | 156,729 / 119,107 / 131,882 / 196,273 字节 |

结论：`RESULT: ALL PASS`（21/21）；`tests/three_bg_regression.mjs` 复跑 8/8 通过。截图：`SH18_01_studio_idle.png`（影棚待机）、`SH18_02_studio_jump.png`（跳跃预览）、`SH18_04_game_run.png`（关卡奔跑）。

> 说明：骨架是纯几何区域自动权重（非人工绑定），对这四个 T 姿势雕塑实测肩、肘、膝、裆部过渡无可见撕裂；极端扭转下（如大幅扭腰）可能出现轻微拉伸。

## 9. 22 骨高密度骨架与自然步态（2026-12-23）
用户反馈：骨骼点再多一些、动作更自然不僵硬，跑和跳都要更自然。在 12 骨基础上扩展为 **22 骨**，并重写姿态曲线：

- `BONE_NAMES`（22）：`hips, waist, spine, chest, neck, head, clavL, armL, foreL, handL, clavR, armR, foreR, handR, thighL, shinL, footL, toeL, thighR, shinR, footR, toeR`；新增腰、颈、锁骨、手、踝、趾关节，对应 `RIGS` 扩展 `waistY / wristX / ankleY / toeY`。
- `buildPuppet`：躯干 6 锚点 5 段 smoothstep 垂直过渡；手臂 clav→arm→fore→hand 横向过渡；腿 thigh→shin→foot→toe（趾区 `y<toeY && z>0.01`）＋裆中线左右混合；22 骨均获得非零蒙皮权重，保留 top-4 归一化。
- `posePuppet(ch, p)` 新增 `airT`（滞空时长，由 `renderGame()` 的 `an.airT` 与影棚 `A._jumpTimer` 提供）：
  - 待机：呼吸、重心左右转移、头眼稳定、双臂相位滞后轻摆、膝微屈；
  - 奔跑：非对称大腿摆 `0.68*sin(ph)+0.10*sin(2ph)`，膝屈曲集中在摆动回收 `pow(max(0,sin(ph+2.45)),1.35)`，踝/趾蹬地滚转、对侧摆臂＋延迟屈肘＋腕部滞后、锁骨随步伐起伏、2× 步频骨盆起伏与偏航、胸椎反向扭转、头部稳定前视；
  - 跳跃：按 `airT` 平滑融合上升团身（前腿提膝、后腿蹬伸、张臂）→顶点→下落伸腿准备落地；落地髋/膝/踝分层压缩回弹。
- 回归 `tests/three_anim_regression.mjs` 更新 R0 为 22 骨断言，实测 **22/22 ALL PASS**；`tests/three_bg_regression.mjs` 修复截图期间按键阻塞导致的时序抖动后 **8/8 ALL PASS**。

## 10. 游戏中即时换人（2026-12-23）
用户反馈：进入游戏后也要能自行更换人物。在 `index.html` 增加右上角角色按钮（显示当前角色缩略图与名字）与快捷键：

- 点击 `#charBtn`、`C` 键轮换 4 个角色；数字键 `1`–`4` 直达对应角色；
- `setSelectedChar()` 复用原有持久化（`localStorage.skyhop_char`）与影棚卡片同步，`syncCharHud()` 同步 HUD；
- 仅改渲染所选角色，不动玩家位置、速度、关卡进度、星星与物理碰撞；开始页说明补充换人提示；
- 回归 `tests/char_switch_regression.mjs`（真实 Edge + CDP）：**5/5 ALL PASS**（按钮/C/数字键、位置与关卡不变、3D holder 唯一可见、0 异常）。

## 11. 彩色云与流星背景搬入 Godot / Unity 展示场景（2026-12-23）
用户要求「把云和流星的背景搬进两个引擎场景」。以 Web 版 `renderGame()` 的 10 朵 6 tint 体积云 + 暮紫星空 + 5 颗斜向右下流星为基准：

- 新增确定性 `tools/gltf_to_glb.py`，把 `quaternius/Cloud_1..3.gltf` 与 `pickups/Star.gltf` 转为自包含 GLB（4 个资产，SHA256 可复现），部署到 `engine/godot/background/` 与 `engine/unity/Assets/Background/`。
- Godot `showcase.tscn/showcase.gd`：新增 `SkyBackdrop`（五段暮紫渐变 shader `dusk_sky.gdshader` + 200 颗闪烁星点 `starfield.gd` + 5 颗渐隐尾迹流星 `meteor.gd`），10 朵 tint 云按正弦视差/bob 漂移；`scenario_test.gd` 追加背景断言。无头验证 `SCENARIO_PASS=true`，`BACKGROUND` 实测 `cloud_count=10, meteor_count=5, star_count=200, background_time 0→0.5` 且第一朵云坐标 `(−8.800,1.250)→(−8.775,1.303)`。
- Unity `BuildShowcaseScene.cs`、`BackgroundAnimator.cs`、`DuskSky.shader`、`Starfield.shader`：同等星空/10 朵 tint 云/5 条 `LineRenderer` 流星；`VerifyScenario.cs` 追加背景断言。无头构建与验证 `PASS=True`，`clouds=10 meteors=5 active=2→4 t=0.000→0.500`。
- 局限：无头验证只证明对象/材质/时间驱动与角色状态，未做 GPU 像素级截图；建议在带 GPU 的编辑器内目视确认渐变与尾迹细节。

## 12. 写实草地地形模块与隐藏式陷阱（2026-12-23）
用户要求写实风格草地（地形模块拼接、自然起伏接缝、PBR 草丝/枯草/碎石/落叶/泥土斑块/踩踏压痕、光影柔和）与融入草地的写实陷阱（尖刺平时藏在草地下、靠近触发从土坑升起、齐平覆草压力板、克制尘土粒子、碰撞匹配、全关卡统一、玩法不变）。全部改动只在 `game/assets/three-app.js` 渲染层，`index.html` 物理/判定/关卡数据零改动。

- **程序化 PBR 贴图**（512×512 CanvasTexture，mulberry 种子确定性，init 一次生成）：草地反照率 `#4d6b3c/#3b5730/#69834a` + 泥土斑块 `#6b4f38` + 枯草 `#a58b56` + 落叶 `#8a6a3c/#6f4c2a` + 小石块 `#7b7a72` + 踩踏压痕；roughnessMap 0.78–0.98、由高度场推导 normalMap、低洼 AO 暗化；3 个色相微差变体。另建氧化铁/锈/泥土 PBR 组（`#3e3c39/#7a462b`、roughness 0.55–0.85、metalness 0.55、细划痕点蚀）。
- **地形模块**：6 种自建位移顶面几何（细分顶点 ±1.3 起伏、锯齿不规则边缘、倒角接缝低洼、边缘 AO 顶点色、顶草/侧土双材质组），沿 x 排布 52–70 宽模块，自然不均接缝 2.2–4.2，3 交错深度行 z=-21/0/+21，独立 yaw/tilt/高差；深色风化土/岩 PBR 土基与接缝土芯露出暗土，与底部连续统一，不露天空。草丝按短 3–5（48%）/中 6–9（40%）/长 10–14（12%）分层抽样（16–26 簇/模块）、自然草绿 `#5c7d46/#6c8c50/#7d9a5c` 与枯草 `#b59b68/#a58b56`，另有碎石、落叶、泥土贴花、踩踏压痕与稀疏野花，全部 InstancedMesh 确定性散列、池化复用零逐帧分配。
- **隐藏式尖刺陷阱**：每枚 `getSpikeTriangles` 三角配平齐覆泥锈铁板（板缘薄草覆盖）+ 暗土坑；玩家中心距 <135 触发 0.24 s ease-out cubic 升起，<165 维持，离开 0.35 s ease-in 回落；底面由 `base-1.15·tr.h` 升至 `base`，尺度 `tr.w+2 × tr.h+2` 与静态碰撞三角吻合；升起瞬间 9 粒土色尘粒 0.45 s 重力淡出；状态按 level+尖刺+三角键存 Map，切关清空。原有静态命中盒不变，跑跳玩法不受影响。
- **其余陷阱统一 PBR**：拉杆、摆动原木、旋转碎石、落石/炸弹、投射物、怪兽/重甲兽全部改为氧化铁/锈/风化木石/低饱和泥土毛皮，移除旧霓虹红橙 `DANGER` 与 `glowMats` 呼吸脉动。
- **柔和环境光跟随**：key 光 2048 阴影贴图、ortho ±480/340/-260、bias -0.0004、normalBias 0.5、radius 3.5；`renderGame()` 每帧 key=`(camX+160,260,190)`、target=`(camX,0,0)`、强度 `0.90+0.06·sin(t·0.35)`，ACES exposure 0.82；接缝与低洼处自然形成柔和阴影；影棚切回原布光。
- **验证**：`three_anim_regression.mjs` 22/22、`three_bg_regression.mjs` 8/8、`char_switch_regression.mjs` 5/5 全通过；`_grass_shots.mjs`、`_trap_shots.mjs` 无页面异常，无头 Edge 约 115 draw calls。游戏内实拍见 `game/tests/evidence/vis_grass_closeup.png`（近景地形模块/接缝/铁板/土坑/升起尖刺）、`vis_grass_near_spike_dust.png`（尘土粒子）、`vis_grass_spike_hidden.png`（隐藏态）、`vis_grasspbr_spikes.png`（常规关卡视角）。

## 13. 夜空：深邃暗蓝黑 + 写实双子座星团 + 恢复彩色云霞（2026-12-25）
- 夜空底色改为深邃暗蓝黑（`PAL.sky = #02040A → #0C1A30`，`WEATHER.dusk` 的 glow/fog/haze/cloud 同步冷蓝化），`html/body/#stage` 底色 `#03060d/#060b18`；月晕、流星、大气薄雾按深色底重新收紧。
- 背景星点恢复为原有的**两层密度**（`step(mix(0.955,0.935,fl),h)` + 呼吸闪烁，与原版一致），不再额外加星；只在其上叠加双子座星团。
- 双子座：`GEM_STARS`（18 颗 J2000 真实赤经/赤纬/视星等/色调，含 Pollux、Castor、Alhena、Tejat、Mebsuta、Wasat 等）、`GEM_LINES`（IAU 12 星 11 线骨架）、`GEM_GLSL`（切平面投影 `U0=0.365, V0=0.775, DV=0.0182, ASP=1.72`，置于云带之上的高空）。`gemStar()` 高斯核心 + 柔和光晕 + 仅亮星（inten>0.52）带极淡十字星芒，`gemLine()` 骨架线压到 0.075 强度；星团外仅保留一小片围绕星团的淡蓝紫薄雾（高斯衰减半径有限、强度 0.11）。
- 彩色云霞恢复为原版三层体积云（`cloudNoise` 域扭曲 + 远景云带 `cp2` + 主云团 `cp/dLit` 自阴影 + 高空薄缕 `cp3`），`pPink/pOrange/pBlue/pPurple` 四色相渐变、云顶 `mix(白紫, pastel, 0.78)`、上限 0.84 不过曝。
- 亮点着色器按性能需要拆成两层：`FS_SKY` 低频重绘到离屏 FBO 缓存，`FS_METEOR` 每帧加法混合叠加（流星保持流畅）。

## 14. 画质清晰 + 移动端流畅优化（2026-12-25）
用户反馈手机卡顿、要求画质更清晰流畅。改动只在渲染/质量层，物理与判定零改动：
- **自适应分辨率**：`index.html` 新增 `QUALITY`（`qualityProfile / setQualityTier / commitQuality / updateQuality`，可通过 `window.__perf()` 查看）。桌面保持 1x–2.5x DPR 上限；移动端起始 `min(dpr,1.75)` 保证清晰，帧时间 EMA 超阈值时按 0.14 步长降到 0.62x 并自动降档，回稳后再逐级恢复（预热 1.6s、忽略切后台尖峰）。
- **天空 FBO 缓存**：`drawSky()` 把整屏 fbm 云层按 `skyHz` 低频渲染到离屏纹理（移动端 0.62 倍分辨率 @15Hz，桌面 1x @30Hz）再 blit，流星独立成层每帧叠加；FBO 不可用时自动回退逐帧直渲。
- **Three.js 档位**（`TIERS[0..2]`，`A.setTier()`）：桌面档=草地满密度/草叶投影/2048 阴影；移动档=草密度 0.74、草叶不投影、1024 阴影隔帧更新、dust 上限 160；低档=0.46/512 隔 3 帧。`InstancedMesh` 草叶缓冲按档位重建容量（桌面 bladeS/M/T/dry 98k/72k/36k/20k，移动 46k/34k/16k/9k），`endInst()` 用 `instanceMatrix.updateRange` 只上传已用实例。
- 其他：移动端 `preserveDrawingBuffer:false`、`powerPreference:'high-performance'`；`texFrom` 各向异性提升到 `min(8, GPU 上限)`；天空/流星缓冲区按档位切换无重编译。
- 验证：`window.__qualityProfile(true/false)` 在无头 Edge 切换档位 0 异常（`tier1 → grass 0.74 / shadowMap 1024 / bladeShadow false / skyScale 0.62 / skyHz 15`）；三个回归 22/22、8/8、5/5 全通过；`tests/_smoke.mjs`、`tests/_nailong_shots.mjs` 无页面异常。

## 15. 奶龙替换跑酷主角（2026-12-25）
- 新增确定性建模脚本 `tools/make_nailong_glb.py`（纯 Python 标准库，无第三方依赖）：单 mesh/单 primitive（POSITION/NORMAL/COLOR_0 线性顶点色 + uint16 索引）、PBR 材质（metallic 0 / roughness 0.58，无贴图）、Y 向上、正面 +Z、脚底 y=0、总高精确 1.000、左右镜像对称；14,606 顶点 / 28,916 三角 / 700,532 字节。T-pose 平举手臂（所有手臂顶点 y∈[0.423,0.519] 落于肩高带内），含大圆头、宽吻、大眼高光、橘眉、腮红、张口笑与舌、圆头橘角、奶油肚皮、短手短脚与橘爪、上翘橘尖尾、背刺。
- `three-app.js`：`CHARS[2]` 改为 `{id:'nailong', name:'奶龙', file:'nailong.glb', card:'assets/characters/cards/nailong.png'}`；`RIGS.nailong = {crotchY:.155,hipY:.190,kneeY:.098,legX:.108,shoulderY:.470,armX0:.215,elbowX:.300,wristX:.360,armBand:.070,neckY:.590,spineY:.350,chestY:.440,waistY:.270,ankleY:.048,toeY:.015}`，复用 22 骨自动蒙皮与跑/跳/落地程序化姿态。
- `index.html`：`CHAR_NAMES[2]='奶龙'`、`CHAR_CARDS[2]`、选择卡片文案「奶黄圆润 · 橘色小角 · 奶萌表情」；卡片缩略图 `cards/nailong.png`（480×600 透明 PNG，120,640 B）。
- 回归：`three_anim_regression.mjs`（R0 四角色 22 骨、F1 四张卡片）、`char_switch_regression.mjs`（S3/S4 轮到/直达奶龙）全部通过；实拍 `tests/evidence/vis_nailong_select.png`、`vis_nailong_run.png`、`vis_nailong_jump.png`。

## 16. 草丛更绿更茂密 + 地刺非常明显 + 去掉 3D 白色固体云（2026-12-25）
- **草地**：草叶色板改为鲜绿 `#2f8a22/#3fa02e/#55b53c/#28761d/#6cc94e`，`bladeMat` 底色 `#ccf4ae`、`makeGrassPBR` 基底 `#428436/#30682c/#6ea64a`、地形三变体染色 `#c6f2a4/#b4e892/#d4fab6`；桌面密度 168–236 簇/模块（每簇 5–8 片）、缝隙短草 56–94 根/模块，枯草占比降到 5.5%，雏菊 7–12 朵。
- **尖刺陷阱**：警示台面抬升到 `deckTop = base + 1.7`（高于地形模块 ±1.3 起伏，不被草丛埋没），陷阱横向范围（`tr.w/2+8.5`）清草露出铁板；铁板加宽到 `tr.w+4.6`，铁面提亮 `#e6dac2`，四边改为无贴图亮赭橙警示框 `#ff8a26`（自发光 0.55 恒亮）；钢刺高 `tr.h+11=33`、宽 `tr.w+3.2`，顶点色渐变改为 `u^1.9`（大部分为磨亮钢尖 `#f5f0e4`）+ 冷月自发光 `0x4a5878×0.24`；触发距离放宽到 250px（维持 295px），升起时间 0.15s、回落 0.5s，并在 380px 内铁板先微掀 0.07rad 作为预兆；碰撞宽仍为 `tr.w+2`，`getSpikeTriangles/getSpikeHitbox` 未改。
- **3D 白色固体云全部移除**：删除 `renderGame()` 的 3D 云循环、`restyleClouds()`、云材质染色逻辑；彩云仅由天空着色器绘制。
- 实拍：`tests/evidence/vis_grass_closeup.png`（近景密草+雏菊+高耸亮钢尖刺）、`vis_grass_gameplay.png`、`vis_grass_near_spike_up.png`（常规机位）、`vis_grass_near_spike_dust.png`、`vis_grass_spike_hidden.png`；`tests/_smoke.mjs` 无异常、`three_bg_regression.mjs` 8/8。

## 17. 超清高画质（桌面/手机）+ 流畅自适应 + 修复「进关先闪旧地板」（2026-12-26）
用户要求：电脑端与手机端都超清高画质（人物/背景/地板/草丛），必须超级流畅；并修复点击开始后先显示旧版 2D 程序化平台、过一会才切到 3D 草地模块的问题。

- **加载门闸（修复地板换样子）**：之前 `startGame()` 直接切 `screen='playing'`，若 `ThreeApp.ready && ThreeApp.gameReady` 尚未就绪，`render()` 回退 2D 程序化平台，等 GLB/PMREM/PBR 就绪后再切 3D。现新增 `enterGameWhenReady()` + `#loading` 遮罩（「正在载入超清角色与场景…」）：点击开始 / Enter / R / 重玩均先检查 `scene3DState()`（`offline/failed/loading/ready`），`loading` 时显示遮罩并每 80ms 轮询，就绪后自动 `startGame()`；加载失败或超 45s 兜底直接进入。`A.gameError` 在 `initGame` 的 catch 中标记。保证进入 `playing` 的每一帧都是 3D 草地场景，不再闪现旧地板。
- **超清分辨率**：`QUALITY` 桌面 `base=min(dpr,3)`、`minScale=.80`，tier2；手机 `base=min(dpr,2.25)`、`minScale=.72`，tier1（2x 屏渲染 2.25x、3x 屏渲染 2.25x 超采样）；`skyScale` 恒为 1（夜空 FBO 全分辨率，仅降刷新率 `skyHz`：桌面 20Hz / 手机 10Hz / 低档 8Hz），`FS_SKY` 精度 `highp`。2D 画布与 3D 画布同分辨率（`resize()` 统一 `QUALITY.dpr`），`canvas.imageSmoothingEnabled` 与 3D `antialias:true` 保持。
- **材质/模型/几何提档**：程序化 PBR 贴图 `TX 512→1024`（`TS=TX/512` 统一缩放噪声/绘制/法线强度）；草地地形模块细分 `10×5`（起伏与倒角接缝更细腻、顶点色 AO）；草叶改为两段弯曲几何（`rows` 三行 3 段 5 顶点，自然弯垂）；雏菊更大更亮更多（花瓣 `#ffffff/#fff3b8/#eadcff`、`sc=3.1+d*1.4`、花心 `#ffd23e`、`nFlower≈8–12`）；角色/场景 GLB 贴图各向异性 `A.maxAniso=min(16, GPU 上限)`；主光 0.95 / 半球光 0.48–0.50 微调提亮。
- **流畅优先但保画质**：掉帧（EMA>29ms）时手机先按 0.08（严重 EMA>45 按 0.16）小幅降渲染倍率，草密度/阴影档位保持满配；倍率降到底（0.72×）仍掉帧才降 tier；桌面保持 tier2 仅微调倍率。回稳（EMA<18.5 且间隔 >3s）再小步回升，`__perf()` 增加 `base` 字段。
- **验证**（无头 Edge + CDP，真实移动端/桌面模拟）：新增 `tests/quality_mobile_check.mjs`（手机 844×390 dsf=3 Android UA 触控 / 桌面 1280×720 dsf=2），12/12 PASS：G1 未就绪时先显示加载遮罩且不切 `playing`；G2 进入 `playing` 每帧 `ready&&gameReady`（无旧地板帧）；Q1 初始档位/倍率上限（手机 base 2.25 tier1 / 桌面 base 2 tier2）；Q2 2D/3D 画布同分辨率、`skyScale=1`、无异常；Q3 手机初始 dpr 2.25、画布 1559×878（≥1400），桌面 dpr 2、画布 2560×1440；Q4 0 异常。另 `three_anim_regression.mjs` 22/22、`three_bg_regression.mjs` 8/8、`char_switch_regression.mjs` 5/5 全通过。实拍 `tests/evidence/vis_quality_mobile_idle/run.png`、`vis_quality_desktop2x_idle/run.png`、`vis_nailong_jump.png`（奶龙+密草+彩云+双子座同框）。
- **局限**：无头环境为软件光栅（约 11–13fps），实际手机 GPU 帧率需真机确认；自适应在前 1.6s 预热期后才开始降档，属预期。
- **发布**：`https://star-hop-65189.app.workbuddy.host/?sharecode=S3EP6Q4CH2`（手机/电脑均可直接打开）。

## 18. 卡顿根治：静态草地平台缓存 + 阴影/材质/全屏 pass 降载 + 清晰度下限（2026-12-26）
用户反馈：仍然不流畅、电脑端卡死、画质不清晰。定位到根因在 `renderGame()` 每帧重建整屏草地。

- **根因**：`renderGame()` 每帧对视野内所有平台重新执行草地循环——桌面档约 22 万草叶实例：每帧 22 万次散列 + 矩阵合成 + `instanceMatrix/instanceColor` 整块重传（约 15MB/帧），并重建地形/花/石子等对象池；这是主线程卡死（数帧 100ms+）与手机掉帧的主因。同时桌面 `preserveDrawingBuffer:true` 让浏览器多做一次整帧拷贝；阴影 PCFSoft 2048 每帧全量重绘；草叶参与投影/接收阴影；2D 层流星是独立全屏 pass。
- **静态平台缓存**（`three-app.js`）：新增 `buildPlatform/ensurePlatforms/clearPlatformCache`。每块平台的土基、接缝土芯、地形模块（10×5 细分网格）、4 类草叶、短草填充、石子/落叶/泥土/压痕、雏菊花茎花心，按平台惰性构建一次（`StaticDrawUsage`，每类实例精确容量一次上传），缓存于 `platCache`；每帧只切换 `grp.visible` 并按 4ms/帧预算在后台预取其余平台；换关或切档时清空重建。`renderGame()` 只保留动态池（机关/陷阱/星星/怪/尘土/主角）。
- **绘制与材质降载**：草叶/花/落叶/石子/贴花/尘土改 `MeshLambertMaterial`（几何无贴图场景，逐像素成本远低于 Standard），草叶不投影也不接收阴影，阴影改 `PCFShadowMap`；档位改为 tier2 `1024 / 每 2 帧`、tier1 `1024 / 每 3 帧`、tier0 `512 / 每 4 帧`；`preserveDrawingBuffer:false`（桌面/手机统一）；`r.setSize` 仅在尺寸变化时调用；天空缓存 blit 与流星层合并为单次全屏 shader（`FS_BLIT` 内含流星计算，回退无 FBO 时才用独立 `FS_METEOR`）。
- **清晰度不再被自适应牺牲**（`index.html`）：像素预算桌面 2.6MP / 手机 2.0MP，倍率上限桌面 `min(dpr,2)`、手机 `min(dpr,2.25)`，**倍率下限为 1x 像素**（手机 1.1x；仅当 1x 像素本身 >1.6×预算，如 4K 全屏，才允许到 0.72x），掉帧时先小幅降倍率（0.06，严重 0.12）到底，再降场景档位；回稳逐级恢复。1080p/150% 屏保持 1:1 清晰，不会再掉到 0.8x 糊掉。天空 FBO 分辨率上限桌面 1700 / 手机 1300 宽、刷新 8/7Hz（低档 4Hz）。`__perf()` 的 `dpr` 改为实际生效倍率 `dprEff`，新增 `base`。
- **验证**（无头 Edge + CDP，均 0 页面异常）：`quality_mobile_check.mjs` 12/12 PASS（门闸 G1/G2；手机 dsf3 上限档 dpr 2.25 / 画布 1559×878；桌面 dsf2 受预算约束 dpr 1.68 / 画布 2150×1209；天空缓存 1400/1700 宽；2D/3D 同分辨率）；`three_anim_regression.mjs` 22/22、`three_bg_regression.mjs` 8/8、`char_switch_regression.mjs` 5/5。`three_bg_regression.mjs` 的叠层透明度采样改为在 rAF 回调内读取（适配 `preserveDrawingBuffer:false`）。实拍 `vis_quality_desktop2x_run.png`、`vis_quality_mobile_run.png`、`vis_nailong_jump.png`（奶龙 + 密草 + 升起铁刺 + 彩云 + 双子座）。性能对照（无头软件渲染，仅作相对参考）：桌面 1280×720@2x 由约 7.4fps 提升到 13.3fps、手机 844×390@3x 由约 11fps 提升到 28fps；真实 GPU 上主线程每帧草地重建从约 20–40ms 降至静态缓存零重建。
- **局限**：无头环境为 SwiftShader 软件光栅，无法代表真实 GPU 帧率；真机/真桌面帧率与手感仍需实机确认，自适应按 `__perf()` 可在控制台查看。
- **发布**：`https://star-hop-65189.app.workbuddy.host/?sharecode=S3EP6Q4CH2`。

## 19. 玩法升级：星刃冲刺 + 金冠星 + 星之护盾 + 连击倍率（2026-12-26）
用户反馈「玩法太简单太无聊」，在保留 46 关横版跑酷/跳台与既有机制（二段跳、机关、怪兽、尖刺）的基础上新增四条互相咬合的玩法线：

- **星刃冲刺（dash）**：键位 `Shift`（左右）/ `K`，手机端右下新增双箭头 `#btnDash`（位于跳跃键左侧，触控与键盘共用 `currentInput().dash`）。`CONFIG.physics`：`dashSpeed 620 / dashTime 0.16 / dashCooldown 0.72 / maxAirDash 1 / invulnTime 1.3`。地面与空中均可发动，空中每次腾空 1 次（攀爬、地面跳、落地、弹跳、重置关卡清零）；冲刺期间 `vx = dashDir×620`、空中重力 ×0.22，可撞碎 walker/flyer/beast（`dashKills++`、`stompScore += 150`）；HUD 底部 `#pDash` 显示「冲刺 就绪 / 冲刺中 / 冲刺 x.xs」与冷却条，`#btnDash` 同步 `.active/.cool`。
- **金冠星（goldStars）**：每关 2–3 枚，共 124 枚，单枚 300 分；`starPickupTolerance+3` 的吸附半径；3D 以 `style.paint` 覆盖为暖金（`0xc86a00/0xf08a00`）+ 大星叠转，2D 备用路径 `drawStars()` 同步绘制金色光晕星；过关结算单列「金冠 +300×N」。
- **星之护盾（shieldStars）**：每关 1 枚共 46 枚，冰蓝（3D `paint 0x1f86f0/0x38a8ff`，2D `#7FCBFF/#DDF3FF`），拾取叠层上限 2，满层再拾取溢出 +150 分。所有致命来源统一经 `tryDie(kind,by)`：`invuln>0` 免伤；`shield>0` 消耗 1 层、传送 `safeX/safeY`（站立 0.25s 且附近无尖刺时记录）、给 1.3s 无敌、`ev.shielded=true` 且不中断连击与得分；否则 `ev.died`。3D 以 `A._aura.shield` 加色球 + 每层一颗环绕冰蓝小星表现，2D `drawAuras2D()` 兜底；HUD `#pShield` 两枚圆点表示层数。
- **连击倍率（combo）**：`CONFIG.scoring`：`goldStarPoints 300 / dashKillPoints 150 / shieldBonusPoints 150 / comboWindow 2.8 / comboPerStep 3 / comboMaxMult 5`。`registerCombo(base)` 在拾星、金冠、护盾溢出、踩头、冲刺击杀时调用：`combo++`、`comboT=2.8`、`mult=min(5,1+floor(combo/3))`，超出倍率的加成 `round(base×(mult-1))` 累加进 `state.runScore`；`comboT` 在 CORE 内递减，归零则 `combo=0`。HUD `#hcombo` 显示 `×N 连击`（`.on/.pop`），结算列出「连击/击杀 +N（最高 ×N）」。
- **计分**：`levelScore = 星星(100×n) + 金冠(300×g) + 踩头/击杀 + 连击加成(runScore) + clearBase 200 + timeBonus`；HUD 实时分数同步包含金冠、踩头击杀与连击加成；失败/过关面板显示金冠数与最高连击。
- **拾取物落点**：`tools/apply_bonus_pickups.mjs` 用 `new Function` 跑 CORE 取得**运行时** `LEVELS`（CORE 启动时按 `hashN` 重算平台 y 并挂接 `mech`），排除出生/终点/机关平台，`hitsPlat` 判平台块 ±24/±26 裕量，金冠 `p.y-84-(k%2)*10`（避尖刺、避边缘、间隔≥160）、护盾 `p.y-66`，均带多级 fallback；46 关校验：`gold 124 / shield 46`、每关 gold 2–3 + shield 1、`insidePlatform 0 / reachIssue 0 / nearSpike 0 / badY 0`（仅 2 处 gold 与 shield x 差 <40 但 y 差 >28，属垂直错层可接受）。
- **测试**：
  - `tests/gameplay_upgrade_check.mjs`（CORE 级）8/8 PASS：地面冲刺位移/冷却/再触发；空中冲刺每次腾空 1 次、落地重置；金冠拾取 + 6 连击 ×3（加成 1500）+ `comboT` 超时清零；护盾叠层/溢出 +150/两次保命后死亡；冲刺撞碎怪兽（`dashKills=1, stompScore=150`）对比不冲刺死亡；终点结算；CONFIG 参数；46 关数据。
  - `tests/gameplay_browser_check.mjs`（无头 Edge + CDP）18/18 PASS：就绪与首关 HUD、`#btnDash` 与跳跃键不重叠、D+Shift 触发冲刺与冷却恢复、金冠/3 连击倍率/HUD 显示、护盾拾取与 2 层光环、尖刺保命（传回 `safeX=尖刺x-37`、仍 playing）、传送至出口结算公式与面板文案、手机 844×390 元素不重叠、`btnDash` PointerEvent 触发触控冲刺；全程 0 异常。
  - 回归：`double_jump`（0 失败）、`quality_mobile_check`（ALL PASS）、`three_anim_regression`（22/22）、`three_bg_regression`（8/8）、`char_switch_regression`（5/5）、`levels46_acceptance`（bad:0, thrown:0, glErr:0）、`polish_acceptance`（0/7）、`_smoke`（READY true，无 renderErr）。
  - **既有问题说明**：`tests/playthrough46.mjs` 仍为 23/46 通过、23 关 `no_path_found`（如 L1 probes 4056、L46 probes 7852）；已用 v1.4 备份 `index.html` 对 L1 复跑同样 `no_path_found`，证实为该脚本 DFS 在机关/重排地形上的历史局限，非本轮 CORE 改动引入（本轮新增拾取物均为可选收集，不阻塞通关）。`selfcheck.mjs` / `sh15_acceptance.mjs` / `mobile_acceptance.mjs` 亦存在 v1.4 前即有的文档口径差异（`falling` 数量、hint 文案、天气分布、竖屏 `#rotate` 策略），本轮未改动这些测试。
- **实拍**：`tests/evidence/gp_start.png`（开始面板新文案）、`gp_pickups.png`（金冠星 + 护盾星近景）、`gp_shield_aura.png`（2 层护盾光环 + 环绕星）、`gp_cleared.png`（过关结算新分项）、`gp_mobile.png`（手机 844×390 布局与冲刺键）。

## 20. 整体玩法类型升级：6 种玩法机制轮换 + 复合挑战（2026-12-27）
用户明确澄清 v1.5「不是要改星星类型和冲刺，而是改变整体玩法，不要老是跳一跳吃星星闯关，多加点玩法类型」。本轮由关卡设计师与数值平衡师分别出设计单/数值单，主理人综合定稿后落地。

- **设计判据**：各模式在胜负条件、玩家目标、核心操作、失败原因四项中至少三项不同；零新增手机按钮（仍为左/右/冲刺/跳 4 键），零重画 46 关地图，全部复用既有 `platforms/spikes/stars/monsters/beasts/falling/exit/augmentLevels` 机关与 3D 渲染资产。
- **字段结构**：顶层 `level.mode` + `level.modeParams`（正式字段名，不做别名）；`CONFIG.modes` 集中 6 模式参数；`MODES` 元数据提供徽章/颜色/目标；所有运行时状态（星蚀前沿、符文点亮、坚守倒计时、兽潮实例）放 `createLevelState` 的 `state` 浅拷贝，不写回 `LEVELS`，避免 `three-app.js` 的 `trapStates` 缓存失效。
- **46 关分配**（1–6 教学各 1 种，7–20 引入，21–46 混合；任意连续 3 关主模式不重复）：classic 9（1,7,9,13,19,22,24,37,43）、race 10（2,8,14,20,21,26,29,35,39,45）、escape 6（5,11,17,25,33,41）、purge 8（3,16,27,31,32,38,42,46）、puzzle 5（4,10,15,28,36）、survival 8（6,12,18,23,30,34,40,44）。复合叠加：L21(竞速+星蚀)、L30/L44(坚守+星蚀)、L35(竞速+星蚀)、L41(逃生+竞速)、L46(清剿+星蚀)。
- **数值定稿**（以 vNet≈170–210px/s 真人可用净速为基准，物理 `CONFIG.physics` 与 0.75R 包络零改动）：
  - `race`：`vEff(L)=170+40(L−1)/45`，`timeLimit=ceil(width/vEff)+4`（20–30s，所需均速 126–177px/s，相对满速 240 有 26–47% 余量），`warnAt=5s`，超时 `diedBy='timeout'`；关卡侧早期 `par×k` 方案（55–93s，均速仅 35–60px/s）已否决。
  - `escape`：`tideX = spawn.x − 340 + tideSpeed·max(0, levelTime−1.0)`，分段 `tideSpeed` L1–6 140→150、L7–20 150→170、L21–46 175→205，含移动/消失/翻转机关关 ≤180（实落 148–180）；`warnGap=160`、`catchGrace=8`，护盾保命把 `tideX` 回退至 `safeX−340` 避免传送即死；被追上 `diedBy='eclipse_tide'`。
  - `purge`：`requiredKills=ceil(0.8×killable)`（生成器兜底；L3 教学关 1 只可踩头 walker，0 落石、maxGap 54px），击杀达标触发 `ev.exitOpen` 解锁终点；保留冲刺 620×0.16 / 冷却 0.72 / 踩头弹起 −440。
  - `puzzle`：3–5 枚星核符文共 18 枚，`runePickupTolerance=36`，拾取 latched 永久保持、+100 分/枚，全亮解锁终点；`tools/apply_modes.mjs` 按 CORE 运行时平台布置（不嵌平台、不贴尖刺、避开金冠/护盾与边缘），失败兜底仍满足上述约束。
  - `survival`：`holdTime=18+14(L−6)/40`（18–31s），`arenaW=480` 且区内 ≥2 块 ≥90px 非消失平台；进入光环即启动，每 6s 一波，刷怪间隔 `1.8−0.9(wave−1)/5`、同屏上限 6、距玩家 ≥180px、0.55s `armDelay` 预警期不判碰撞；倒计时归零直接 `ev.cleared`。关卡侧早期 8–18s / `waveSec=10` 方案已否决（波次不足 3 轮）。
  - **计分**：`levelScore = 星100×n + 金冠300×g + 踩头/击杀 + 连击加成 + 符文分 + round(200×modeClearWeight) + 时间奖励`；权重 classic/puzzle 1、race/escape 1.2、survival 1.15、purge 1.3；其余连击/护盾/金冠/冲刺逻辑不变。
- **HUD / 视觉**：开始面板新增 `#modePick` 6 个模式快捷入口（点选直达该模式首关）；`#modeChip` 徽章显示模式简称与主题色；`#hudR` 主指标按模式切换（用时/倒计时/领先px/剩余怪/符文/坚守s）；`#progTxt` 显示目标与「未解锁」；`#pRune` 显示符文进度；失败面板新增 `timeout:'时间耗尽'`、`tide:'被星蚀潮吞没'`；过关标题带模式名。非 `playing` 屏幕隐藏虚拟按键，避免手机端面板与按钮重叠。
- **2D / 3D 对接**：`three-app.js` 新增 `A._modeFX`（星蚀潮加色能量墙、终点能量锁、坚守光环边界）与 `put('star', {paint:0x7c4dff/0xd8c4ff})` 符文（点亮后转为青绿）；`index.html` 新增 `drawModeFX(t)` 作为 2D 兜底；均不改变静态草地缓存与画质档位。
- **验证**（全部实跑，0 页面异常）：
  - `tests/modes_core_check.mjs` 9/9 PASS：46 关分布/参数/唯一 hint/无连续 3 关同模式、竞速超时、星蚀推进与护盾回退、清剿锁门与击杀解锁、符文逐枚点亮、坚守光环刷怪与通关、L21 复合、L1 经典不变、LEVELS 不可污染。
  - `tests/modes_browser_check.mjs` 21/21 PASS（无头 Edge + CDP）：6 模式入口与点选直达、竞速倒计时、星蚀潮 3D 墙与领先距离、清剿锁门/解锁/过关权重、符文逐枚点亮与解锁、坚守光环/刷怪/直接通关、L21 复合、手机 844×390 徽章/进度/入口不重叠。实拍 `tests/evidence/md_start.png`、`md_escape_close.png`、`md_puzzle.png`、`md_purge_cleared.png`、`md_survival.png`、`md_mobile.png`。
  - 既有回归：`gameplay_upgrade_check` 8/8、`gameplay_browser_check` 18/18、`double_jump` 0 失败、`quality_mobile_check` ALL PASS、`three_anim_regression` ALL PASS（首次并行跑时出现 1 次软件渲染时序抖动 B1/C1，单独重跑全通过）、`three_bg_regression` ALL PASS、`char_switch_regression` ALL PASS、`levels46_acceptance` glErr:0/46 关 HUD 正确、`polish_acceptance` 0/7。
- **已知限制**：`playthrough46.mjs` 的「一路向右」DFS 对清剿/解谜/坚守模式按设计会失败，且其在机关/重排地形上本就有 23/46 历史 `no_path_found`（v1.4 备份可复现）；本轮用模式感知的 CORE + 浏览器测试代替。`selfcheck/sh15_acceptance/mobile_acceptance` 的失败项同 v1.4 前的历史口径差异，未改动这些测试。真人手感与手机 GPU 帧率仍需实机确认。

## 21. 新增 3 个角色：超人强 / 波比 / 猪猪侠（2026-12-27）
用户请求「再多加三个人物，超人强，波比和猪猪侠」。在保留前 4 个角色与 v1.5/v1.6 全部玩法的前提下扩展为 7 角色。

- **建模脚本**：`tools/make_ggbond_chars_glb.py`（32,828 B，纯 Python 标准库），`import` 本地 `make_nailong_glb.py` 复用几何原语与 Builder；原奶龙脚本与 `nailong.glb` 字节未改。命令 `python make_ggbond_chars_glb.py` 构建 3 个 GLB → 回读二进制自检 → 自动复制到 `_push2/game/assets/characters/` 与 `_push2/tools/`；支持 `--verify-only` / `--out-dir` / `--no-mirror`。
- **GLB 契约核验**（逐文件回读二进制 + 独立 Node 复核）：3 个文件均为 `1 scene → 1 node "NailongRoot"(无 TRS) → 1 mesh "GGBondMesh" → 1 primitive`，`POSITION/NORMAL/COLOR_0` 全 `f32 vec3`（COLOR_0 线性 RGB），PBR baseColorFactor `[1,1,1,1]`、metallic 0、roughness 0.55、无贴图；chunk 4 字节对齐、索引不越界、无退化三角、法线单位长、左右顶点集合完全镜像（0 不对称点）。
  - `chaorenqiang.glb`：571,008 B，11,894 顶点 / 23,600 三角，bbox `(-0.4759,0,-0.285)…(0.4759,1,0.240)`，手臂 2,004 顶点 `y∈[0.4217,0.5143]`；主色 #FFC832 金 23.1% / #2272E0 蓝 21.8% / #16479E 深蓝 14.2% / #FFFFFF 9.9% / #FFE0C6 8.5% / #FF9EB5 粉鼻 5.1%。造型：金色背头、宽肩深蓝肩甲、金色盾牌胸徽（白心金点）、白围巾+深蓝短披风、金护腕长靴、下压坚定眉。
  - `bobi.glb`：534,720 B，11,140 顶点 / 22,076 三角，bbox `(-0.4561,0,-0.260)…(0.4561,1,0.273)`，手臂 1,400 顶点 `y∈[0.4235,0.5163]`；主色 #154CA8 深蓝 24.8% / #2A7DE1 蓝 22.6% / #FFD42E 黄 14.1% / #8FCCFF 浅蓝镜片肚皮 7.2% / #FF9EB5 粉鼻 5.4%。造型：蓝色圆顶帽+黄顶珠、深蓝卷发、大圆框蓝眼镜（torus 镜框 + 浅蓝镜片 + 鼻梁镜腿）、黄色领结与腰带、矮胖圆肚短腿。
  - `zhuzhuxia.glb`：593,832 B，12,366 顶点 / 24,572 三角，bbox `(-0.4426,0,-0.225)…(0.4426,1,0.288)`，手臂 1,800 顶点 `y∈[0.4233,0.5157]`；主色 #E8352E 红 37.1% / #FFE3D2 粉白 16.1% / #FFD22E 黄 13.1% / #FF9DB4 粉鼻 7.3%。造型：红色小帽+金徽章+头顶上翘呆毛（YZ 平面保对称）、大圆眼双高光、大粉猪鼻双竖椭圆鼻孔、红连体战斗服、胸前金圆徽章、黄腰带与靴边。
- **接入改动**：
  - `assets/three-app.js`：`CHARS` 增 `chaorenqiang/bobi/zhuzhuxia` 三项；`RIGS` 按实测臂展与关节比例新增三项（`shoulderY .470 / armBand .070`，`wristX` 分别 `.415/.400/.390`），`buildPuppet()` 自动分配 22 骨骼权重。
  - `index.html`：`CHAR_NAMES` / `CHAR_CARDS` 扩至 7 项；角色选择 `.selCard` 增 3 张卡；CSS `#selCols` 卡片基准宽 184→150px、gap 1.4%→1.1%，手机媒体查询下图片高度 72%→62% 且隐藏 `.selDesc`；HUD 角色按钮与开始面板提示由 `1-4` 改为 `1-7`，键盘 `^Digit[1-7]$`；2D 备用 `drawPlayer()` 新增 `drawCharPigHero(t,th)` 三套配色。
  - `tests/_regen_cards.mjs`：`names` 扩至 7 项，重生成 7 张 480×600 透明卡片（`chaorenqiang.png 138,325 B`、`bobi.png 143,519 B`、`zhuzhuxia.png 132,672 B`）。
- **测试**（全部实跑，0 页面异常）：
  - 新增 `tests/ggbond_chars_check.mjs` 11/11 PASS：7 角色注册与 22 骨 SkinnedMesh、7 张卡片路径与加载、影棚逐一切换（唯一 holder、卡片高亮、`renderStudio` 返回 true）、关卡内逐一切换、手机 844×390 七卡 `x 87..757 / w 90 / pick.bottom 335 ≤ 390` 且 `#touch` 隐藏。
  - `tests/char_switch_regression.mjs` 更新至 7 角色 8/8 PASS（新增数字键 5/6/7 直达 超人强/波比/猪猪侠，位置与关卡不变）。
  - `tests/three_anim_regression.mjs` 更新至 7 角色 21/21 PASS：R0 断言 `n===7`，F1 校验 7 张卡片；B 组与 C 组跳跃采样改为页面内 rAF 逐帧记录，消除软件渲染下 CDP 轮询漏帧导致的偶发 B1/C1 失败（曾出现 `hopMax 2.07`、`airFrames 2`）。
  - 玩法与模式回归全通过：`modes_core_check` 9/9、`modes_browser_check` 21/21、`gameplay_upgrade_check` 8/8、`gameplay_browser_check` 18/18。
- **实拍**：`tests/evidence/gg_select_desktop.png`、`gg_select_mobile.png`、`gg_studio_chaorenqiang.png`、`gg_studio_bobi.png`、`gg_studio_zhuzhuxia.png`、`gg_game_chaorenqiang.png`、`gg_game_bobi.png`、`gg_game_zhuzhuxia.png`。
- **限制**：新增 3 个 GLB 合计约 1.70MB（与奶龙同量级，远小于早期 15MB 级模型），不改变静态草地缓存与画质档位；手机 GPU 实际帧率仍需真机确认。线上链接本轮未重新部署，待用户确认。

## 22. 三角色按官方设定图重做为高清贴图 3D 模型（2026-12-27）
用户反馈 v1.7 程序化模型「还是不像」「要细节、和原图一模一样」「我之前的角色怎么建造的，这三个角色就怎么建造」「波比要蓝色冲天发带墨镜的原生态波比不要任何战甲」。据此推翻 v1.7 程序化顶点色方案，改用与原 minion/bean/monster 同级别的高清贴图 3D 资产。

- **纠偏过程**：v1.7 初版波比误做经典版（针织帽＋黑框眼镜＋棕背带裤）→ 又误判为五灵飞甲蓝盔甲版 → 最终确认并交付**蓝色冲天发＋蓝黑一体墨镜＋蓝色战衣、无任何战甲**的波比；超人强按官方经典蓝金版，猪猪侠按官方红色连帽版。
- **生产管线**：官方设定图（`searched-images/`）→ 图形生成 3 张白底 T-pose 参考图（`tools/gen3d_refs/{cq_tpose,bobi_blue_tpose,zzx_tpose}.jpg`，`submit_image_to_3d.py` 提交）→ 图生 3D（PBR，30 万面）→ `tools/pack_gen3d_glb.py` 归一化打包。打包内容：烘焙节点 +90°X 旋转、Y-up、+Z 正面、身高精确 1.000、脚底 y=0、X/Z 居中；贴图缩至 1024（baseColor/ORM→JPEG，normal→PNG）；单 scene/node/mesh/primitive，uint32 索引，PBR metallicRoughness 材质。
- **成品**（均为带 3 张贴图的 300k 三角模型，与原 15MB 角色同级）：
  - `chaorenqiang.glb` 9,501,828 B / 173,999 顶点 / 300,000 三角，bbox x±0.417、y 0→1、z±0.229；手臂带 y 0.473–0.565。
  - `bobi.glb` 9,580,516 B / 175,031 顶点 / 299,940 三角，bbox x±0.384、y 0→1、z±0.230；手臂带 y 0.354–0.45。
  - `zhuzhuxia.glb` 9,477,576 B / 175,954 顶点 / 300,004 三角，bbox x±0.443、y 0→1、z±0.282；手臂带 y 0.418–0.51。
- **蒙皮适配**：`RIGS` 按实测重设三者 `shoulderY/crotchY/kneeY/armX0/elbowX/wristX/armBand/neckY/chestY/spineY/waistY`；`buildPuppet` 增加可选 `armZ`（按 z 厚度阈值排除同高度大脸颊/头壳）与 `headFrom`（头底以上不参与手臂权重），修复 Q 版大头角色脸颊/hood 被误分到手臂产生的红翼/拉丝，以及 z 门限过紧导致手指被切出的尖刺；猪猪侠最终不设 armZ 避免手指被切。
- **卡片与实机**：`tests/_regen_cards.mjs` 重生成 7 张卡片（`chaorenqiang.png 141,693 B`、`bobi.png 156,944 B`、`zhuzhuxia.png 189,261 B`）；实拍 `gg_select_desktop.png`、`gg_game_{chaorenqiang,bobi,zhuzhuxia}.png` 等 8 张已更新。
- **验证**：`tests/ggbond_chars_check.mjs` 11/11 PASS；`tests/char_switch_regression.mjs` 8/8 PASS；`tests/three_anim_regression.mjs` 21/21 PASS；`tests/modes_core_check.mjs` 9/9、`tests/modes_browser_check.mjs` 21/21（首跑「符文解谜通关」1 项因加载更重时序抖动失败，重跑全过）、`tests/gameplay_upgrade_check.mjs` 8/8、`tests/gameplay_browser_check.mjs` 18/18（首跑 1 项时序抖动，重跑全过）。
- **说明**：v1.7 程序化生成脚本已归档为 `tools/legacy/make_ggbond_chars_glb_v1_procedural.py`，不再为交付资产来源；`tools/gen3d_refs/` 保存 T-pose 参考图与提交脚本。模型为按官方设定图重建的高还原版本，非官方原始模型文件；线上链接本轮未重新部署，待用户确认。

## 23. 启动卡顿/闪屏根治 + 开机宣传影片（2026-12-27）
用户反馈「点开游戏的时候卡顿，老是闪屏这个界面」，并要求「做个开机视频，结合游戏玩法和人物形象，镶入到游戏开机里面，高级一点」。

- **诊断**（`tests/_boot_diag.mjs`，无头 Edge 软渲染，注入 rAF 间隔 / longtask / DOM 状态采样）：
  - 主线程长任务 `[7378, 4249]ms`：`ThreeApp.init` 里 `Promise.all(CHARS.map(assemble))` 并发解析 7 个 10–15MB GLB。
  - 时间线：t=3.4s 起每帧用 2D 程序化影棚绘制（`ch=0, ready=false`）→ t=7.2s `gameReady` → t=11.6s `chars=7, ready=true` 后 `#gl3d` 由 `display:none` 直接 `display:block`，画风从 2D 跳到写实 3D = 闪屏。
  - 同时 `onResize` 每次事件同步 `resize()` 重设画布（1256→1198 宽抖动），画质 `updateQuality` 把 tier2 连降到 tier0 又回升。
- **修复 A：角色懒加载**（`assets/three-app.js`）
  - `A.chars = new Array(CHARS.length).fill(null)`；`A.init(canvas,{first})` 只 `await loadChar(first)`。`A.ready=true` 后 `setTimeout(1400)` 起按离当前选中由近到远顺序 `await idleGap(); await loadChar(i); await idleGap()` 分片补齐。
  - 新增 `loadChar(i)`（去重 Promise 缓存）、`idleGap()`（rIC 兜底 setTimeout 140ms）、`A.ensureChar(i)`、`A.charReady(i)`、`A.loadedCount()`、`A.allCharsLoaded`；`renderStudio/renderGame` 与 `A.chars.forEach` 跳过 `null`；`setSelectedChar/openCharSelect/enterGameWhenReady` 触发 `ensureChar`。
- **修复 B：门闸与淡入**（`index.html`）
  - `scene3DState()` 增加 `A.chars && A.chars[selectedChar]`；`setLayer3D(c3,on)` 用 `#gl3d{opacity:0;transition:.38s} #gl3d.on{opacity:1}` 替代 display 硬切，切换后强制回流。
  - `onResize` 合并到单个 rAF，resize 完成后补画一帧。
- **修复 C：画质自适应防抖**
  - 新增 `sceneBusy()`（3D 未就绪或 `!allCharsLoaded` 且正在加载时不算降档）；`warm` 判定改为 `warm<40 || now-calmSince<2600`；降档后至少稳 2.5s；升档需 `now-lastUpAt>24s && ema<16.5`；若升档后 9s 内又掉帧，写 `ceilScale/ceilTier/ceilUntil=now+180s` 锁定上限。
- **修复 D：开机影片**（新增 `assets/intro.js`，约 900 行，纯 Canvas 2D + WebAudio 合成，除 7 张角色 PNG 外零外部依赖）
  - 启动流程：`index.html` 在 `#stage` 后同步引入 `intro.js`，立即建 `#skyIntro` 覆盖层（`position:fixed;z-index:99999`）开播；主游戏 `glInit(); boot()` 经 `window.__bootGame = launchGame` 推迟到 `SkyIntro.bindBoot(launchGame)` 回调（影片自然播完、被跳过、或 S4 定版 +0.28s 预启动）。
  - 镜头表（960×540 逻辑坐标系，`sc=min(aw/960,ah/540)` 适配，竖屏旋转 90°）：
    - S0 `0–1.5s` 星跃隧道：`WARP` 260 粒子拉丝 + 光核 + 打字机字幕「星雨坠落的夜晚，群星在等待一位跃迁者。」+ 末段白闪；
    - S1 `1.5–3.15s` 标题揭幕：`drawLogo` 逐字 outBack 金字 + 星环 + 星屑爆裂 + `SKY-HOP` + 「46 关 · 6 大玩法 · 7 位跃迁者」；
    - S2 `3.15–5.3s` 七位跃迁者：`CAST_DELAY=[3,2,4,1,5,0,6]` 由中心向外出场、`CAST_DRAW=[0,6,1,5,2,4,3]` 绘制层级、名字/色条/扩散环/`zk` 缓推；
    - S3 `5.3–8.1s` 六玩法蒙太奇：6 段 ×0.4667s，`MINI=[miniClassic,miniRace,miniEscape,miniPurge,miniPuzzle,miniSurvival]`，左栏序号/徽章/玩法名/动词，右侧 570×360 圆角剧框，顶部「6 大玩法 · 轮番上阵」，底部 6 指示点；
    - S4 `8.1–9.75s` 定版：星环 + 标题 + 标语「星海无垠 · 一跃千里」+ 呼吸 CTA「点击任意处 · 开始拾星」+ 信息条 + 底部 7 角色群像。
  - 交棒揭幕：`finish()` → `startBootOnce()`（只执行一次）→ `#skyIntro.si-boot` 黑幕「正在点亮星空」+ 旋转星环 → 轮询 `ThreeApp.ready && gameReady && chars.some(Boolean)` 连续 3 帧或 14s 超时 → `reveal()`（`si-out` 0.6s 淡出后移除节点）。
  - 音频：`tone/noise/pad/kick/sparkle` 实时合成，`evs` 时间表对齐镜头；autoplay 限制下首次 `pointerdown/keydown` 调 `unlock()`，`stop()` 后 `suspend`。
  - 开关与调试：`?intro=0/off/false` 或 无 WebGL 或 `navigator.webdriver===true` 自动禁用，`?intro=1/on/true` 强制开启；`SkyIntro.available/playing()/time()/freezeAt(t)/resume()/skip()/abort()/bindBoot(cb)`。
  - 性能：`spaceBackdrop()` 缓存静态星空（1 次 drawImage 代替 1 线性 + 4 径向整屏填充）、`drawVignette()` 480×270 缓存、`fillRadial` 只填外接方框、动态分辨率（`perfEma>38` 每 1.25s ×0.82，下限 0.68）、`dt` 上限 0.2s。
- **验证**：`tests/intro_check.mjs` 9/9 PASS —— I1 覆盖层播放且主游戏未启动；I2 五镜头亮度指纹互异；I3 点击跳过直进开始界面；I3b 后台补齐 7 角色；I4 自然播完 `dReveal≈13.0s, loadedAtReveal=1, natural:true`；I5a `?intro=0` 时 `tReady≈5.7s, n=1`（仅解析当前角色）；I5b 最长单任务 `2393ms`（由 4250ms 降）；I6 手机 844×390 铺满且跳过按钮在视口内；I7 0 异常。
- **回归**：`char_switch_regression` 8/8、`ggbond_chars_check` 11/11、`three_anim_regression` 21/21、`quality_mobile_check` ALL PASS、`modes_core_check` 9/9、`modes_browser_check` 21/21、`gameplay_upgrade_check` 8/8、`gameplay_browser_check` 18/18、`three_bg_regression` ALL PASS（所有 `tests/*.mjs` 入口加 `?intro=0`；需全角色的等待条件加 `ThreeApp.allCharsLoaded`）。
- **证据**：`tests/evidence/intro_{0_tunnel,1_title,2_cast,3_classic,3_race,3_escape,3_purge,3_puzzle,3_survival,4_finale}.png`、`m_intro_{title,cast,finale}.png`、`_boot_diag.txt`。
- **限制**：性能数字均来自无头软件渲染（比真机慢数倍），仅用于前后对比；真机帧率未实测。线上链接未重新部署，待用户确认。

## 24. 开机影片升级：放慢节奏 + 原创配乐 + 3D/2D 混合舞台（2026-12-30）
用户反馈 v1.9 影片「太快了不要那么快」「加一个好听的音乐」「做高级一点，3D/2D 或者结合一下」。据此把 9.75s 纯 2D 影片升级为 19.8s 的 3D 舞台 + 2D 叠加混合影片，并配上实时合成的原创主题曲。代码：`assets/intro.js`（v2.0，旧版存档 `tools/legacy/intro_v19.bak.js`）；`index.html` 把 `assets/lib/three.min.js` 提到 `intro.js` 之前（仍是本地离线、主游戏初始化仍在影片结束后）。

- **节奏（秒）**：`T={tunnel:0,title:3.0,cast:6.0,modes:12.0,modeLen:0.8,finale:16.8,end:19.8}`，比 v1.9 放慢约 2 倍；主游戏预启动提前量 `finale+0.55s`，`finish()` 时释放影片 WebGL。
  - 隧道 0–3.0：字幕打字机 0.62–2.37s，白闪 2.58–3.0；标题 3.0–6.0：四字 3.2/3.4/3.6/3.8s 各 0.72s outBack，SKY-HOP 4.55s、信息条 5.0s，5.68s 起淡出；角色 6.0–12.0：出场 `6.2 + delayIdx*0.42s`、每次 0.9s，名牌再延迟 0.42s，9.15s 起底部说明；六玩法 12.0–16.8：每段 0.8s；定版 16.8–19.8：标题 16.95s 起、标语 17.65s、CTA 17.95s、信息胶囊 18.35s。
- **配乐（`audio` 模块重写）**：D 大调、前段 80BPM（拍 0.75s）→ 蒙太奇 100BPM（拍 0.6s）→ 定版慢板收束；和弦 `D(add9)` → `D–Bm` → `G–D–A–Bm` → `D–A–Bm–G–A–D` → `D`。
  - 合成：pad（三角+锯齿失谐/低通包络）、lead（三角拨弦+锯齿层）、pluck 琶音、FM bell（载波 1× + 调制 3.5×，指数衰减）、bass（正弦+2× 三角）、kick/snare/hat/cymbal、boom、riser；程序化 2.3s 立体声混响 IR + 压缩器母带（阈值 -16、比 3）。
  - 调度：`tick(t)` 用 `AudioContext.currentTime - startAt` 对齐影片时间，提前 0.4s 精确排入音符；自动播放被拦截时按钮显示「♪ 开启音乐」并脉冲提示，点击只解锁音频不跳过，播放中可静音/恢复（`M` 键同效，`SkyIntro.audio()` 暴露 `{ctx,on,muted,notes}`）。
- **3D+2D 混合**：`#skyIntroGL`（three.js r147，`preserveDrawingBuffer`，像素上限 2400×1350、PR≤1.35）在下，`#skyIntroCanvas`（2D，transparent）在上，`renderFrame(t)` 先 `renderGL(t)` 再画叠加层。
  - 3D：1400 星点+220 星尘 Points（加色）、星云 Sprite×4、曲速隧道 360 条 LineSegments（每帧更新端点 z）+ 光核 Sprite、低模浮空岛×4（Hemisphere+Directional）、星环 Torus×3、七角色平面 1.56×1.95（`THREE.Texture(img)` sRGB，billboard，outBack 缩放，底部色光，16 晶体，地面光环）。
  - 2D：隧道光束/字幕/白闪，标题光晕/星屑/金字/副标/信息条，七角色顶部标题/地面光带/星屑/名牌（`projectGL` 把 3D 脚底投影回 960×540 逻辑坐标）/说明，六玩法蒙太奇（满屏 2D，期间跳过 GL 渲染），定版标题/标语/CTA/信息胶囊/星屑。
  - 回退与释放：THREE 缺失/WebGL 建失败 → `glOK=false`，走 `drawTunnel2D/drawTitle2D/drawCast2D/drawFinale2D`；`disposeGL()` 在 `finish()/abort()` 调用（`renderer.dispose()` + 移除画布，不强制 loseContext，避免部分环境第二次建上下文变慢）。
- **验证**：`tests/intro_check.mjs` 10/10 PASS（I1 覆盖层/播放；I2 十帧 3D+2D 合成亮度指纹互异；I2b 音乐按钮解锁、音符排入 `notes>0`、不跳过、静音/恢复；I3 点击跳过；I3b 后台补齐 7 角色；I4 自然播完 `dReveal≈23–24s, loadedAtReveal=1`；I5a `?intro=0` `tReady≈4.4s, n=1`；I5b 最长单任务 `2045ms`（阈值放宽至 5.2s：无头软渲染下主线程还会被软件 WebGL 帧阻塞，实测同机波动 2.0–4.8s）；I6 手机 844×390 画布铺满、跳过/音乐按钮在视口内、`glcss 844×390`；I7 0 异常）。回归复跑：`char_switch_regression` 8/8、`three_bg_regression` ALL PASS、`quality_mobile_check` ALL PASS。
- **证据**：`tests/evidence/intro_{0_tunnel,1_title,2_cast,2b_cast,3_classic,3_race,3_escape,3_purge,3_puzzle,3_survival,4_finale}.png`、`m_intro_{title,cast,finale}.png`（已目视核对：3D 浮空岛/星环/七角色站位/名牌跟投影/定版信息胶囊均正常）。
- **限制**：音乐听感未经真人试听（自动化只验证音频上下文运行、音符调度量与不报错），仅按乐理/和声/配器设计；无头软渲染下影片单帧可能被拉长（`dt` 上限 0.2s），真机 GPU 帧率与 iOS 静音键/自动播放策略待真机确认；线上链接未重新部署。

## 25. 开机影片改版：只留开场隧道，其余镜头全部重做（v2.2，2026-12-30）
用户反馈链路：「做的太垃圾了，重新改版」→「保留开头那个」→「字体那个画面也去掉，只留开场隧道」。最终：保留 S0 星跃隧道与原创配乐，删除「拾星跃迁」大标题揭幕镜头，S1/S2/S3/S4 重做。

- **代码**：`assets/intro.js`（v2.2，约 2604 行；v2.1 存档 `tools/legacy/intro_v21.bak.js`）；`assets/intro-fonts.js`（三档 Noto Serif SC 子集：title 4 字 / display 68 字 / text 259 字，共 78.7KB）；`assets/fonts/noto-serif-sc-{900-title,900-display,600-text}.woff2`；`tools/fetch_intro_fonts.py`（重新取子集）。`index.html` 加载顺序：three.min.js → intro-fonts.js → intro.js（未变）。
- **时间轴**：`T={0,3.0,6.0,12.0,modeLen:0.8,16.8,19.8}` 未变，配乐谱面未变。各段时间轴：
  - S1 抵达 3.0–6.0：隧道虚拟时间 `wt=3+1.55(1-(1-u)²)` 减速 2.1s → 星门环 0.95s 扩张 → 行星 `y:444→318`（0.42–2.32s）→ 字幕「跃迁完成」0.95s 起、「星海就在脚下」1.2s 起；终点前 0.32s 压黑。
  - S2 追光点名 6.0–12.0：`CAST_ORDER=[3,2,4,1,5,0,6]`，`CAST_F0=0.32, CAST_FD=0.70`；追光权重 `outCubic(fw/0.22) × (1-inOutCubic((fw-0.7)/0.24))`；全员阶段 `fi≥7`（11.22s 起）追光全开、镜头后拉 1.05、名牌换成「七位跃迁者」+ 注脚（11.22s 起 0.38s）。
  - S3 卡牌 12.0–16.8：6×0.8s，`outCubic(loc/0.55)` 旋转 60°；卡面纹理随字体就绪自动重绘（`cardFontKey()`）。
  - S4 定版 16.8–19.8：群像按 `dd=|i-3|` 错峰 0.12s×dd 落位；落款 16.95s 起、标语 17.65s、CTA 17.95s、信息行 18.35s。
- **3D 舞台**：`buildCastGL`（光环落位盘替代实体圆台：Torus×2 + 圆盘；追光柱 1.7×8.2；跟踪脚下辉光）+ `buildModesGL`（6×`PlaneGeometry(1.92,2.68)` 半径 3.3 圆环 + 背光 Sprite + 底座 Torus）；`updateCastGL(t,isFinale)`（弧线站位 / V 形站位 / 追光权重 / 压暗 0.42 / 曝光与光柱强度随聚焦）；`updateModesGL(t)`（环旋转、卡片缩放 0.9+0.16dk、邻卡 `vis=cos>0.16`、`dk=((cos-0.12)/0.88)^2.4`）；`renderGL` 新增 shot 3 分支（相机 0.28,0.56,7.95 lookAt 0.8,-0.04,0.2）；`modeCardCanvas(k)`/`modeIcon`/`ensureModeTexGL`/`cardFontKey`。
- **2D 层**：`drawArrive/drawArrive2D`（出隧道白闪、速度残影、行星升起、字幕）；`drawCastHeader/drawCastPips/drawCastNameBlock/drawCast/drawCast2D`（大号角色名 60px SkyDisplay、序号、LEAPER / 07、7 格进度条）；`drawModesText/drawModes`（左栏衬线+序号+徽章+名+动词，2D 卡牌回退与邻卡残影，进度点 y=502）；`drawStarRain/finaleTextBlock/drawFinale/drawFinale2D`（36 条流星雨、V 形立绘回退、logo 142/90、标语 228、CTA 260、信息行 334）。已删除代码：`drawTitle*`、`MINI[]` 与全部 `mini*` 函数（约 420 行）。
- **验证**：`tests/intro_check.mjs` **12/12 PASS**（`_run_intro_check.log`）：I2 `intro_0_tunnel m41.2 | intro_1_title m45 | intro_2_cast m41.7 | intro_3_classic m51 | intro_3_race m53.4 | intro_3_escape m51.4 | intro_3_purge m51.6 | intro_3_puzzle m53.5 | intro_3_survival m53.8 | intro_4_finale m44.2`；I2b `notes:10, muted→true→false`；I4 `dReveal≈24.0s, loadedAtReveal=3`；I5b `maxLt=2482`；I6 手机 `glcss 693×390`；I8 file:// `charsOn=7, chars2D=7, chars3D=0, texBroken=false, px.n=7, errs=[]`；I7 0 异常。截图：桌面 21 张（`intro_*`）+ 手机 `m_intro_{1_title,2b_cast,3_race,4_finale}.png`，逐张目视核对。
- **限制**：定版仍带小号烫金「拾星跃迁」落款；内嵌字体仅覆盖当前文案用字（改文案需重跑 `tools/fetch_intro_fonts.py`）；音乐听感未真人试听；无头软渲染耗时仅供对比；线上链接未重新部署。

## 26. 开机影片角色展示修正：点名段独台不透明 + 空档席位（v2.3，2026-12-31）
用户反馈：「前面的人物怎么说半透明的啊，后面的怎么是不透明的，而且明明这个人物都在前面展示了，后面怎么说别的人物，不应该是说空挡吗」。

- **代码**：`assets/intro.js`（v2.3，约 2607 行）；`tests/intro_check.mjs`（I8 双时刻断言）；`assets/intro-fonts.js` 等其余资产未变。
- **时间轴**：`T={0,3.0,6.0,12.0,modeLen:0.8,16.8,19.8}` 与配乐谱面均未变；S2 内部 `CAST_F0=0.32, CAST_FD=0.70`，7 位依次独台覆盖 6.32–11.22s，11.22–12.0s 由最后一位「07 猪猪侠」保持聚光（不再全员收束）。
- **聚焦曲线**：`castFocusInfo(t)` 的 `k = min(6, floor((lt-0.32)/0.70))`、`loc = min(fi-k, 0.82)`、`allOn=false`；`castFocusW(t,i)` = `outCubic(fw/0.16) × (1-inCubic((fw-0.58)/0.12))`（最后一位省略淡出），切换瞬间前一位归零、后一位才起，台上始终 ≤1 人。
- **3D 舞台**：`updateCastGL(t,isFinale)` 中非点名者 `C.on=false, C.pop=0`，只保留 7 个弧线空档光环（pedRim 0.14 / pedOuter 0.07 / disk 0.03）；点名者独占 `(x=0, z=1.18, sc=1.08)`，`C.alpha = pop*fk`（最高 1.0，无 0.42 压暗），脚下光环/辉光/追光柱随 alpha 全亮；定版保持 V 形 7 人 `alpha=pop`。全部立绘仍统一 `use2D=true`（不上传 WebGL 贴图）。
- **2D 层**：`drawCastOverlay2D` 与 `drawCast2D` 在 `drawImage` 前加 `shadowColor='rgba(0,0,0,.78)', shadowBlur=13, shadowOffsetY=2` 深色衬影，浅色角色不发虚；`drawCast2D` 重写为「空档席位细环 + 单人 100% 不透明立绘 + 追光柱」；`drawCastNameBlock` 删去全员分支，保留 60px 衬线名 / 序号 / `LEAPER / 07` / 7 格进度条。
- **验证**：`tests/intro_check.mjs` **12/12 PASS**（`_run_intro_check.log`）：I2 十帧指纹互异；I8 file:// 9.3s `charsOn=1, chars2D=1, chars3D=0, texBroken=false, px.n=1`，19.15s `charsOn=7, chars2D=7, px.n=7`，`errs=[]`；I7 0 异常。桌面 `intro_2a/2b/2d_cast`、`intro_4_finale` 与手机 `m_intro_2a/2b/2d_cast`、`m_intro_4_finale` 目视核对：点名段后台为空档、仅一人实心站立，定版七人齐聚且全不透明。
- **证据**：`tests/evidence/intro_{2a,2b,2d}_cast.png`、`intro_{4,4a}_finale.png`、`intro_file_cast.png`、`intro_file_finale.png`、`m_intro_{2a,2b,2d}_cast.png`、`m_intro_4_finale.png`、`_run_intro_check.log`。

## 27. 开机影片角色展示语义校准：正后方空档 + 其余 6 位转圈来回巡游（v2.4，2026-12-31）
用户澄清：「后面空挡是展示的人物后面空挡，其他人物都是转圈来回展示的」——空档指**台前聚光者正后方**，不是把其他人物全部隐藏；其余 6 位应沿舞台转圈来回展示。

- **代码**：`assets/intro.js`（v2.4，约 2610 行）；`tests/intro_check.mjs`（I8 增补 `backGap/minAlpha` 断言）。时间轴与配乐谱面不变。
- **轨道**：`castOrbitPos(i,t)`：`w=CAST_ORDER.indexOf(i)`，`side=(w%2===0)?-1:1`，`rank=floor(w/2)`，`ph=t*1.55+w*1.35`，`u=max(0.42, 0.44+rank*0.22+0.10*sin(ph))`，`x=side*u*3.6`，`z=1.15-u*2.7+0.34*cos(ph)`。6 位各走小椭圆来回巡游，`|x|≥1.51`，正后方 `x≈0,z<0` 始终空档；`scK=0.72+0.04*(1-sat(u/1.2))`。
- **3D/2D 同步**：`updateCastGL(t,false)` 中 `x=lerp(slotX,0,fk), z=lerp(slotZ,1.18,fk), sc=lerp(scK,1.08,fk)`，`C.alpha=pop`（全员 100% 不透明，无 0.42 压暗、无隐藏）；追光柱/脚下光环/背光按 `fk` 加权；`drawCastOverlay2D` 按 `C.z` 升序绘制（远先近后，台前聚光者压顶）；`drawCast2D` 用同一 `castOrbitPos` 映射 2D 坐标并按 `z` 排序绘制，保持全不透明与深色衬影；`buildCastGL` 角色状态新增 `idx` 字段。
- **诊断**：`SkyIntro.diag()` 新增 `backGap`（`C.on && C.z<0.5` 的 `|C.x|` 最小值，越大表示正后方越空）与 `minAlpha`（可见角色最小 `pop`）。
- **验证**：`tests/intro_check.mjs` **12/12 PASS**：I8 file:// 9.3s `charsOn=7, chars2D=7, chars3D=0, texBroken=false, minAlpha>0.99, backGap>1.2, px.n=7`，19.15s 定版 `charsOn=7, chars2D=7, px.n=7`，`errs=[]`；I7 0 异常。桌面 `intro_{2a,2b,2c,2d}_cast` 与手机 `m_intro_{2a,2b,2d}_cast` 目视核对：台前 1 位聚光最大、左右各 3 位来回换位、聚光者正后方空档、全员实心不透明。

## 28. 开机影片角色展示：大圈单向轮转，换人上一任向左移一格到后方（v2.5，2026-12-31）
用户进一步澄清：「不是这样来回的移动而是围着那个大圈转，比如展示完第一个英雄马上到下一个英雄，到下一个英雄展示的时候，前面那个英雄就自动往左边移一格在后面」。

- **代码**：`assets/intro.js`（v2.5，约 2618 行）；`tests/intro_check.mjs`（I8 增补 `rot/hero` 轮转断言）；`tests/_intro_shots.mjs` 连拍点 `intro_2step1/2/3`（7.6/8.3/9.0s）。时间轴与配乐不变。
- **轮转函数**：`CAST_STEP_A=2π/7`；`carouselStep(t)`：`fi=(t-6.32)/0.70`，`fi≥6` 时返回 6（最后一位保持聚光），否则 `floor(fi)+inOutCubic(sat((fi-floor(fi)-0.82)/0.18))`——每 0.70s 的最后 ≈0.13s 平滑转 1 格，恰好在下一位名牌亮起时到位。`castSlot(i,t,s)`：`w=CAST_ORDER.indexOf(i)`，`ang=(w-s)*CAST_STEP_A`，`x=sin(ang)*3.5`，`z=cos(ang)*2.35`，`fk=outCubic(sat((cos(ang)-0.62)/0.38))`。换人 `s+1` → 上一任 `ang` 从 0 变 `-2π/7`（x≈-2.74, z≈+1.47，向左一格且在新主角后方），下一位从 `+2π/7` 转入台前；7 等分无 180° 席位，正后方始终空档。
- **3D/2D 同步**：`updateCastGL(t,false)` 用 `castSlot` 直接定位 `x=slotX, z=slotZ`（大圈转位本身完成走位），`sc=lerp(scK,1.08,fk)*(0.66+0.34e)`，`C.alpha=pop`（全员 100% 不透明）；`drawCast2D` 同用 `castSlot` 映射 `cx=480+x*86, by=430+(z-2.35)*7.5`，按 z 排序绘制、深色衬影；`drawCastOverlay2D` 保持按 z 升序绘制。
- **诊断**：`SkyIntro.diag()` 新增 `hero`（z 最大者下标）与 `rot`（`carouselStep(tt)`），用于验证轮转方向与格数。
- **验证**：`tests/intro_check.mjs` **12/12 PASS**（`_run_intro_check.log`）：I8 file:// 9.3s `charsOn=7, chars2D=7, minAlpha=1, backGap>1.2, px.n=7`；10.0s `rot` 前进 1 格且 `hero` 切换；19.15s 定版 7 人；`errs=[]`。连拍 `intro_2a(6.9)/2step1(7.6)/2step2(8.3)/2step3(9.0)` 目视核对：01 怪兽伙伴 → 02 奶龙 → 03 超人强 → 04 憨豆先生，每次换人上一任向左移一格到后方，正后方空档无遮挡。
