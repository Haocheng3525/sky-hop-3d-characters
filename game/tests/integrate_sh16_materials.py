#!/usr/bin/env python3
"""SH-16 第三步：给各绘制部件分配材质 ID（curMat），只改表面质感标签，不改造型/位置/几何。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "index.html"
html = HTML.read_text(encoding="utf-8")

def rep(old, new, label):
    global html
    c = html.count(old)
    assert c == 1, f"{label}: anchor count = {c}"
    html = html.replace(old, new, 1)

# --- drawBackground：太阳/雾/光尘=发光，山=岩石，云=布料织纹，浮岛=草/泥 ---
rep("function drawBackground(t){\n  // SH-08", "function drawBackground(t){\n  curMat=MAT.none;\n  // SH-08", "bg head")
rep("  // 远山 3 层视差（Catmull-Rom 平滑山脊，柔和高低起伏）",
    "  curMat=MAT.rock; // 山脊岩石肌理\n  // 远山 3 层视差（Catmull-Rom 平滑山脊，柔和高低起伏）", "bg ridge")
rep("  // 体积感云朵：更多错落圆润球团 + 柔和底影",
    "  curMat=MAT.cloth; // 云朵柔织纹\n  // 体积感云朵：更多错落圆润球团 + 柔和底影", "bg cloud")
rep("  // 背景小浮岛（圆润草顶 + 倒水滴泥体 + 小草丛点缀）\n  gl.depthMask(false);",
    "  // 背景小浮岛（圆润草顶 + 倒水滴泥体 + 小草丛点缀）\n  gl.depthMask(false);\n  curMat=MAT.dirt;", "bg island")
rep("    box(cx,ty-5,-260,w,12,28,C.grass,.52,0);",
    "    curMat=MAT.grass; box(cx,ty-5,-260,w,12,28,C.grass,.52,0);\n    curMat=MAT.dirt;", "bg island grass")
rep("  // 飘浮光尘/花粉（分层景深、缓慢上升飘摆，柔和微光）",
    "  curMat=MAT.none;\n  // 飘浮光尘/花粉（分层景深、缓慢上升飘摆，柔和微光）", "bg dust")

# --- drawPlatform：草皮=草，泥体=泥，圆石/岩锥=岩石 ---
rep("function drawPlatform(r){\n  const cx=", "function drawPlatform(r){\n  curMat=MAT.grass;\n  const cx=", "platform head")
rep("  // 圆润倒水滴泥体 + 柔和受光/阴影斑",
    "  curMat=MAT.dirt; // 泥体颗粒层理\n  // 圆润倒水滴泥体 + 柔和受光/阴影斑", "platform dirt")
rep("  // 嵌入圆石（高细分平滑球）",
    "  curMat=MAT.rock; // 嵌入圆石\n  // 嵌入圆石（高细分平滑球）", "platform rock")
rep("  // 顶面小草丛点缀（宽平台）",
    "  curMat=MAT.grass; // 顶面草丛\n  // 顶面小草丛点缀（宽平台）", "platform grass top")

# --- drawSpikes：金属 ---
rep("function drawSpikes(){\n  for(const sp", "function drawSpikes(){\n  curMat=MAT.metal;\n  for(const sp", "spikes")

# --- drawStars：发光洁净 ---
rep("function drawStars(t){\n  for(const s", "function drawStars(t){\n  curMat=MAT.none;\n  for(const s", "stars")

# --- drawFlag：木杆=木，金属箍/顶球=金属，旗面=布料 ---
rep("function drawFlag(t){\n  if(!inViewX", "function drawFlag(t){\n  curMat=MAT.wood;\n  if(!inViewX", "flag head")
rep("  for(const ry of [y+18,y+46,y+72]) box(x,ry,0,7.5,2.5,7.5,C.crateNail,.75,0);",
    "  curMat=MAT.metal;\n  for(const ry of [y+18,y+46,y+72]) box(x,ry,0,7.5,2.5,7.5,C.crateNail,.75,0);", "flag metal")
rep("  const seg=11, top=y+70, hgt=26, z=10;",
    "  curMat=MAT.cloth;\n  const seg=11, top=y+70, hgt=26, z=10;", "flag cloth")

# --- drawCrate：木箱=木，金属包角=金属 ---
rep("function drawCrate(){\n  if(!inViewX(28))return;\n  const x=WX(28), y=WY(460)-14;",
    "function drawCrate(){\n  if(!inViewX(28))return;\n  curMat=MAT.wood;\n  const x=WX(28), y=WY(460)-14;", "crate head")
rep("  for(const [dx,dz] of [[-10,1],[10,1],[-10,-1],[10,-1]]){",
    "  curMat=MAT.metal;\n  for(const [dx,dz] of [[-10,1],[10,1],[-10,-1],[10,-1]]){", "crate metal")

# --- drawPlayer：斗篷/围巾=布料，靴/腰带=皮革(木纹接近)，皮肤=皮肤，头发=毛绒，眼/高光=发光 ---
rep("function drawPlayer(t){\n  const pl=state.player;", "function drawPlayer(t){\n  curMat=MAT.cloth; // 斗篷/围巾织纹\n  const pl=state.player;", "player head")
rep("  // 分段双腿 + 靴子（跑步交替摆动 / 跳跃收腿）",
    "  curMat=MAT.wood; // 皮革靴\n  // 分段双腿 + 靴子（跑步交替摆动 / 跳跃收腿）", "player boots")
rep("  // 躯干：斗篷上衣 + 肩部披肩 + 腰带金属扣",
    "  curMat=MAT.cloth;\n  // 躯干：斗篷上衣 + 肩部披肩 + 腰带金属扣", "player torso")
rep("  // 头部：兜帽 + 分层发片刘海 + 五官 + 大动漫眼",
    "  curMat=MAT.fur; // 发丝绒毛\n  // 头部：兜帽 + 分层发片刘海 + 五官 + 大动漫眼", "player hair")
rep("  // 脸部（柔光肤色 + 腮红 + 大眼白/虹膜/瞳孔/高光 + 眉 + 鼻口）",
    "  curMat=MAT.skin;\n  // 脸部（柔光肤色 + 腮红 + 大眼白/虹膜/瞳孔/高光 + 眉 + 鼻口）", "player face")
rep("  part(meshes.sphere,8.5,29.7+breath,15.4,.75,.75,.6,C.starCore,0,1,.7);",
    "  curMat=MAT.none; // 眼部高光洁净\n  part(meshes.sphere,8.5,29.7+breath,15.4,.75,.75,.6,C.starCore,0,1,.7);", "player eye")

# --- drawMonsters：walker 毛绒 / flyer 翅膜布料 / 角晶体 / 眼发光 ---
rep("function drawMonsters(t){\n  if(!state.level.monsters)return;",
    "function drawMonsters(t){\n  if(!state.level.monsters)return;\n  curMat=MAT.fur;", "monsters head")
rep("    if(m.kind==='walker'){", "    if(m.kind==='walker'){ curMat=MAT.fur;", "monster walker")
rep("    } else {\n      // 飞行怪：扇动翅膜 + 发光红眼 + 尖耳 + 尾",
    "    } else {\n      curMat=MAT.cloth; // 翅膜织纹\n      // 飞行怪：扇动翅膜 + 发光红眼 + 尖耳 + 尾", "monster flyer")
rep("        drawMesh(meshes.cone,mm(m4t(cx+s*r.w*.26,cy+r.w*.42+wob,22),m4s(r.w*.22,r.w*.34,r.w*.22)),C.walkerHorn,1,0,1);",
    "        curMat=MAT.crystal; drawMesh(meshes.cone,mm(m4t(cx+s*r.w*.26,cy+r.w*.42+wob,22),m4s(r.w*.22,r.w*.34,r.w*.22)),C.walkerHorn,1,0,1); curMat=MAT.fur;", "monster horn")

# --- drawFalling：落石=岩石，落刺=金属，预警圈=发光 ---
rep("function drawFalling(t){\n  if(!state.level.falling)return;",
    "function drawFalling(t){\n  if(!state.level.falling)return;\n  curMat=MAT.none; // 预警圈发光", "falling head")
rep("    if(fr.kind==='rock'){", "    if(fr.kind==='rock'){ curMat=MAT.rock;", "falling rock")
rep("    } else {\n      drawMesh(meshes.spikeCone,mm(m4t(cx,cy,20),m4s(fr.w,fr.h*1.5,fr.w*.9)),C.spike,1,0,1);",
    "    } else {\n      curMat=MAT.metal;\n      drawMesh(meshes.spikeCone,mm(m4t(cx,cy,20),m4s(fr.w,fr.h*1.5,fr.w*.9)),C.spike,1,0,1);", "falling spike")

# --- drawWeatherFX / drawParticles：发光粒子 ---
rep("function drawWeatherFX(t){\n  const off=camWorldX-480;", "function drawWeatherFX(t){\n  curMat=MAT.none;\n  const off=camWorldX-480;", "weather fx")
rep("function drawParticles(){\n  gl.depthMask(false);", "function drawParticles(){\n  curMat=MAT.none;\n  gl.depthMask(false);", "particles")

HTML.write_text(html, encoding="utf-8")
print(f"[OK] SH-16 材质分配完成 ({HTML.stat().st_size} bytes)")
