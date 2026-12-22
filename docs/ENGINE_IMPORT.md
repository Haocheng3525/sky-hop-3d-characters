# 引擎导入说明

本仓库同时包含：四角色 4K 原始 GLB（`01-minion/` 等）、Web 工程（`game/`）、Web 优化 GLB 与卡片图（`game/assets/characters/`）。

## Web / three.js（当前工程）
- 用本地 HTTP 服务打开 `game/index.html`（GLB 需通过 HTTP 加载，不能直接双击 `file://`）：
  `cd game && python -m http.server 8770`
- `game/assets/three-app.js` 从 `assets/characters/*.glb` 加载四个角色，使用内嵌 `Idle` / `Jump` 动画。
- 角色选择界面：点击底部四张卡片切换角色；「跳跃预览」播放 Jump；游戏内离地自动播放 Jump，落地恢复 Idle。

## Godot（4.x）
- 直接将 `game/assets/characters/*.glb` 复制进项目文件夹（例如 `res://characters/`），Godot 会自动导入为 `PackedScene` 与 `AnimationPlayer`。
- 角色根节点为 `CharacterRoot`，子节点为 `node_0`；动画名 `Idle`、`Jump`。
- 建议导入后把根节点的 Scale 归一化到场景身高，正面朝 +Z；如使用 Godot 的 -Z 前向约定，可把根节点绕 Y 轴旋转 180°。
- 贴图为 1024² JPEG，Godot 默认按 sRGB 导入；Normal 图需在导入 dock 中把「纹理模式」设为 Normal Map（或保持 glTF 自动导入）。

## Unity
- 先安装 **glTFast**（Unity Package Manager → Add package from git URL，或使用 Asset Store 包），再把 `*.glb` 拖入 `Assets/Characters/`。
- glTFast 生成 prefab 后，AnimationClip `Idle` / `Jump` 位于子物体 `CharacterRoot` 的 Animator 中；若使用自带 Animator，请建立 bool `Grounded` 控制两层动画切换。
- 材质使用 URP/Lit（glTFast 默认转换）；BaseColor、Normal、MetallicRoughness 三张贴图应自动绑定。若 metallic/roughness 表现异常，检查 `MetallicRoughness` 贴图的 G/R 通道映射。
- 1 单位 = 1 米；角色身高 1.0，脚底在原点，正面 +Z。

## 已知边界
- 原始混元 3D 模型为三角面静态网格，无骨骼蒙皮；本次动画为根节点级 Idle/Jump（呼吸、摇摆、挤压拉伸），不是骨骼动画。
- 01 小黄人背面保留用户指定的第一版手形凸起伪影；已在 `01-minion/VERSION.md` 登记。
