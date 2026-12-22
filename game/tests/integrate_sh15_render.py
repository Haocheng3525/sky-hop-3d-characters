#!/usr/bin/env python3
"""SH-15 渲染层集成：赛璐璐描边着色、三套天气主题、精细动漫人物、怪兽与天降陷阱建模。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "index.html"
html = HTML.read_text(encoding="utf-8")

def rep(old, new, label):
    global html
    assert html.count(old) == 1, f"{label}: anchor count = {html.count(old)}"
    html = html.replace(old, new, 1)

# 1) PAL：补充怪兽/落石/天气主题配色
old_pal = """  pole:'#8A5A32', flag:'#D94136', flagDark:'#A62D27', flagLight:'#F2684E', finial:'#FFD34E',
  textSub:'#D8C2A6'
};"""
new_pal = """  pole:'#8A5A32', flag:'#D94136', flagDark:'#A62D27', flagLight:'#F2684E', finial:'#FFD34E',
  textSub:'#D8C2A6',
  // SH-15 怪兽 / 天降陷阱 / 动漫人物细化
  walkerBody:'#5E4B7A', walkerLight:'#8C76AD', walkerBelly:'#C9B7D8',
  walkerHorn:'#EBD9B4', walkerEye:'#FFC84A', walkerClaw:'#3A2E4D',
  flyerBody:'#3E3B6E', flyerWing:'#6A63A8', flyerWingDark:'#2B2852', flyerEye:'#FF5A5A',
  rockBody:'#7A727C', rockLight:'#A9A0AA', rockDark:'#4D4652', rockGlow:'#FF7B4A',
  warnRing:'#FF4B3A', warnCore:'#FFD36B',
  hair:'#C87842', hairLight:'#EFA96A', hairDark:'#8D4C2A',
  iris:'#4FA8C8', irisDeep:'#245A78', sclera:'#FFF8EE', blush:'#F4918C',
  tunic:'#EDE0C8', belt:'#6B4530', buckle:'#F2C866', skinLight:'#FFE0BC'
};"""
rep(old_pal, new_pal, "PAL")

# 2) C 转换后加入三套天气主题色板（dusk / mist / starrain）
old_csky = "C.sky = PAL.sky.map(rgb);"
new_csky = """C.sky = PAL.sky.map(rgb);
// SH-15 三套天气主题：黄昏晴空云海 / 薄雾晨光 / 暮色星雨
const WEATHER = {
  dusk:     { sky:['#3A2C5A','#6E4672','#C96E62','#EE9B62','#F8CE7D'], glow:'#FFE2A8', fog:'#F2B87A',
              haze:'#EE9B62', cloud:'#F5D5A3', light:'#FFE2A8', ambient:'#6E4672', intensity:.85, ambientL:.45 },
  mist:     { sky:['#3E5A6E','#5F8496','#8FB3B4','#C4D8C9','#E8EEDB'], glow:'#FFF2D2', fog:'#D4E2D6',
              haze:'#C4D8C9', cloud:'#F2F6EC', light:'#FFF4DC', ambient:'#5F8496', intensity:.78, ambientL:.52 },
  starrain: { sky:['#181A3A','#2B2B5C','#4A3E7A','#7A5A94','#C98AA0'], glow:'#FFD9E8', fog:'#6A5C8E',
              haze:'#8E72A8', cloud:'#B8A4CE', light:'#E7D6FF', ambient:'#3B366E', intensity:.72, ambientL:.48 }
};
const WC = {};
for (const k in WEATHER) {
  const w = WEATHER[k];
  WC[k] = { sky:w.sky.map(rgb), glow:rgb(w.glow), fog:rgb(w.fog), haze:rgb(w.haze),
            cloud:rgb(w.cloud), light:rgb(w.light), ambient:rgb(w.ambient),
            intensity:w.intensity, ambientL:w.ambientL };
}
let curWeather='dusk';
function applyWeather(name){
  if(!WC[name]) name='dusk';
  curWeather=name; const w=WC[name];
  for(let i=0;i<5;i++) C.sky[i]=w.sky[i];
  C.sunGlow=w.glow; C.haze=w.haze; C.cloudLight=w.cloud;
}"""
rep(old_csky, new_csky, "weather palettes")

# 3) FS_MESH：赛璐璐阶梯光照 + 更清晰的动漫描边，保留圆润体积
old_fsmesh = """const FS_MESH = `
precision mediump float;
varying vec3 vNormal; varying vec3 vView; varying float vDist;
uniform vec3 uColor, uLightDir, uLightColor, uAmbientColor, uFogColor, uOutline;
uniform float uAmbient, uIntensity, uAlpha, uEmissive, uFogNear, uFogFar;
void main(){
  vec3 n = normalize(vNormal);
  vec3 L = normalize(uLightDir), V = normalize(vView);
  // 半兰伯特柔和漫反射：背光面保留体积，不死黑
  float ndl = dot(n, L);
  float diff = max(ndl, 0.0);
  float wrap = max((ndl + 0.45) / 1.45, 0.0);
  float shade = mix(diff, wrap, 0.45);
  // 天光补色（朝上表面接天空暖光，朝下接地面暗色）+ Blinn-Phong 柔高光
  float sky = max(n.y, 0.0), ground = max(-n.y, 0.0);
  vec3 bounce = uAmbientColor * uAmbient * (0.75 + 0.35 * sky) + vec3(0.12,0.07,0.05) * ground;
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(n, H), 0.0), 22.0) * 0.16 * (1.0 - uEmissive);
  vec3 lit = uColor * (bounce + uLightColor * uIntensity * shade) + uLightColor * spec;
  lit = clamp(lit, 0.0, 1.0);
  lit = mix(lit, uColor, uEmissive);
  // 柔和轮廓收暗（真实感优先，保留细描边而非硬黑边）
  float edge = 1.0 - abs(dot(n, V));
  lit = mix(lit, uOutline, smoothstep(0.78, 0.99, edge) * 0.42);
  // 平滑大气雾
  float f = smoothstep(uFogNear, uFogFar, vDist);
  lit = mix(lit, uFogColor, f);
  gl_FragColor = vec4(lit, uAlpha);
}`;"""
new_fsmesh = """const FS_MESH = `
precision mediump float;
varying vec3 vNormal; varying vec3 vView; varying float vDist;
uniform vec3 uColor, uLightDir, uLightColor, uAmbientColor, uFogColor, uOutline;
uniform float uAmbient, uIntensity, uAlpha, uEmissive, uFogNear, uFogFar, uToon;
void main(){
  vec3 n = normalize(vNormal);
  vec3 L = normalize(uLightDir), V = normalize(vView);
  // SH-15 赛璐璐：半兰伯特基础 + 3 阶柔阶调（保留圆润过渡，不做死硬二值）
  float ndl = dot(n, L);
  float wrap = max((ndl + 0.45) / 1.45, 0.0);
  float shade = mix(max(ndl, 0.0), wrap, 0.45);
  float band1 = smoothstep(0.28, 0.34, shade);
  float band2 = smoothstep(0.62, 0.68, shade);
  float toonShade = 0.38 + 0.34 * band1 + 0.28 * band2;
  shade = mix(shade, toonShade, uToon);
  // 天光补色 + 动漫高光（更集中的亮斑）
  float sky = max(n.y, 0.0), ground = max(-n.y, 0.0);
  vec3 bounce = uAmbientColor * uAmbient * (0.75 + 0.35 * sky) + vec3(0.12,0.07,0.05) * ground;
  vec3 H = normalize(L + V);
  float sp = pow(max(dot(n, H), 0.0), mix(22.0, 34.0, uToon)) * mix(0.16, 0.28, uToon) * (1.0 - uEmissive);
  vec3 lit = uColor * (bounce + uLightColor * uIntensity * shade) + uLightColor * sp;
  lit = clamp(lit, 0.0, 1.0);
  lit = mix(lit, uColor, uEmissive);
  // 赛璐璐描边：视角边缘清晰收暗（人物/怪兽更强，环境柔和）
  float edge = 1.0 - abs(dot(n, V));
  float oStr = mix(0.42, 0.72, uToon);
  float oLo = mix(0.78, 0.58, uToon), oHi = mix(0.99, 0.88, uToon);
  lit = mix(lit, uOutline, smoothstep(oLo, oHi, edge) * oStr);
  // 平滑大气雾
  float f = smoothstep(uFogNear, uFogFar, vDist);
  lit = mix(lit, uFogColor, f);
  gl_FragColor = vec4(lit, uAlpha);
}`;"""
rep(old_fsmesh, new_fsmesh, "FS_MESH toon")

# 4) FS_SKY：加入天气主题控制（云量/星点/雨丝）
old_fssky = """uniform vec3 c0,c1,c2,c3,c4, uGlow;
uniform float uTime, uCam;"""
new_fssky = """uniform vec3 c0,c1,c2,c3,c4, uGlow;
uniform float uTime, uCam, uWeather;"""
rep(old_fssky, new_fssky, "FS_SKY uniform")

old_sky_tail = """  // 高空微星点
  float st=step(0.996,shash(floor(vUV*vec2(160.0,90.0))))*(1.0-smoothstep(0.0,0.42,y));
  col+=vec3(1.0,0.96,0.85)*st*0.30;
  gl_FragColor=vec4(col,1.0);
}`;"""
new_sky_tail = """  // 高空微星点（暮色星雨更密更亮）
  float stThr=mix(0.996,0.982,step(1.5,uWeather));
  float st=step(stThr,shash(floor(vUV*vec2(160.0,90.0))))*(1.0-smoothstep(0.0,0.55,y));
  col+=vec3(1.0,0.96,0.85)*st*mix(0.30,0.65,step(1.5,uWeather));
  // 暮色星雨：斜落细雨丝
  if(uWeather>1.5){
    vec2 rp=vUV*vec2(120.0,26.0)+vec2(uTime*-2.2+uCam*0.002,uTime*7.0);
    vec2 cell=floor(rp), f=fract(rp);
    float drop=step(0.985,shash(cell))*smoothstep(0.08,0.0,abs(f.x-0.5))*smoothstep(0.9,0.2,f.y);
    col=mix(col,uGlow,drop*0.22);
  }
  // 薄雾晨光：整体柔化提亮
  if(uWeather>0.5&&uWeather<1.5) col=mix(col,uGlow,0.06);
  gl_FragColor=vec4(col,1.0);
}`;"""
rep(old_sky_tail, new_sky_tail, "FS_SKY weather")

# 5) locMesh / locSky 增加 uToon / uWeather
rep("    eye:gl.getUniformLocation(progMesh,'uEye') };",
    "    eye:gl.getUniformLocation(progMesh,'uEye'), toon:gl.getUniformLocation(progMesh,'uToon') };", "locMesh toon")
rep("    time:gl.getUniformLocation(progSky,'uTime'), cam:gl.getUniformLocation(progSky,'uCam') };",
    "    time:gl.getUniformLocation(progSky,'uTime'), cam:gl.getUniformLocation(progSky,'uCam'),\n    weather:gl.getUniformLocation(progSky,'uWeather') };", "locSky weather")

# 6) glInit：新增动漫人物与怪兽专用网格（发片/翅膀）
old_meshes = "    star: upload(meshStar()),"
new_meshes = """    star: upload(meshStar()),
    hairStrand: upload(meshLathe([[.10,.50],[.50,.18],[.46,-.10],[.12,-.50]],8)),
    wing: upload(meshLathe([[.08,.50],[.50,.34],[.44,-.10],[.16,-.50]],8)),"""
rep(old_meshes, new_meshes, "meshes")

# 7) drawMesh / drawRaw 支持 toon 参数，并在 setLighting 设置默认 toon
rep("function drawMesh(mesh,model,color,alpha,emissive){",
    "function drawMesh(mesh,model,color,alpha,emissive,toon){", "drawMesh sig")
rep("  gl.uniform1f(locMesh.emissive,emissive||0);\n  gl.drawArrays(gl.TRIANGLES,0,mesh.count);",
    "  gl.uniform1f(locMesh.emissive,emissive||0);\n  gl.uniform1f(locMesh.toon,toon||0);\n  gl.drawArrays(gl.TRIANGLES,0,mesh.count);", "drawMesh toon set")
rep("function drawRaw(m,color,alpha,emissive){",
    "function drawRaw(m,color,alpha,emissive,toon){", "drawRaw sig")
rep("  gl.uniform1f(locMesh.emissive,emissive||0);\n  gl.drawArrays(gl.TRIANGLES,0,count);",
    "  gl.uniform1f(locMesh.emissive,emissive||0);\n  gl.uniform1f(locMesh.toon,toon||0);\n  gl.drawArrays(gl.TRIANGLES,0,count);", "drawRaw toon set")

# 8) drawSky 设置 uWeather
rep("  if(locSky.cam) gl.uniform1f(locSky.cam,camWorldX||480);",
    "  if(locSky.cam) gl.uniform1f(locSky.cam,camWorldX||480);\n  if(locSky.weather) gl.uniform1f(locSky.weather,curWeather==='starrain'?2:(curWeather==='mist'?1:0));", "drawSky weather")

# 9) setLighting 读取当前天气色板
old_light = """  gl.uniform3fv(locMesh.lightColor,rgb('#FFE2A8'));
  gl.uniform3fv(locMesh.ambientColor,C.sky[1]);
  gl.uniform1f(locMesh.ambient,0.45);
  gl.uniform1f(locMesh.intensity,0.85);
  gl.uniform3fv(locMesh.outline,C.outline);
  gl.uniform3fv(locMesh.eye,eye);
  gl.uniform3fv(locMesh.fogColor,rgb('#F2B87A'));"""
new_light = """  const w=WC[curWeather]||WC.dusk;
  gl.uniform3fv(locMesh.lightColor,w.light);
  gl.uniform3fv(locMesh.ambientColor,w.ambient);
  gl.uniform1f(locMesh.ambient,w.ambientL);
  gl.uniform1f(locMesh.intensity,w.intensity);
  gl.uniform3fv(locMesh.outline,C.outline);
  gl.uniform3fv(locMesh.eye,eye);
  gl.uniform3fv(locMesh.fogColor,w.fog);"""
rep(old_light, new_light, "setLighting weather")
rep("  gl.uniform1f(locMesh.fogNear,850);", "  gl.uniform1f(locMesh.fogNear,850);\n  gl.uniform1f(locMesh.toon,0);", "setLighting toon default")

# 10) loadLevel 应用天气主题
old_load = "function loadLevel(i){\n  state=createLevelState(i);"
new_load = "function loadLevel(i){\n  state=createLevelState(i);\n  applyWeather(state.level.weather||'dusk');"
rep(old_load, new_load, "loadLevel weather")

HTML.write_text(html, encoding="utf-8")
print(f"[OK] 渲染基础集成完成 ({HTML.stat().st_size} bytes)")
