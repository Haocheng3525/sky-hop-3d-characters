# sky-hop-3d 角色资产与集成工程

## v1.4（2026-12-26）：卡顿根治（静态草地缓存）+ 节点降载 + 清晰度下限

- **根因修复**：`renderGame()` 原先每帧重建整屏草地（桌面约 22 万实例、~15MB/帧 GPU 上传）导致电脑卡死；改为按平台的静态缓存（`buildPlatform/ensurePlatforms/clearPlatformCache`，`StaticDrawUsage` 一次上传），每帧仅切换可见性并更新动态物件，后台 4ms/帧预取其余平台。
- **降载**：草/花/石子等实例材质改 Lambert，草叶不投影/不接收阴影，阴影 1024 每 2–4 帧（PCF），桌面关闭 `preserveDrawingBuffer`，`setSize` 仅在尺寸变化时调用，流星层并入天空 blit 单次全屏 pass。
- **清晰度下限**：像素预算桌面 2.6MP / 手机 2.0MP，倍率上限桌面 2x / 手机 2.25x，下限 1x 像素（不再出现 0.8x 糊屏）；天空缓存上限 1700/1300 宽、8/7Hz。
- **验证**：`quality_mobile_check.mjs` 12/12 PASS、三回归 22/22、8/8、5/5；无头对照 桌面2x 7.4→13.3fps、手机 11→28fps。详见 `docs/CHARACTER_QA.md` 第 18 节。

## v1.3（2026-12-26）：超清高画质（桌面/手机）+ 流畅自适应 + 加载门闸

- **修复「进关先见旧地板再变草地」**：新增 `enterGameWhenReady()` 加载门闸与 `#loading` 遮罩，3D 场景（`ready&&gameReady`）未就绪时先遮蔽并自动等待，进入 `playing` 即 3D 草地，不再闪现 2D 程序化平台（`A.gameError` 兜底）。
- **超清画质**：桌面 `min(dpr,3)`、手机 `min(dpr,2.25)`；夜空 FBO 全分辨率缓存（`skyScale=1`，仅降刷新率）+ `FS_SKY highp`；程序化 PBR 贴图 512→1024、地形模块 10×5 细分、两段弯曲草叶、更大更亮的雏菊、GLB 贴图各向异性 16、灯光微调。
- **流畅自适应**：掉帧先小步降渲染倍率（0.08，严重 0.16）保草密度/阴影满档，到底再降 tier；回稳自动回升；`__perf()` 加 `base`。
- **验证**：新增 `tests/quality_mobile_check.mjs` 12/12 PASS（门闸无旧地板帧、手机 dsf3 初始 dpr 2.25 / 1559×878、桌面 2x 2560×1440、0 异常）；三回归 22/22、8/8、5/5。详见 `docs/CHARACTER_QA.md` 第 17 节。

## v1.2（2026-12-25）：奶龙角色 + 画质/性能优化 + 夜空与草地改造

- 新增第 5 个角色 **奶龙**（`game/assets/characters/nailong.glb`，700 KB，14,606 顶点 / 28,916 三角，单 mesh 顶点色 PBR，T-pose，1.0m 高），替换原「跑酷主角」；由 `tools/make_nailong_glb.py`（纯 Python 标准库、确定性）生成。卡片 `cards/nailong.png`（480×600 透明 PNG）。
- Web 端：草丛加密加绿（168–236 簇/模块 + 有机草毯填充）、尖刺陷阱抬升为亮橙警示框铁板 + 高 33 单位亮钢刺并扩大触发距离；3D 白色实体云移除；夜空恢复原两层星点 + 三层彩色云霞（`FS_SKY`）并叠加写实双子座星团（18 颗真实星位 + 11 条骨架线，`FS_METEOR` 独立流星层）。
- 性能：天空 FBO 缓存（移动端 0.62x@15Hz）、自适应 DPR（`QUALITY`/`__perf()`）、Three.js 三档画质（`A.setTier`：草密度/草叶投影/阴影尺寸与刷新频率/实例缓冲容量）、`instanceMatrix.updateRange` 增量上传、移动端关闭 `preserveDrawingBuffer`。
- 回归：`three_anim_regression.mjs` 22/22、`three_bg_regression.mjs` 8/8、`char_switch_regression.mjs` 5/5。详见 `docs/CHARACTER_QA.md` 第 13–16 节。

## v1.1（2026-12-22）：模型归一化 + 动画 + 角色选择界面

- 新增 Web 工程：`game/`（three.js + Canvas，含 46 关游戏本体与全部场景资产）。
- 新增 Web 优化角色：`game/assets/characters/{minion,bean,runner,monster}.glb`
  - 统一身高 1.0 单位、脚底 y=0、X/Z 居中、正面 +Z；
  - 内嵌 `Idle`（2.4s 循环）与 `Jump`（0.86s）节点级动画；
  - 贴图 4096² → 1024² JPEG；单文件 14.8–16.4 MB。
- 新增卡片预览：`game/assets/characters/cards/*.png`（480×600 透明背景）。
- 角色选择界面：点击卡片切换角色，主影棚同步展示；「跳跃预览」播放跳跃动画；游戏内离地自动 Jump、落地 Idle。
- 校验与引擎导入说明：`docs/CHARACTER_QA.md`、`docs/ENGINE_IMPORT.md`。

启动 Web 工程：`cd game && python -m http.server 8770`，浏览器打开 `http://127.0.0.1:8770/`。

## v1.0：原始 4K 模型资产

生成方式：三视图参考图 → 裁正面单人图 → 腾讯混元 3D（Normal 面数上限 50 万，启用 PBR）→ 四角度旋转核对 → 归档 GLB。每个角色一个独立 3D 任务。

| 编号 | 角色 | 版本 | GLB | 三角面 | 顶点 | 贴图 | UV 面积和 | 水密(按位置) | 文件大小 |
|---|---|---|---|---|---|---|---|---|---|
| 01 | 小黄人（黄色胶囊护目镜男孩） | v1.0 | `01-minion/character.glb` | 500,000 | 299,434 | 3×4096 PBR | 0.5356 | 0 边界边 / 0 非流形 | 53.1 MB |
| 02 | 憨豆先生（动画版卡通原型） | v1.0 | `02-bean/character.glb` | 499,284 | 292,466 | 3×4096 PBR | 0.5554 | 0 / 0 | 44.9 MB |
| 03 | 跑酷冒险者 | v1.0 | `03-runner/character.glb` | 499,780 | 308,655 | 3×4096 PBR | 0.5012 | 0 / 0 | 53.9 MB |
| 04 | 友好外星小怪兽 | v1.0 | `04-monster/character.glb` | 500,000 | 267,255 | 3×4096 PBR | 0.6259 | 0 / 0 | 43.7 MB |

统一规格：单 mesh / 单材质 / 单套 UV（TEXCOORD_0），内嵌 PNG 贴图：BaseColor、Normal、MetallicRoughness。各角色目录内 `VERSION.md` 记录实测指标与已知问题；`_qc/` 为内部质检渲染留档，非交付素材。

## 已知差异（如实记录）
1. 混元 3D 输出为三角面网格，无法保证纯四边面拓扑。
2. 贴图为 3 张 PBR（BaseColor / Normal / MetallicRoughness），没有独立 AO 与 Metallic 贴图。
3. 原始 GLB 无骨骼无动画；v1.1 新增的是**根节点级** Idle/Jump 动画，不是骨骼动画。
4. UV 为自动展开图集（碎岛较多），不重叠但不利于手工二次绘制。
5. 01 小黄人背面有一处手形凸起伪影（用户指定沿用第一版，未重生成）。
