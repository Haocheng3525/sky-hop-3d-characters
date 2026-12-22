# 3D 垂直切片启动与实现说明 —《拾星跃迁 · 3D 垂直切片》

| 交接字段 | 内容 |
| --- | --- |
| 任务编号 | SH-10 |
| 责任角色 | 开发工程师（member-5） |
| 输入来源 | 主理人 D-07 分阶段裁决与 SH-10 任务单；`sky-hop/docs/02-numeric-framework.md`（SH-02 CONFIG 终值）；`sky-hop/index.html` CORE 段（SH-04 物理实现）；`sky-hop-3d/docs/01-levels-46.json`（SH-07，46 关量产数据）；`sky-hop-3d/docs/07-level-expansion.md`（SH-07）；`sky-hop-3d/docs/08-art-guide-3d.md`（SH-08 相机/光照/色板/细节规格）；`sky-hop-3d/docs/09-numeric-3d.md`（SH-09 物理口径核对） |
| 交付物 | `sky-hop-3d/index.html`、`sky-hop-3d/docs/10-implementation.md`、`sky-hop-3d/tests/selfcheck.mjs`、`sky-hop-3d/tests/render_smoke.mjs` |
| 检查结果 | **通过（Node 语法 / 核心逻辑 / WebGL 桩渲染冒烟均 0 失败项）**；真实浏览器 WebGL 编译与实机交互**未执行**，交测试与发布官验收 |
| 下一责任人 | 测试与发布官 |

---

## 一、启动方法

- 直接**双击** `C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/index.html`，用支持 WebGL 1.0 的现代浏览器打开即可游玩。
- 单文件 HTML + **原生 WebGL1**（内嵌 GLSL ES 1.00 shader 字符串），**无 three.js / CDN / 外链图片字体音频**，所有几何、天空、光照、音效均程序化生成。
- 逻辑画布 960×540，按容器等比缩放并适配 `devicePixelRatio`（上限 2），单一等比 scale + letterbox，不做各向异性拉伸（SH-09 §1.3 第 2 条）。
- **WebGL 不可用时**显示中文降级提示「当前浏览器不支持 WebGL，无法运行《拾星跃迁 · 3D 垂直切片》」，不标通过（已用 WebGL 不可用桩验证 `fallback.style.display=flex`）。

## 二、操作说明

| 操作 | 键盘 | 触屏虚拟按键 |
| --- | --- | --- |
| 左 / 右移动 | ←/→ 或 A/D | 左下「←」「→」 |
| 跳跃（松开做短跳） | 空格 / W / ↑ | 右下「跳」 |
| 暂停 / 继续 | P / Esc | 暂停面板「继续」 |
| 重开本关 | R | 失败/暂停/过关面板按钮 |
| 确认 | Enter | 面板主按钮 |
| 静音 | M | 右上角「音/静」 |

- 按住跳跃得满跳（120px / 192px），上升中松开 `vy *= 0.5` 做 30px 短跳；coyote 0.10s / buffer 0.12s。
- `blur` 与 `document.visibilitychange(hidden)` 自动暂停、清空按键集合、停止计时。
- DOM 层中文 HUD 与开始/暂停/过关/失败/通关覆盖界面；逐关 hint 开场 2.5s 内淡出、重开重新显示。
- 可选 WebAudio 程序化合成音效 + 静音开关，无声卡时静默降级。

## 三、关键假设与口径

1. **X-Y 仍是唯一游戏逻辑平面**：`CORE` 段与 `sky-hop/index.html`（SH-04）逐字一致，CONFIG 全部采用 SH-02 §2.1 终值；`vx=240 / g=1500 / v0=600 / cut=0.5 / coyote=0.10 / buffer=0.12 / maxFall=900 / fixedDt=1/60 / maxFrameDt=0.05`；扫掠星拾取 ≤16；尖刺命中盒 `[3,4,3,0]`；终点杆底锚点 40×82；星 100 / 过关 200 / 时间奖励 `clamp(round((par-T)*10),0,300)`；固定步长累加器（最多 3 子步）、速度 Verlet 积分。**3D 化未改任何判定数值**。
2. **坐标变换**：按 SH-08 §1.1 用 `(x, 540-y, z)` 投射到 3D 世界；玩法层 `z=0`，远景 `z<0`，前景粒子 `z>0`；Z 只负责遮挡与视差，不引入 raycast 或 Z 轴碰撞。
3. **相机 / 光照 / 色板**：SH-08 已落盘，故优先按其执行——38° 透视、near/far 100/2600、eye `(610,460,740)`、lookAt `(480,270,0)`、微跟随 ±8px 指数平滑（不改判读）；方向光 `normalize([0.45,0.72,0.55])` 暖色 `#FFE2A8`、环境光 `#6E4672`×0.45、光强 0.85、线性雾 850/1650 `#F2B87A`、rim-darkening 描边感、基色 +10% 明度预提；色板沿用 SH-03 `PAL`。
4. **关卡数据来源**：`sky-hop-3d/docs/01-levels-46.json` 在实现期间落盘（SH-07，46 关，固定种子可复现），故按 SH-10 指令**改为从其 `levels` 数组取前 4 关（第 1 章）内嵌**，而非 `sky-hop/docs/01-levels.json` 的旧 4 关；已在自检中严格比对 `LEVELS === levels[0..3]`。`levelParSeconds` 仍为 CONFIG 的 4 项 `[20,30,40,50]`，与切片 4 关一一对应。
5. **moving 平台**：正弦 `base + amp·sin(2π·speed·t)`，t 为本关累计游玩秒、重开重置；站立时逐帧叠加平台 dx/dy 防滑落；起跳瞬间 `vx = dir*240`，不继承平台瞬时速度。
6. **glInit/boot 时机**：所有 `const/let`、shader 源码、函数与事件监听声明完毕后，才在脚本末尾执行 `if(!gl){fallback} else {glInit();boot();}`，避免 TDZ 启动崩溃。

## 四、实现内容对应清单

- **手写 WebGL1 渲染层**：自写 `mat4`（perspective / lookAt / translate / scale / rotateX/Y/Z / multiply）与几何生成器：立方体、上宽下窄梯形体、四/六棱锥、低多边形球、五角星棱柱、山脊多边形、全屏渐变 quad；2 个 shader program（天空全屏渐变 + lambert/雾/rim 网格）。
- **背景**：5 段黄昏天空渐变 + 太阳辉光（天空 shader 内）、3 层视差远山（含视差系数 0.02/0.045/0.070）、雾霭带、3 组几何云漂移、背景小浮岛、太阳几何补光；Z 分层按 SH-08 §1.4。
- **角色**：多几何体拼斗篷小人——兜帽球 + 受光弧 + 脸部开口 + 眼点、梯形身体、围巾、3 段斗篷飘片、双靴；待机呼吸、跑动 8Hz 步态、跳跃姿态、着陆挤压四态；`facing` 用 `scale(-1,1,1)` 翻转一套代码（未启用面剔除，无 Q4 剔除问题）。
- **玩法元素**：浮空岛（草皮顶面/高光条/垂坠/泥土梯形/受光阴影块/嵌入圆石/底部岩锥）、棱锥尖刺（2 枚 18×22 并排，D-05 居中摆位）、金色多面体星星（自转 + 光晕 + 收集淡出）、木箱、红旗（杆 + 顶球 + 3 段正弦飘动燕尾旗，动态 VBO）、三类粒子（着陆灰尘/收集闪光/失败碎片）。
- **界面与可用性**：DOM HUD（关卡/星数/用时/总分，无硬编码 4/25）、逐关 hint、5 类覆盖界面、触屏虚拟按键（`touch-action:none` + pointerdown/up）、自动暂停、静音开关、Canvas/WebGL 降级提示。

## 五、自检记录（真实执行输出，Node v22.23.4，工作目录 sky-hop-3d）

### 1. 全脚本语法 `node --check`（退出码 0）

命令：
```
node -e 'const fs=require("fs"),os=require("os"),path=require("path");
const s=fs.readFileSync("index.html","utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
fs.writeFileSync(path.join(os.tmpdir(),"sh10_fullscript.js"),s);console.log("script length="+s.length);'
node --check <temp>/sh10_fullscript.js
```
输出：`script length=42411`，`NODE_CHECK_EXIT=0`（修复 drawSky 并去重后重跑）。

### 2. 核心逻辑自检 `node tests/selfcheck.mjs`（退出码 0）

```
[OK] CORE 段 new Function 语法校验通过
[OK] CONFIG 终值与 SH-02 §2.1 一致
[OK] 内嵌 LEVELS === docs/01-levels-46.json levels[0..3]（第1章 4 关 / 源 46 关）
[OK] 4 关 spawn 脚底均落在 P0 实心顶面（y=460），平台厚度≥16px
[OK] 起跳最大高度 = 120.000 px（预期 ≈120px）
[OK] 完整跳跃跨度 = 192.000 px（预期 ≈192px，飞行 47 步）
[OK] 扫掠拾取/尖刺 [3,4,3,0]=12×18/终点 40×82 口径一致

自检合计失败项: 0
```
脚本从 `index.html` 抽取 `// === CORE START ===` 到 `// === CORE END ===` 的同一套核心函数在 Node 中执行，未另写物理。

### 3. WebGL/DOM 桩渲染冒烟 `node tests/render_smoke.mjs`（退出码 0）

```
[OK] 开始界面首帧 WebGL 渲染 + DOM UI 无异常
[OK] 游玩中 12 帧渲染无异常（含平台/刺/星/旗/角色/粒子/背景）
[OK] 暂停/失败/过关/通关 4 类覆盖界面渲染无异常

渲染冒烟合计失败项: 0
```
该冒烟**实际发现并修复了一处阻断级启动 TDZ**：顶层 `else { glInit(); }` 在 `const VS_MESH/FS_MESH` 等声明前调用，抛 `ReferenceError: Cannot access 'VS_MESH' before initialization`；已改为脚本末尾统一启动（与 SH-04 同类修复一致）。

### 4. WebGL 不可用降级分支（退出码 0）

命令：`node -e '...'`（getContext 返回 null 执行完整 script）
```
[OK] WebGL 不可用时无异常，fallback display=flex
[OK] 中文降级文案长度=true
```

### 5. 主理人 CDP 探测发现的 drawSky 阻断异常修复（退出码 0）

- **真实证据**：Edge 159 headless + CDP（`--headless=new --remote-debugging-port=9511 --disable-gpu`）打开 `file:///.../sky-hop-3d/index.html`，`Runtime.exceptionThrown` 每帧抛 `TypeError: Failed to execute 'uniform3fv' on 'WebGLRenderingContext': The provided value cannot be converted to a sequence. at drawSky (index.html:652:27)`，渲染中断。
- **根因**：`PAL.sky` 是 HEX 字符串数组；`rgb()` 首行 `if (Array.isArray(hex)) return hex;` 对数组原样返回，故 `C.sky` 仍是字符串数组，`C.sky[i]` 为 HEX 字符串，传给需要 `vec3` 的 `uniform3fv` 即抛错；`locMesh.ambientColor` 用 `C.sky[1]` 同样受影响。
- **最小修复**：保持 `PAL`、`rgb()` 与全部渲染/物理逻辑不变，仅在 `const C = {}...` 之后新增一行 `C.sky = PAL.sky.map(rgb);`（含一行说明注释，现位于 index.html 第 595-596 行）。`locSky.c[i]`、`locMesh.ambientColor`、`gl.clearColor`、`C.sunGlow` 现均为合法数值 vec3。
- **并发去重**：修复期间有成员并发落了同一行修复，形成两行重复赋值；已合并为单行（保留一行说明注释），去重后重跑全部自检与探测仍全通过。

命令：`node tests/_webgl_probe.mjs --disable-gpu`，退出码 0，真实输出：
```
EXTRA_ARGS: ["--disable-gpu"]
PROBE: {"glType":"object","glNull":false,"fallback":"","canvasW":1256,"canvasH":706,"screen":"start","levels":4,"hLevel":"1/4","webglVendor":"WebGL 1.0 (OpenGL ES 2.0 Chromium) | WebKit WebGL"}
EXCEPTIONS: []
EDGE_STDERR_TAIL: ...（Chromium task_manager 常规 stderr，与本作无关）
```
`EXCEPTIONS: []`、`glNull:false`、`fallback:""` 均满足验收要求；`glInit()` 内 shader 编译/链接失败会显式抛错，探测 1.5s 内无异常，说明真实 Edge 中 WebGL1 上下文、GLSL ES 1.00 编译链接与首帧渲染路径未抛错（SH-08 Q1 得到实机初步确认）。

### 6. 未执行项（如实记录）

- **已执行**：真实 Edge 159 + CDP 启动探测（见第 5 节），确认启动无异常、WebGL1 可用、fallback 未显示。
- **未执行**：CDP 键鼠/触屏实机交互与完整四关链路、帧率实测（draw call / 顶点数 / 低端集显）、真人 3D 手感与相机倾角判读（SH-08 Q2）、半透明排序 Q5、音频输出核验。交由测试与发布官实机验收，不预先宣称通过。

## 六、未覆盖功能与技术债清单

| # | 项 | 类型 | 说明与建议 |
| --- | --- | --- | --- |
| T1 | 46 关全量整合 | 本轮边界（D-07 分阶段） | 仅内嵌第 1 章 4 关；`01-levels-46.json` 全 46 关、`07-level-expansion.md` 量产模板待交接后整合；`levelParSeconds` 需按 SH-09 §2.2 扩为 46 项 |
| T2 | 真实 WebGL 编译/实机验收 | 部分已核 | CDP 启动探测已确认 WebGL1 上下文与 shader 编译链接路径无异常；相机倾角 Q2、半透明排序 Q5、帧率 Q6、交互链路仍由测试官核验；若 Q2 失败按 SH-08 降级 6°/8° 或正交 |
| T3 | SH-08 与 SH-09 相机口径张力 | 待核 | SH-08 §1.2 给 10°/14° 斜俯视初值，SH-09 §1.3 第 1 条建议光轴垂直于 z=0 平面以消除投影非均匀缩放；切片按「SH-08 优先」用斜俯视初值，列为 Q2 实机核验项，必要时切垂直/正交 |
| T4 | 尖刺矩形-三角几何差 | 已知风险 | 沿用 SH-02 `[3,4,3,0]` 矩形内收 12×18；若试玩出现「看着没碰到却死」，改内收三角判定 |
| T5 | 面明暗系数 / 顶点色烘焙 | 未完全对齐 SH-08 | 现为 flat shading + rim-darkening，未烘焙 §3.1 的朝上×1.12 / 侧面×0.85 / 底面×0.62 / 背光×0.90 顶点色；视觉细节待实机对比后补 |
| T6 | 主角 inverted hull 描边（SH-08 §3.3 应做档） | 可砍档未做 | 现用 0 draw call 的 rim-darkening 主方案；如需主角更"立得住"再补 +2 draw call |
| T7 | 粒子用 `gl.POINTS` + 加色混合 | 未做 | 现复用小立方体/球 + alpha 混合，避免新增 program；SH-08 §2 第 5 条可选增强 |
| T8 | 单一 program 贯穿全作 | 部分偏离 | 现为 2 个 program（天空 quad + 网格），因天空为 clip-space 渐变；无每帧 program 抖动 |
| T9 | 每帧全量重绘静态背景 | 技术债（低） | 静态几何已上传静态 VBO，但每帧重绘；若实测掉帧再加离屏/批次合并 |
| T10 | 无存档 / 排行榜 / 关卡编辑器 | 边界内不含 | 按 SH-00 明确不含 |

## 七、待核事项

1. SH-08 Q1/Q2/Q5/Q6：真实 WebGL1 GLSL 编译、38°+10°/14° 倾角对平台判读与视觉-判定偏差、半透明层排序、draw call 与帧率。
2. SH-09 §1.3 五条缓解项的实机符合性（尤其第 1 条光轴垂直与第 4 条顶面可站立边投影等于 `plat.y`）。
3. 46 关整合时 `levelParSeconds` 扩展、HUD 分母 46、逐关星数与 SH-09 §1.4 时间奖励触顶效应的主理人裁决。
4. 触屏虚拟按键在手机浏览器多点触控与响应延迟；失焦暂停与重开相位重置。
5. D-05 尖刺居中摆位 `(x+1,y-2)/(x+21,y-2)`、命中盒 12×18 在 3D 投影下的可读性。

## 八、交接信息

- 任务编号：SH-10；责任角色：开发工程师（member-5）
- 交付物绝对路径：
  - `C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/index.html`（sha256 `4650ab15419416d29c965410512edede97cadc03565cc19081ccf7f630ac54a1`，mtime 2026-12-18 13:00:14 +0800，48392 bytes）
  - `C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/docs/10-implementation.md`
  - `C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/tests/selfcheck.mjs`
  - `C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/tests/render_smoke.mjs`
- 检查结果：通过（Node 自检与 WebGL 桩冒烟 0 失败项；真实浏览器实机未执行）
- 自检命令与退出码：`node --check <temp>/sh10_fullscript.js` → 0；`node tests/selfcheck.mjs` → 0；`node tests/render_smoke.mjs` → 0；`node tests/_webgl_probe.mjs --disable-gpu` → 0（`EXCEPTIONS: []`）；WebGL 降级分支桩 → 0
- 未修改 `sky-hop/` 既有任何文件
- 下一责任人：测试与发布官
