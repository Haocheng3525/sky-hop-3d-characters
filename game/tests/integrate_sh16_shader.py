#!/usr/bin/env python3
"""SH-16 质感优化第一步：重写着色器（程序化微纹理/法线微扰/半球环境光/柔和过渡/柔化边缘），
   加入材质 ID 与全局 curMat，造型/几何/物理/判定/关卡一概不动。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "index.html"
html = HTML.read_text(encoding="utf-8")

def rep(old, new, label):
    global html
    assert html.count(old) == 1, f"{label}: anchor count = {html.count(old)}"
    html = html.replace(old, new, 1)

# 1) VS_MESH：传世界坐标给片元着色器（用于世界空间纹理，随物体移动不滑动）
old_vs = """const VS_MESH = `
attribute vec3 aPosition; attribute vec3 aNormal;
uniform mat4 uMVP; uniform mat4 uModel; uniform vec3 uEye;
varying vec3 vNormal; varying vec3 vView; varying float vDist;
void main(){
  vec4 w = uModel * vec4(aPosition,1.0);
  vNormal = normalize(mat3(uModel) * aNormal);
  vView = normalize(uEye - w.xyz);
  vDist = length(uEye - w.xyz);
  gl_Position = uMVP * vec4(aPosition,1.0);
}`;"""
new_vs = """const VS_MESH = `
attribute vec3 aPosition; attribute vec3 aNormal;
uniform mat4 uMVP; uniform mat4 uModel; uniform vec3 uEye;
varying vec3 vNormal; varying vec3 vView; varying float vDist; varying vec3 vWorld;
void main(){
  vec4 w = uModel * vec4(aPosition,1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vView = normalize(uEye - w.xyz);
  vDist = length(uEye - w.xyz);
  gl_Position = uMVP * vec4(aPosition,1.0);
}`;"""
rep(old_vs, new_vs, "VS_MESH")

# 2) FS_MESH：全新质感着色器
start = html.index("const FS_MESH = `")
end = html.index("`;", html.index("gl_FragColor = vec4(lit, uAlpha);", start)) + 2
new_fs = r'''const FS_MESH = `
precision mediump float;
varying vec3 vNormal; varying vec3 vView; varying float vDist; varying vec3 vWorld;
uniform vec3 uColor, uLightDir, uLightColor, uAmbientColor, uGroundColor, uFogColor, uOutline;
uniform float uAmbient, uIntensity, uAlpha, uEmissive, uFogNear, uFogFar, uToon, uMat;
// 无 sin 的便宜哈希，避免软件渲染下大量三角函数开销
float h21(vec2 p){ p=fract(p*vec2(0.1031,0.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x),
             mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x),f.y);
}
void main(){
  vec3 n = normalize(vNormal);
  vec3 L = normalize(uLightDir), V = normalize(vView);
  // SH-16 材质参数：频率 / 纹理强度 / 法线微扰 / 磨损强度（造型不变，只加表面质感）
  float freq=8.0, texAmt=0.10, bumpK=0.10, wearAmt=0.05;
  if(uMat<0.5){ texAmt=0.0; bumpK=0.0; wearAmt=0.0; }                       // 发光/晶体：洁净
  else if(uMat<1.5){ freq=15.0; texAmt=0.13; bumpK=0.16; wearAmt=0.02; }    // 草皮：短绒密纹
  else if(uMat<2.5){ freq=9.0;  texAmt=0.17; bumpK=0.15; wearAmt=0.05; }    // 泥土：颗粒层理
  else if(uMat<3.5){ freq=7.0;  texAmt=0.15; bumpK=0.13; wearAmt=0.09; }    // 岩石：斑驳磨损
  else if(uMat<4.5){ freq=11.0; texAmt=0.09; bumpK=0.06; wearAmt=0.13; }    // 金属：拉丝+磨边
  else if(uMat<5.5){ freq=8.0;  texAmt=0.12; bumpK=0.09; wearAmt=0.10; }    // 木头：木纹磨损
  else if(uMat<6.5){ freq=13.0; texAmt=0.11; bumpK=0.14; wearAmt=0.04; }    // 布料：织纹褶影
  else if(uMat<7.5){ freq=10.0; texAmt=0.05; bumpK=0.04; wearAmt=0.02; }    // 皮肤：极轻微
  else if(uMat<8.5){ freq=17.0; texAmt=0.16; bumpK=0.18; wearAmt=0.02; }    // 毛绒：绒毛噪点
  else { freq=9.0; texAmt=0.08; bumpK=0.06; wearAmt=0.05; }                // 其他
  // 世界空间采样：Z 参与让不同深度层纹理错开，避免整屏同一图案
  vec2 wp = vWorld.xy + vec2(vWorld.z*0.137, vWorld.z*0.089);
  float t0 = vnoise(wp*freq);
  float tx = vnoise((wp+vec2(0.06,0.0))*freq);
  float ty = vnoise((wp+vec2(0.0,0.06))*freq);
  // 细微肌理起伏：扰动法线而非几何，保留圆润外形
  n = normalize(n + vec3((t0-tx),(t0-ty),0.0)*bumpK);
  // 柔和明暗过渡：放宽赛璐璐阶梯阈值，降低阶梯强度，避免生硬塑料感
  float ndl = dot(n,L);
  float wrap = max((ndl+0.55)/1.55,0.0);
  float shade = mix(max(ndl,0.0),wrap,0.62);
  float band1 = smoothstep(0.16,0.44,shade);
  float band2 = smoothstep(0.50,0.82,shade);
  float toonShade = 0.50 + 0.27*band1 + 0.23*band2;
  shade = mix(shade,toonShade,uToon*0.62);
  // 半球环境漫反射：朝上天空光、朝下地面反光，微弱明暗过渡
  float hemi = 0.5+0.5*n.y;
  vec3 env = mix(uGroundColor,uAmbientColor,hemi)*uAmbient;
  // 贴合材质的基础色：细微明暗斑 + 低频磨损（磨损处略提亮发白）
  float grain = mix(1.0,0.80+0.40*t0,texAmt);
  float wear = smoothstep(0.62,0.86,vnoise(wp*freq*0.35+vec2(4.7,1.3)))*wearAmt;
  vec3 base = uColor*grain + vec3(wear);
  vec3 H = normalize(L+V);
  float sp = pow(max(dot(n,H),0.0),mix(30.0,42.0,uToon))*mix(0.10,0.18,uToon)*(1.0-uEmissive);
  vec3 lit = base*(env + uLightColor*uIntensity*shade) + uLightColor*sp;
  lit = clamp(lit,0.0,1.0);
  lit = mix(lit,uColor,uEmissive);
  // 柔化边缘：加宽过渡区间、降低强度，避免生硬黑边
  float edge = 1.0-abs(dot(n,V));
  float oStr = mix(0.26,0.44,uToon);
  float oLo = mix(0.72,0.52,uToon), oHi = mix(1.0,0.94,uToon);
  lit = mix(lit,uOutline,smoothstep(oLo,oHi,edge)*oStr);
  // 平滑大气雾
  float f = smoothstep(uFogNear,uFogFar,vDist);
  lit = mix(lit,uFogColor,f);
  gl_FragColor = vec4(lit,uAlpha);
}`;'''
html = html[:start] + new_fs + html[end:]
print("[OK] FS_MESH 质感着色器已替换")

# 3) locMesh 加 mat / groundColor
rep("    eye:gl.getUniformLocation(progMesh,'uEye'), toon:gl.getUniformLocation(progMesh,'uToon') };",
    "    eye:gl.getUniformLocation(progMesh,'uEye'), toon:gl.getUniformLocation(progMesh,'uToon'),\n    mat:gl.getUniformLocation(progMesh,'uMat'), groundColor:gl.getUniformLocation(progMesh,'uGroundColor') };", "locMesh")

# 4) 材质常量 + 全局 curMat（放在运行时状态段之前）
anchor = "// ---------- 运行时状态 ----------"
assert html.count(anchor) == 1
html = html.replace(anchor, """// SH-16 材质 ID（只影响表面质感，不改几何/造型/判定）
const MAT={none:0,grass:1,dirt:2,rock:3,metal:4,wood:5,cloth:6,skin:7,fur:8,crystal:9};
let curMat=0;
"""+anchor, 1)
print("[OK] 材质常量与 curMat 已加入")

# 5) drawMesh / drawRaw 传 mat（默认用 curMat）
rep("function drawMesh(mesh,model,color,alpha,emissive,toon){",
    "function drawMesh(mesh,model,color,alpha,emissive,toon,mat){", "drawMesh sig")
rep("  gl.uniform1f(locMesh.toon,toon||0);\n  gl.drawArrays(gl.TRIANGLES,0,mesh.count);",
    "  gl.uniform1f(locMesh.toon,toon||0);\n  gl.uniform1f(locMesh.mat,mat===undefined?curMat:mat);\n  gl.drawArrays(gl.TRIANGLES,0,mesh.count);", "drawMesh mat")
rep("function drawRaw(m,color,alpha,emissive,toon){",
    "function drawRaw(m,color,alpha,emissive,toon,mat){", "drawRaw sig")
rep("  gl.uniform1f(locMesh.toon,toon||0);\n  gl.drawArrays(gl.TRIANGLES,0,count);",
    "  gl.uniform1f(locMesh.toon,toon||0);\n  gl.uniform1f(locMesh.mat,mat===undefined?curMat:mat);\n  gl.drawArrays(gl.TRIANGLES,0,count);", "drawRaw mat")

# 6) setLighting：加地面反光大颜色 + mat 默认 0
rep("  gl.uniform3fv(locMesh.fogColor,w.fog);",
    "  gl.uniform3fv(locMesh.fogColor,w.fog);\n  gl.uniform3fv(locMesh.groundColor,rgb('#6B4A38'));\n  gl.uniform1f(locMesh.mat,0);", "setLighting ground")

HTML.write_text(html, encoding="utf-8")
print(f"[OK] SH-16 着色器集成完成 ({HTML.stat().st_size} bytes)")
