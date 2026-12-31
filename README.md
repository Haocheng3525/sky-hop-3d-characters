# sky-hop-3d 角色资产与集成工程

## v2.5（2026-12-31）：角色展示改为大圈单向轮转（换人 = 上一任向左移一格到后方）

用户澄清：「不是来回移动而是围着那个大圈转，展示完第一个英雄马上到下一个英雄，到下一个英雄展示时前面那个英雄就自动往左边移一格在后面」。

- **7 席大圈轮转**：`carouselStep(t)` 每 0.70s 在最后 0.18 段（≈0.13s）平滑前进 1 格（0→6，最后一位保持到 12.0s），与名牌切换严格同步；`castSlot(i,t,s)` 令 `ang=(w-s)*2π/7`，`x=sin(ang)*3.5, z=cos(ang)*2.35`，`fk=outCubic(sat((cos(ang)-0.62)/0.38))`。换人时 `s+1`，上一任 `ang→-2π/7`：**自动向左移一格、落到新主角后方**，下一位从右前方转入台前；奇数 7 等分使 180° 正后方永远没有席位，自然留空档。
- **全员 100% 不透明**：主次由台前位置、尺寸、追光柱、脚下光环与深色衬影区分；`drawCastOverlay2D` / `drawCast2D` 均按 `z` 从远到近排序绘制；`drawCast2D` 同步使用 `castSlot` 大圈映射。
- **诊断与验证**：`SkyIntro.diag()` 新增 `hero`（最靠前角色下标）与 `rot`（已转格数）；I8 增补「9.3s→10.0s `rot` 前进 1 格且 `hero` 切换」断言。**12/12 PASS**（`charsOn=7, chars2D=7, minAlpha=1, backGap>1.2, px.n=7`，0 异常）；桌面连拍 `intro_{2a,2step1,2step2,2step3,2b,2c,2d}_cast` 目视核对：01 怪兽伙伴 → 02 奶龙 → 03 超人强 → 04 憨豆先生，每换一人上一任向左移一格到后方。

## v2.4（2026-12-31）：角色展示语义校准——聚光者正后方空档，其余 6 位转圈来回巡游

用户澄清：「后面空挡是展示的人物后面空挡，其他人物都是转圈来回展示的」。即不是把其他人物藏起来，而是**台前聚光者背后留空**、其余角色沿舞台左右弧线转圈来回展示。

- **巡游轨道 `castOrbitPos(i,t)`**：按点名序 `w` 左右对称分配（`side=±1, rank=0..3`），`ph=t*1.55+w*1.35`，`u=max(0.42, 0.44+rank*0.22+0.10*sin(ph))`，`x=side*u*3.6, z=1.15-u*2.7+0.34*cos(ph)` —— 6 位各自的**小椭圆来回转圈**，`|x|≥1.5` 保证聚光者正后方（`x≈0, z<0`）始终为空档。
- **台前聚光**：`castFocusW` 仍是 0→1→0（前 6 位在下一位开始前回位），聚光者从巡游位置平滑迈到 `(x=0, z=1.18, 1.08×)`；其余 6 位沿弧线持续巡游。
- **全员 100% 不透明**：取消 v2.2 的 0.42 压暗，也取消 v2.3 的「隐藏非聚光者」；主次靠台前位置、尺寸、追光柱、脚下光环与深色衬影区分，`drawCastOverlay2D` 按 `z` 从远到近排序绘制。
- **诊断与验证**：`SkyIntro.diag()` 新增 `backGap`（后台角色 `|x|` 最小值）与 `minAlpha`；`tests/intro_check.mjs` I8 升级为 `charsOn=7, chars2D=7, minAlpha>0.99, backGap>1.2, px.n=7`（9.3s 点名段）与 19.15s 定版 7 人，`texBroken=false, errs=[]`。**12/12 PASS**；桌面 `intro_2a/2b/2c/2d_cast` 与手机 `m_intro_*` 目视核对：台前大号聚光、左右巡回换位、正后方空档、无半透明重影。

## v2.3（2026-12-31）：开机影片角色展示修正——点名段一次只亮一人、100% 不透明、背后留空档

用户反馈：「前面的人物怎么说半透明的啊，后面的怎么是不透明的，而且明明这个人物都在前面展示了，后面怎么说别的人物，不应该是说空挡吗」。

- **S2 点名段改为「一人独台」**：`CAST_ORDER=[3,2,4,1,5,0,6]` 每 0.70s 切换一位；`castFocusW` 改为 `outCubic(fw/0.16) × (1-inCubic((fw-0.58)/0.12))`（前 6 位在下一位开始前恰好淡出、最后一位持续到 12.0s），**任何时刻台上最多 1 位**；其余 6 个弧线席位只留微弱光环（空档），不再出现背景人物或前后重复。删除 v2.2 的 11.22s 全员点亮收束段，七人齐聚统一放在 S4 定版 V 形群像。
- **全不透明 + 实心衬影**：所有立绘 `alpha = pop`（点名者/定版全员均 100% 不透明），取消 0.42 压暗；`drawCastOverlay2D` / `drawCast2D` 给立绘加深色投影衬底（rgba(0,0,0,.78), blur 13, offsetY 2），浅色/白色角色（波比）在深空舞台上不再显得发虚半透明；追光柱与脚下光环亮度同步提高。
- **纯 2D 回退同步**：`drawCast2D` 同步改为单人不透明 + 空档席位细环；`drawCastNameBlock` 去掉全员分支，最后一位（07 猪猪侠）停留到 12.0s 不淡出。
- **v2.2b 角色显示根治沿用**：七位立绘一律不上传 WebGL 贴图，统一按 3D 投影位置由 2D 叠加绘制，file:// / 移动端 GPU 贴图失败等环境人物仍 100% 显示。
- **验证**：`tests/intro_check.mjs` **12/12 PASS**（I8 升级为双时刻断言：9.3s 点名段 `charsOn=1, chars2D=1, px.n=1`；19.15s 定版 `charsOn=7, chars2D=7, px.n=7`，`texBroken=false, errs=[]`；新增 `intro_file_finale.png`）。桌面 `intro_2a/2b/2d_cast` 与手机 `m_intro_2b_cast / m_intro_4_finale` 目视核对：前台仅一人且实心、背后空档、定版七人齐聚。

## v2.2（2026-12-30）：开机影片改版——只留开场隧道，其余镜头全部重做（S1 抵达 / S2 追光点名 / S3 全息卡牌 / S4 V 形群像）

用户三连反馈：先「视频做的太垃圾了…人物展示都不显示了」→「拾星跃迁四个字做的好看点用花样字体」→「保留开头那个，把其他的换掉都，重新改版做」→「字体那个画面也去掉，只留开场隧道」。最终采用方案：**保留 S0 星跃隧道与原创配乐**；**整段删除「拾星跃迁」大标题揭幕镜头**（S1 改名为「跃迁抵达」桥段）；S2/S3/S4 全部重新设计；定版保留小号烫金 logo 作收尾落款。

- **本地 file:// 人物不显示（真 bug，已修）**：双击 `index.html` 时 Chromium 禁止把本地图片上传为 WebGL 纹理（`texSubImage2D` SecurityError，7 条报错），七张立绘贴图全失败。修复：`IS_FILE = location.protocol === 'file:'`；file:// 下不建 `THREE.Texture`，把角色标记为 `use2D`，由 2D 叠加层 `drawCastOverlay2D` 用 `projectGL` 把 3D 脚底/头顶投回 960×540 后按投影位置画立绘（含缩放、倾角、压暗系数）；`renderer.render` 包 try/catch，任何环境上传失败都自动降级并只告警一次。`SkyIntro.diag()` 暴露 `{gl,texBroken,isFile,chars2D,chars3D,charsOn,font}`。对比图 `tests/evidence/intro_file_cast_before_v21.png` → `intro_file_cast.png`。
- **内嵌字体（Noto Serif SC 子集，SIL OFL 1.1，`assets/intro-fonts.js`）**：三档 —— `SkyTitle`（900，仅「拾星跃迁」4 字，1.7KB，只用于定版落款）、`SkyDisplay`（900，68 字，14.2KB：角色名/玩法名/徽章/大字号/数字/·）、`SkySerif`（600，259 字，42.7KB：字幕/动词/说明/ASCII）。新增 `tools/fetch_intro_fonts.py` 可一键重取子集（Google Fonts `css2?text=` → woff2 → data URI）；未就绪自动回退系统宋体族。烫金标题 `drawLogo`（金箔 8 段渐变 + 5 层立体厚度 + 外发光 + 2.6s 扫光 + 星芒）沿用，只在定版出现。
- **节奏（总长 19.8s 不变，配乐谱面不变）**：S0 隧道 0–3.0 / S1 跃迁抵达 3.0–6.0 / S2 追光点名 6.0–12.0 / S3 卡牌轮播 12.0–16.8（6×0.8s）/ S4 定版 16.8–19.8。
- **S1 跃迁抵达（原大标题镜头删除）**：3D 隧道虚拟时间减速冲出 → 星门环扩张掠过镜头 → 行星地平线自下升起 + 10 束背光；2D 叠出隧道白金闪光、向外速度残影，字幕「跃 迁 完 成」+ 大号衬线「星海就在脚下」。无标题字屏。
- **S2 七位跃迁者 · 追光点名**：3D 弧线站位（中间靠前、两翼后退，`x=(i-3)*1.34, z=-0.17(i-3)²`）+ 光环落位/追光柱；`CAST_ORDER=[3,2,4,1,5,0,6]` 每 0.70s 一束追光，聚焦者迈向台前（x→0, z→1.18, 1.08×）、其余压暗到 0.42；底部**大号 `SkyDisplay` 角色名**（60px + 角色色辉光/下划线 + 左侧序号 + 右侧 `LEAPER / 07` + 7 格进度条），11.2s 后全员点亮（追光全开、镜头后拉）并收束为「七位跃迁者」+「每位跃迁者都有专属待机 · 奔跑 · 跳跃动作」。彻底去掉 v2.1 的 2D 胶囊名牌列队。
- **S3 六大玩法 · 全息卡牌轮播**：删除全部 2D 卡通小人小剧场（`miniClassic/miniRace/miniEscape/miniPurge/miniPuzzle/miniSurvival` 等约 420 行）；新增 `modeCardCanvas(k)`（560×784 卡面：深空渐变+主题色泛光+全息网格星点、圆角描边/金线/四角角标、大号序号、徽章胶囊、六枚矢量主题图标 `modeIcon`（星旗/秒表/日食逃逸/尖角怪/三符文/星核护环）、92px 玩法名+暗描边、动词、6 格卡内进度条）并以其作 `THREE.CanvasTexture` 挂到 6 张 3D 卡片上围成半径 3.3 的圆环（`G3.modeRing`），每 0.8s 用 `outCubic(0.55)` 把下一张转到台前；背面隐藏、邻卡按 `cos^2.4` 淡出，卡后主题色辉光后移到 0.74 半径，底座星环 + 相机轻推；左栏保留衬线序号/徽章/玩法名/动词（`SkyDisplay`）。字体就绪后自动重画卡面纹理。WebGL 不可用或贴图降级时直接 `drawImage(modeCardCanvas(k))` 走 2D 卡牌。
- **S4 定版 · V 形群像 + 星雨**：七人改为 V 形站在行星晨昏线上（中间 z=0.55 / 1.18×，两翼 `x=±(1.22d+0.2), z=-0.26d-0.05`，由中心向两翼依次落位）；新增 36 条斜向流星雨 `drawStarRain`（渐变拖尾 + 闪烁头部）与前景星屑；落款保留烫金 logo（142/90px）+ 标语「星海无垠 · 一跃千里」+ CTA「点击任意处 · 开始拾星」+ 无底框细字信息行（334）；隐藏圆台/追光柱，只留星环与晶体。2D 回退同步实现 V 形立绘与星雨。
- **验证**：`tests/intro_check.mjs` **12/12 PASS**（I2 十帧亮度指纹互异且均 `mean>8, lit>0.03`；I2b 兼容「无头自动播放」分支并每次点击前重取按钮位置（按钮文案 `♪ 开启音乐/♪ 音乐/♪ 已静音` 宽度会变）；I6 手机 `glcss 693×390`；I8 独立实例打开 `file://` 断言 `charsOn=7, chars2D=7, chars3D=0, texBroken=false` + 单帧角色 `drawImage` 7 次 + 0 异常；I7 0 异常）。`_intro_shots.mjs` 新增 `intro_2d_cast`（11.6s 全员点亮）补上之前漏掉的采样点；桌面 21 张 + 手机 `m_intro_*` 已逐张目视核对。
- **证据**：`tests/evidence/intro_{0_tunnel,1_title(抵达),2_cast,2a..2d_cast,3_classic,3_race,3_escape,3_purge,3_puzzle,3_survival,4_finale,4a/4b_finale,file_cast}.png`、`m_intro_{1_title,2b_cast,3_race,4_finale}.png`、`_run_intro_check.log`；旧版 v2.1 代码存档 `tools/legacy/intro_v21.bak.js`。
- **限制/说明**：定版仍带小号烫金「拾星跃迁」落款（如需一并去掉可再改）；内嵌字体只覆盖当前文案用字，改文案请重跑 `tools/fetch_intro_fonts.py`；配乐未真人试听；8 号无头软渲染耗时仅作前后对比；线上链接未重新部署。

## v2.0（2026-12-30）：开机影片升级——放慢到约 20s + 原创配乐 + 3D/2D 混合舞台

用户反馈「视频太快了不要那么快」「给视频加一个好听的音乐」「做高级一点，可以选择 3D 类型也可以 2D 也可以结合一下」。

- **节奏放慢近一倍**（总时长 9.75s → **19.8s**，节奏点全部按 0.75s/0.8s 网格对齐音乐）：
  - 星跃隧道 `0–3.0s`、标题揭幕 `3.0–6.0s`、七位跃迁者 `6.0–12.0s`、六玩法蒙太奇 `12.0–16.8s`（每段 0.47s→0.8s）、定版 `16.8–19.8s`。
  - 标题四字改为 0.2s 间隔 / 0.72s 弹入；星屑爆裂 1.6s；角色依次出场间隔 0.092s→0.42s；角色走场镜头缓推 6s；名称/说明文字延后 0.4s 渐显；六玩法切镜白闪与入场同步放慢。
- **原创配乐（WebAudio 实时合成，零音频文件）**：D 大调主题曲，前段 80BPM、蒙太奇段提速到 100BPM，定版回落到全奏大三和弦：
  - 乐器：铺底 pad（三角波+锯齿波失谐 + 低通包络）、主旋律 lead（三角拨弦 + 锯齿层）、拨弦琶音、FM 钟琴 bell、贝斯（正弦+八度泛音）、底鼓/军鼓/踩镲/吊镲、低频冲击 boom、噪声+滑音 riser；程序化混响脉冲响应 + DynamicsCompressor 母带。
  - 和声进行：`D(add9)`（隧道）→ `D–Bm`（标题主题句）→ `G–D–A–Bm`（七角色逐句上扬）→ `D–A–Bm–G–A–D`（六玩法高潮，100BPM）→ `D`（定版收束）。
  - 播放：按 ac 时钟提前 0.4s 精确调度音符（tick 驱动，非逐帧即时触发）；自动播放被拦截时右下角显示闪烁的「♪ 开启音乐」按钮（点击只解锁音频、不跳过影片），播放中再点可静音/恢复，`M` 键同效。
- **3D + 2D 混合舞台**（新增 `#skyIntroGL` WebGL 层 + 原 `#skyIntroCanvas` 2D 透明叠加层）：
  - three.js（r147，本地 `assets/lib/three.min.js` 提前到 `intro.js` 之前加载）实时 3D：1400 颗 3D 星点 + 220 近景星尘、4 团星云 Sprite、星跃曲速隧道（360 条 3D 光轨 + 光核 + 相机推进）、4 座低模浮空岛（Lambert 光照）、三层金属星环 Torus、七角色立绘平面按弧线站位（billboard + 逐一出场缩放回弹 + 底部色光 + 16 颗漂浮晶体 + 地面光环）；相机按镜头推拉/摇摆。
  - Canvas 2D 叠加层负责：打字机字幕、金色渐变标题/副标/信息条、星屑爆发、七角色名牌（用 `Vector3.project` 跟随 3D 角色脚底投影）、六玩法 2D 蒙太奇（原迷你实机画面，性能重段跳过 GL 渲染）、定版 CTA 与信息胶囊条。
  - 回退：WebGL/THREE 不可用时自动走 v1.9 的纯 2D 路径（`drawX2D`，时长与节奏同步更新）；竖屏手机把 3D 画幅与 2D 画面一起旋转 90°；影片结束/跳过时释放 WebGL 渲染器再交棒主游戏。
- **验证**：`tests/intro_check.mjs` **10/10 PASS**（新增 I2b：点击「♪」按钮后音频上下文运行、配乐音符已排入且不跳过影片，再点静音/恢复；I2 采样改为 3D+2D 合成取帧；I4 自然播完约 20s 自动进开始界面；I6 手机 844×390 画布铺满、跳过/音乐按钮均在视口内）；`char_switch_regression`、`three_bg_regression`、`quality_mobile_check` 等回归复跑 ALL PASS。素材：`tests/evidence/intro_{0_tunnel,1_title,2_cast,2b_cast,3_classic,3_race,3_escape,3_purge,3_puzzle,3_survival,4_finale}.png`、`m_intro_{title,cast,finale}.png`；旧版 2D 影片存档 `tools/legacy/intro_v19.bak.js`。详见 `docs/CHARACTER_QA.md` 第 24 节。

## v1.9（2026-12-27）：启动卡顿/闪屏根治 + 开机宣传影片

- **问题**：`ThreeApp.init` 用 `Promise.all` 同时解析 7 个 10–15MB GLB，主线程长任务 4.25s 级冻帧；旧 `boot()` 在 3D 未就绪时先画 2D 程序化影棚，待 `chars=7` 后把 `#gl3d` 直接 `display:block` 硬切（2D→写实 3D 闪屏）；期间 resize 反复重设画布、画质档位 tier2→tier0 连降又回升。
- **启动治理三件套**：
  1. **角色懒加载**（`assets/three-app.js`）：`A.chars` 预填 `null`，`A.init(canvas,{first})` 只 `await loadChar(first)`；`ready=true` 后由 `setTimeout(1400)` 起按「离当前选中由近到远」`idleGap()` 分片补齐其余 6 个；新增 `loadChar/idleGap/A.ensureChar/A.charReady/A.loadedCount/A.allCharsLoaded`，`renderStudio/renderGame` 对 `null` 角色直接跳过并触发 `ensureChar`。
  2. **渲染门闸 + 淡入**：`scene3DState()` 增加 `A.chars[selectedChar]` 条件；`setLayer3D(c3,on)` 用 `opacity 0→1 (.38s)` 替代硬切；`resize` 合并到单个 rAF 并在处理完后补画一帧。
  3. **画质自适应防抖**：新增 `sceneBusy()`（3D 未就绪或后台仍在加载角色时不降档）；预热 `warm<40 || now-calmSince<2600`；降档后稳 2.5s，升档需稳定 >24s 且 `ema<16.5`；「升档 <9s 又掉帧」则 180s 内锁定该档上限（`ceilScale/ceilTier/ceilUntil`）。
- **实测（无头软渲染）**：3D 就绪时间 ~11.6s → ~5.7s；最长单次长任务 4250ms → 2393ms；不再出现 tier 连降。
- **开机影片 `assets/intro.js`**（新增，纯 Canvas 2D + WebAudio 实时合成，零外部依赖，仅复用 7 张角色 PNG）：
  - 加载于 `index.html` 的 `#stage` 之后，立刻以 `#skyIntro`（`fixed; z-index:99999`）覆盖全屏开播；主游戏 `glInit(); boot()` 推迟到影片结束/跳过，或定版镜头 +0.28s 预启动后，经 `SkyIntro.bindBoot(launchGame)` 交棒；揭幕时叠 `#skyIntro.si-boot` 遮罩「正在点亮星空 + 旋转星环」直到 `ThreeApp.ready && gameReady && chars.some(Boolean)` 连续 3 帧（或 14s 超时）再 0.6s 淡出。
  - 5 镜头（960×540 逻辑坐标系 `sc=min(aw/960,ah/540)` 适配，手机竖屏画面旋转 90°）：S0 `0–1.5s` 星跃隧道（260 粒子拉丝 + 光核 + 打字机字幕）→ S1 `1.5–3.15s` 标题揭幕（金渐变大字 outBack、星环、星屑爆裂、`SKY-HOP`、`46 关 · 6 大玩法 · 7 位跃迁者`）→ S2 `3.15–5.3s` 七位跃迁者（由中心向外出场、名字色条、缓推镜头）→ S3 `5.3–8.1s` 六玩法蒙太奇（6 段 ×0.4667s：闯关/竞速/逃生/清剿/解谜/坚守 各配迷你实机画面 + 序号 + 动词）→ S4 `8.1–9.75s` 定版（星环 + 标语「星海无垠 · 一跃千里」+ 呼吸 CTA「点击任意处 · 开始拾星」+ 底部 7 角色群像）。
  - 音频全程序合成（`tone/noise/pad/kick/sparkle` 按镜头时间表触发），首次手势 `unlock()`；纯演奏不依赖外部音频文件。
  - 交互：任意处点击 / `Space/Enter/Esc/S` 即跳过；右下「跳过 ›」按钮；`?intro=0|off|false` 关闭、`?intro=1` 强制开启；无 WebGL 或 `navigator.webdriver` 自动跳过；调试接口 `SkyIntro.playing()/time()/freezeAt(t)/resume()/skip()/abort()`。
  - 性能：星空底图与暗角缓存（整屏 1 次 drawImage）、径向光晕只填外接方框、动态分辨率（`perfEma>38` 每 1.25s ×0.82，下限 0.68）、`dt` 上限 0.2s。
- **验证**：新增 `tests/intro_check.mjs` 9/9 PASS（覆盖层与播放、5 镜头画面指纹、点击跳过直进主游戏、后台分片补齐 7 角色、自然播完约 10s 自动进开始界面、`?intro=0` 仅解析当前角色、后台补齐过程长任务上限、手机 844×390 铺满与跳过按钮在视口内、0 异常）；新增 `tests/_boot_diag.mjs` 启动诊断、`tests/_intro_shots.mjs` 逐镜头截图（`evidence/intro_*.png`、`m_intro_*.png`）。既有回归全通过：`char_switch_regression`、`ggbond_chars_check`、`three_anim_regression`、`quality_mobile_check`、`modes_browser_check` 21/21、`gameplay_browser_check` 18/18、`modes_core_check` 9/9、`gameplay_upgrade_check` 8/8、`three_bg_regression` ALL PASS（各测试入口统一加 `?intro=0` 免影片干扰，需等全角色的脚本加 `ThreeApp.allCharsLoaded`）。详见 `docs/CHARACTER_QA.md` 第 23 节。

## v1.8（2026-12-27）：三角色按官方设定图重做为高清贴图 3D 模型（与原有 4 角色同级别）

- **问题**：v1.7 的程序化顶点色模型只有 1.1–1.9 万顶点、无贴图，精细度与原有 minion/bean/monster（约 30 万顶点、3 张 PBR 贴图、15MB）差一个量级，且造型偏离官方设定（用户反馈「不像」「和原图一模一样」「之前角色怎么建造的这三个就怎么建造」）。
- **做法**：图形生成 3D（image-to-3D + PBR）流程。官方设定图 → 生成标准 T-pose 白底参考图（3 张，存 `tools/gen3d_refs/`）→ 图生 3D（30 万面 + PBR 贴图）→ `tools/pack_gen3d_glb.py` 归一化：烘焙节点旋转、Y-up/+Z 正面、高度精确 1.00、脚底 y=0、X/Z 居中，贴图 1024（baseColor/ORM JPEG + normal PNG），输出单 mesh/单 primitive 带贴图的 GLB。
- **角色版本纠偏**（波比共试错 3 版）：最终交付为**蓝色冲天发 + 蓝黑墨镜 + 蓝色战衣（无战甲）**的波比；超人强为蓝紧身衣 + 金色眼罩黄眼圈 + 橙金火焰发 + 金Ⅲ胸徽；猪猪侠为红色连帽衣 + 额头双黄 visor + 金腕带 + GG 肚徽。
- **资产**：`chaorenqiang.glb` 9.50MB / 174.0k 顶点 / 300k 三角；`bobi.glb` 9.58MB / 175.0k 顶点 / 299.9k 三角；`zhuzhuxia.glb` 9.48MB / 176.0k 顶点 / 300.0k 三角（各含 baseColor/normal/ORM 3 张贴图，与原 15MB 角色同级别）。
- **蒙皮适配**：`RIGS` 按新模型实测重设关节比例；`buildPuppet` 新增可选 `armZ`（按前后厚度排除同高度大脸颊）与 `headFrom`（头壳以下才参与手臂权重），解决大头 Q 版角色的脸颊/兜帽被误分到手臂导致拉扯的问题。
- **验证**：`ggbond_chars_check` 11/11 PASS、`char_switch_regression` 8/8 PASS、`three_anim_regression` 21/21 PASS；`modes_core_check` 9/9、`modes_browser_check` 21/21（首跑 1 项时序抖动，重跑全过）、`gameplay_upgrade_check` 8/8、`gameplay_browser_check` 18/18。卡片与实机截图已更新（`gg_select_desktop.png`、`gg_game_*.png`）。

## v1.7（2026-12-27）：新增 3 个可切换角色——超人强 / 波比 / 猪猪侠

- **角色总数 4 → 7**：黄色胶囊、憨豆先生、奶龙、怪兽伙伴、**超人强、波比、猪猪侠**；影棚与关卡内均可切换，共用统一 22 骨自动蒙皮与待机/奔跑/跳跃/落地动画。
- **纯标准库建模**：`tools/make_ggbond_chars_glb.py` 复用 `make_nailong_glb.py` 的几何原语与 Builder（原脚本与 `nailong.glb` 未改），生成 3 个单网格 GLB 并自动镜像到 `_push2`。
  - `chaorenqiang.glb` 571,008 B / 11,894 顶点 / 23,600 三角：金色背头、蓝金战衣、深蓝肩甲、胸前金色盾徽、金护腕长靴、粉猪鼻，主色蓝+金。
  - `bobi.glb` 534,720 B / 11,140 顶点 / 22,076 三角：蓝色圆顶帽、标志性蓝色大圆框眼镜、卷卷蓝发、黄领结与黄腰带、矮胖圆肚，主色蓝+黄。
  - `zhuzhuxia.glb` 593,832 B / 12,366 顶点 / 24,572 三角：红色连体战斗服、红帽与头顶呆毛、胸前金圆徽章、黄腰带靴边、大粉猪鼻，主色红+黄+粉白。
- **自动蒙皮契约**：3 个模型均为 `1 scene → 1 node(identity) → 1 mesh → 1 primitive`、`POSITION/NORMAL/COLOR_0(f32 vec3 线性)`、脚底 y=0、身高精确 1.00、Y-up +Z 正面、X 完全镜像；T-pose 手臂 1400–2004 顶点落在 `y∈[0.4217,0.5163]`（契约 `[0.42,0.52]`），`three-app.js` 的 `CHARS`/`RIGS` 新增对应项并生成 22 骨 SkinnedMesh。
- **UI / 输入**：角色选择由 4 张卡扩为 7 张（桌面 7 张全展示描述，手机 844×390 隐藏描述并缩小卡片高度，按钮全在视口内）；数字键 `1-7` 直达、`C` 键轮换、HUD 角色按钮同步；`index.html` 新增 2D 备用 `drawCharPigHero()` 三主角配色，3D 优先走 GLB。
- **验证**：`tests/ggbond_chars_check.mjs` 11/11 PASS（7 角色注册与 22 骨蒙皮、7 张卡片加载、影棚/关卡内切换、桌面与手机 844×390 布局、0 异常）；`char_switch_regression` 8/8 PASS（含 5/6/7 键直达）；`three_anim_regression` 21/21 PASS（R0 扩至 7 角色，跳跃/落地采样改页面内逐帧，消除软件渲染 CDP 抖动）；`modes_core_check` 9/9、`modes_browser_check` 21/21、`gameplay_upgrade_check` 8/8、`gameplay_browser_check` 18/18 全通过。实拍 `gg_select_desktop / gg_studio_chaorenqiang / gg_studio_bobi / gg_studio_zhuzhuxia / gg_game_chaorenqiang / gg_game_bobi / gg_game_zhuzhuxia / gg_select_mobile`。详见 `docs/CHARACTER_QA.md` 第 21 节。

## v1.6（2026-12-27）：整体玩法类型升级——6 种玩法机制轮换 + 复合挑战

- **问题**：v1.5 只是在「跳一跳吃星星到终点」上叠加道具/冲刺，46 关胜负条件与玩家目标完全相同，玩法依然单一。
- **6 种玩法机制**（46 关按教学→引入→混合轮换，任意连续 3 关主模式不重复；手机端仍为 4 键，0 新增按钮）：
  - **星轨闯关 classic（9 关）**：原跑跳到终点，收星叠连击。
  - **限时竞速 race（10 关）**：`timeLimit = ceil(width/(170+40(L-1)/45))+4`（20–30s），倒计时归零即失败，HUD 主指标切为「倒计时」，过关附加分 ×1.2。
  - **星蚀逃生 escape（6 关）**：身后「星蚀潮」以分段速度 140→205px/s（含移动/消失/翻转机关关 ≤180）推进，开局 1s 宽限、初始安全距 340px，被追上即失败；护盾保命同时把潮压回 340px 之后；3D 加色能量墙 + 2D 兜底，过关附加分 ×1.2。
  - **怪兽清剿 purge（8 关）**：必须踩头或冲刺撞碎 `ceil(0.8×killable)` 只怪兽才能解锁终点，路线可逆、目标从躲避变主动清剿，过关附加分 ×1.3。
  - **符文解谜 puzzle（5 关）**：按运行时平台生成 3–5 枚紫色星核符文（共 18 枚，不嵌平台/不贴尖刺），全亮才开终点；HUD 显示 `符文 lit/total`，3D 紫星 + 终点能量锁。
  - **星核坚守 survival（8 关）**：进入 480px 蓝色光环后启动 18–31s 坚守倒计时，每 6s 一波、0.55s 预警刷巡逻兽（同屏上限 6、距玩家 ≥180px），撑满即通关，过关附加分 ×1.15。
- **复合挑战**：L21/L30/L35/L41/L44/L46 叠加第二重规则（如竞速+星蚀、坚守+星蚀），由 `modeParams` 驱动，不新增操作。
- **入口与反馈**：开始面板 6 个模式快捷按钮直达对应首关；HUD 模式徽章 `#modeChip`、主指标按模式切换、进度条显示目标与解锁状态；失败/过关面板展示模式名与超时/被星蚀吞没文案；46 关开场提示逐关唯一且无机关重复拼接。
- **结构**：顶层 `level.mode` + `level.modeParams`，运行时状态全放 `state` 浅拷贝，不污染 `LEVELS` 与 3D 平台缓存；`CONFIG.modes` 集中参数；`tools/apply_modes.mjs` 按 CORE 运行时地形确定性生成。
- **验证**：新增 `tests/modes_core_check.mjs` 9/9 PASS、`tests/modes_browser_check.mjs` 21/21 PASS（无头 Edge 实机：模式快捷入口、6 模式 HUD/胜负/锁门/刷怪/3D 特效、L21 复合、手机 844×390 布局，0 异常），留存 `md_start / md_escape_close / md_puzzle / md_purge_cleared / md_survival / md_mobile` 六张实拍。既有回归全通过：`gameplay_upgrade_check` 8/8、`gameplay_browser_check` 18/18、`double_jump` 0 失败、`quality_mobile_check` ALL PASS、`three_anim_regression` ALL PASS、`three_bg_regression` ALL PASS、`char_switch_regression` ALL PASS、`levels46_acceptance` glErr:0、`polish_acceptance` 0/7。详见 `docs/CHARACTER_QA.md` 第 20 节。

## v1.5（2026-12-26）：玩法升级——星刃冲刺 + 金冠星 + 星之护盾 + 连击倍率

- **星刃冲刺（dash）**：`Shift`（左右均可）/ `K` / 手机右下双箭头键。地面与空中均可发动（空中每次腾空 1 次），速度 620、持续 0.16s、冷却 0.72s；冲刺中空中重力 ×0.22 短暂抗衡并可撞碎 walker/flyer/beast（击杀 +150 分，计入连击），HUD 冲刺条实时显示「就绪 / 冲刺中 / 冷却」。
- **金冠星**：每关 2–3 枚（共 124 枚），单枚 300 分，3D 为暖金大星 + 双星叠转，2D 备用路径同步绘制；过关结算单独列出「金冠 +N」。
- **星之护盾**：每关 1 枚（共 46 枚）冰蓝星，拾取叠 1 层（上限 2 层）；满层再拾取转化 +150 分。致命判定统一走 `tryDie()`：有护盾则消耗 1 层并传送回最近安全点、附 1.3s 无敌，不清空连击与得分；3D 表现为肩周冰蓝光球 + 每层环绕小星。
- **连击倍率**：拾星 / 金冠 / 踩头 / 冲刺击杀均在 2.8s 窗口内累加连击，每 3 连击 +1 倍率（上限 ×5），倍率加成 `round(base×(mult-1))` 累加到本关附加分；HUD 显示 `×N 连击` 并带弹跳动效，结算列出「连击/击杀 +N（最高 ×N）」。
- **碰撞与安全点**：`stepPhysics` 新增安全点记录（站立 0.25s 且附近无尖刺），护盾保命传送与无敌计时均在 CORE 内完成；`goldStars/shieldStars` 拾取与 `comboT` 递减也下沉到 CORE，便于无头测试。
- **拾取物按运行时地形重排**：`tools/apply_bonus_pickups.mjs` 改为用 `new Function` 执行 CORE 取得运行时 `LEVELS`（含平台 y 重算与 `mech` 挂接），排除出生/终点/机关平台，校验 46 关：`insidePlatform 0 / reachIssue 0 / nearSpike 0 / badY 0`（`gold 124 / shield 46`，每关 gold 2–3 + shield 1，`y≥90`）。
- **验证**：新增 `tests/gameplay_upgrade_check.mjs` 8/8 PASS（冲刺地面/空中次数与冷却、金冠与 6 连击 ×3、护盾叠层/溢出/两次保命、冲刺撞怪、终点结算、46 关拾取物数据）；`tests/gameplay_browser_check.mjs` 18/18 PASS（无头 Edge 实机：HUD/冲刺键不重叠、D+Shift 冲刺与冷却、金冠/连击/护盾/保命传送/结算公式与面板、手机 844×390 布局、`btnDash` 触控，0 异常）。回归：`double_jump` 0 失败、`quality_mobile_check` ALL PASS、`three_anim_regression` / `three_bg_regression` / `char_switch_regression` / `levels46_acceptance`（bad:0, glErr:0）/ `polish_acceptance`（0/7）全通过。实拍 `tests/evidence/gp_start.png`、`gp_pickups.png`、`gp_shield_aura.png`、`gp_cleared.png`、`gp_mobile.png`。
- **已知既有问题（非本轮引入）**：`tests/playthrough46.mjs` 在 23 关报 `no_path_found`（L1/L3/L46 等），用 v1.4 备份 `index.html` 运行 L1 同样复现，为该脚本 DFS 在机关/重排地形上的既有局限，与本轮拾取物/冲刺改动无关。详见 `docs/CHARACTER_QA.md` 第 19 节。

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
