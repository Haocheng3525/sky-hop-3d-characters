# 引擎导入说明

本仓库同时包含：四角色 4K 原始 GLB（`01-minion/` 等）、Web 工程（`game/`）、Web 优化 GLB 与卡片图（`game/assets/characters/`）、Unity 就绪 Animator 配置（`engine/unity/`）、双引擎实测报告（`docs/engine-qa/`）。

## 实测环境（2026-12-22 已在本机完成导入验证）
- **Godot 4.8-stable**（`4.8.stable.official.6b1d9928d`）：headless 导入 + GDScript 动画求值实测，4/4 通过。
- **Unity 2022.3.62f3c1 LTS** + **glTFast 6.9.1**（`com.unity.cloud.gltfast`）：batchmode 导入 + Editor 脚本实测，4/4 通过。

实测结果（两引擎一致）：
| 角色 | 包围盒 (X×Y×Z) | 脚底 Y | 材质 | 贴图 | 动画 |
|---|---|---|---|---|---|
| minion | 0.923×1.000×0.399 | 0.000 | 1 | 3×1024² | Idle 2.40s / Jump 0.86s |
| bean | 0.745×1.000×0.400 | 0.000 | 1 | 3×1024² | Idle 2.40s / Jump 0.86s |
| runner | 0.820×1.000×0.193 | 0.000 | 1 | 3×1024² | Idle 2.40s / Jump 0.86s |
| monster | 0.889×1.000×0.481 | 0.000 | 1 | 3×1024² | Idle 2.40s / Jump 0.86s |

### 引擎验证中发现并修复的动画基准问题
初版 Web GLB 的动画 `translation` / `scale` 轨道写了相对增量（从 0 和 1 开始），而 `CharacterRoot` 的静态变换带有归一化基准（scale ≈ 0.86，translation 用于居中落地）。播放动画时覆盖了基准变换，导致角色高度从 1.0 膨胀到 1.13~1.35。已在 `_make_web_glb.py` 中让动画轨道叠加基准值并重生成四个 GLB；Godot 复测后 `Idle@0` / `Jump@0` 高度均为 1.000、脚底 0.000，`Idle@0.3` 约 1.013（呼吸），`Jump@0.3` 约 1.16（跳跃伸展）。

## Web / three.js（当前工程）
- 用本地 HTTP 服务打开 `game/index.html`（GLB 需通过 HTTP 加载，不能直接双击 `file://`）：
  `cd game && python -m http.server 8770`
- `game/assets/three-app.js` 从 `assets/characters/*.glb` 加载四个角色，使用内嵌 `Idle` / `Jump` 动画。
- 角色选择界面：点击底部四张卡片切换角色；「跳跃预览」播放 Jump；游戏内离地自动播放 Jump，落地恢复 Idle。

## Godot（4.x，4.8 实测通过）
- 直接将 `game/assets/characters/*.glb` 复制进项目文件夹（例如 `res://characters/`），Godot 自动导入为 `PackedScene` + `AnimationPlayer` + 3 张 `.ctex` 贴图（BaseColor / Metallic-Roughness / Normal）。
- 层级：`CharacterRoot` → `node_0`（单 MeshInstance3D，`Material.001`）；动画库含 `Idle` / `Jump`，直接 `AnimationPlayer.play("Idle")` 即可。
- 角色已统一身高 1.0、脚底 y=0、X/Z 居中、正面 +Z；如采用 Godot 的 -Z 前向约定，可将根节点绕 Y 轴旋转 180°。
- Normal 图由 glTF 导入器自动识别，无需手动改纹理模式。

## Unity（2022.3 LTS + glTFast 6.9.1，实测通过）
- Package Manager 添加 `"com.unity.cloud.gltfast": "6.9.1"`（或 Unity Registry 安装 glTFast 6.x），再把 `game/assets/characters/*.glb` 拖入 `Assets/Characters/`。
- glTFast 自动生成：prefab（顶层节点带 `Animator`）、`AnimationClip` `Idle` / `Jump`、`Material.001`（shader `glTF/PbrMetallicRoughness`）、3 张 1024² 贴图，动画曲线绑定在 `CharacterRoot` 的 TRS 上。
- **注意**：glTFast 生成的 Animator 默认没有 Controller，直接拖入场景不会自动播放动画。仓库 `engine/unity/` 提供了现成方案：
  - `Editor/SetupAnimatorControllers.cs`：一键为四个角色生成 `Idle`(默认) / `Jump` 的 AnimatorController，带 bool 参数 `Grounded`（`!Grounded` → Jump，`Grounded` → Idle，过渡 0.08s），并保存就绪 prefab。
  - `Assets/Characters/Ready/*.controller` 与 `*.prefab`：已生成好的四套控制器与 prefab，可直接复制到 Unity 工程使用。
- 1 单位 = 1 米；角色身高 1.0，脚底在原点，正面 +Z。

## 角色切换测试场景（已做实并实测通过）

两个引擎各提供一套可直接运行的 CharacterShowcase 场景，功能一致：`1/2/3/4` 切换四角色、空格跳跃、`A/D` 左右移动，UI 按钮也可点击切换/跳跃；状态机为「落地 Idle / 离地 Jump」。自动化验证结果见 `docs/engine-qa/godot_scenario_report.json`（PASS=true）与 `unity_scenario_report.json`（PASS=true）。

### Godot
- 把 `engine/godot/showcase.gd` 与 `showcase.tscn` 连同 `characters/*.glb` 放进项目，打开 `showcase.tscn` 运行即玩。
- `showcase.gd` 暴露 `select_character(i)` / `trigger_jump()` / `set_move(dir)` / `step(delta)` / `get_status()`，便于自动化测试；`scenario_test.gd` 即四角色切换 + 跳跃落地验证脚本。

### Unity
- 把 `engine/unity/Assets/` 整个目录拷入 Unity 工程的 `Assets/`（含 `CharacterSwitcher.cs`、`Editor/`、`Characters/Ready/`、`Scenes/CharacterShowcase.unity`），并把 `game/assets/characters/*.glb` 放入 `Assets/Characters/`。
- 依次执行菜单脚本 `SetupAnimatorControllers.Run` → `BuildShowcaseScene.Run`（构建场景）→ 打开 `Assets/Scenes/CharacterShowcase.unity` 运行即玩；`VerifyScenario.Run` 为自动化验证脚本。
- `CharacterSwitcher` 同样暴露 `SelectCharacter(i)` / `TriggerJump()` / `SetMove(dir)` / `Step(dt)` / `GetState()`。

## 已知边界
- 原始混元 3D 模型为三角面静态网格，无骨骼蒙皮；本次动画为 `CharacterRoot` 节点级 Idle/Jump（呼吸、摇摆、挤压拉伸），不是骨骼动画。
- 01 小黄人背面保留用户指定的第一版手形凸起伪影；已在 `01-minion/VERSION.md` 登记。
- 本机 Unity 为中国区可用的 2022.3.62f3c1 LTS（Unity 6 安装包在国际站被地理重定向至缺文件的中国镜像）；glTFast 6.9.1 兼容 2022.3 及以上。
