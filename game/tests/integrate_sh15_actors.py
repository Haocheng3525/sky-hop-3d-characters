#!/usr/bin/env python3
"""SH-15 角色/怪兽/天降陷阱/天气特效绘制集成（精细动漫风 + 赛璐璐 toon=1）。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "index.html"
html = HTML.read_text(encoding="utf-8")

start = html.index("function drawPlayer(t){")
end = html.index("function drawParticles(){", start)

new_actors = r'''// SH-15 精细动漫风人物：分层发片/大眼/腮红/围巾飘带/分段四肢/赛璐璐着色（toon=1）
function drawPlayer(t){
  const pl=state.player;
  const px=WX(pl.x)+pl.w/2, py=WY(pl.y+pl.h), facing=pl.facing;
  const pstate=state.landSquash>0?'land':(!pl.onGround?'jump':(Math.abs(pl.vx)>0?'run':'idle'));
  const runPh=t*Math.PI*2*7.5;
  const stride=pstate==='run'?Math.sin(runPh)*4.4:0;
  const armSwing=pstate==='run'?Math.sin(runPh)*.55:(pstate==='jump'?-.9:0);
  const bob=pstate==='run'?Math.abs(Math.sin(runPh))*.9:0;
  const breath=pstate==='idle'?Math.sin(t*2.4)*.35:0;
  const jump=pstate==='jump';
  const tilt=jump?.14:0;
  let sy=1,sx=1;
  if(state.landSquash>0){ const k=1-state.landSquash/.12; sy=k<.5?.88+.18*(k*2):1.06-.06*((k-.5)*2); sx=1/sy; }
  const base=mm(m4t(px,py+bob,20),m4s(facing*sx,sy,1),m4rz(facing*tilt));
  // 落地投影阴影
  let shadowY=null;
  for(const r of state.platforms){
    const ry=WY(r.y);
    if(px>r.x-4 && px<r.x+r.w+4 && ry<=py+2 && (shadowY===null||ry>shadowY)) shadowY=ry;
  }
  if(shadowY!==null){
    const gap=Math.max(0,py-shadowY), a=clamp(.42-gap*.002,.08,.42), sr=9+gap*.055;
    gl.depthMask(false);
    drawMesh(meshes.sphereLow,mm(m4t(px,shadowY+2,18),m4s(sr*2.2,3,sr*1.5)),C.outline,a,0);
    gl.depthMask(true);
  }
  const part=(mesh,ox,oy,oz,w,h,d,col,rot,alpha,em)=>{
    let m=m4t(ox,oy,oz);
    if(rot)m=mm(m,m4rz(rot));
    m=mm(m,m4s(w,h,d));
    drawMesh(mesh,mm(base,m),col,alpha===undefined?1:alpha,em||0,1);
  };
  // 二段跳脚下光环
  if(airJumpFx>0){
    const k=1-airJumpFx/.34, rad=9+k*18, a=(airJumpFx/.34)*.9;
    gl.depthMask(false);
    for(let i=0;i<10;i++){
      const ang=i*Math.PI/5+t*3;
      ball(px+Math.cos(ang)*rad,py-3+Math.sin(ang)*rad*.36,26,1.5+k*1.3,C.starCore,a,.9);
    }
    gl.depthMask(true);
  }
  // 分段斗篷飘片（多层波浪下摆 + 滚边 + 圆点装饰）
  const capeAng=jump?-.66:(pstate==='run'?-.32+.08*Math.sin(t*14):-.06+.05*Math.sin(t*2));
  for(let i=0;i<4;i++){
    const w=15-i*2.2, oy=17-i*4.5, wave=.10*Math.sin(t*8-i*.9);
    part(meshes.cape,-7.5-i*2.6,oy,-9-i*1.9,w,12-i*1.6,6,i%2?C.cape:C.capeTrim,capeAng+i*.11+wave,1,0);
    part(meshes.sphere,-7.5-i*2.6-w*.30,oy-4,-9-i*1.9+w*.18,2.4,2.4,2.4,C.capeTrim,0,.9,0);
  }
  // 分段双腿 + 靴子（跑步交替摆动 / 跳跃收腿）
  const legSwing=pstate==='run'?Math.sin(runPh)*.42:(jump?.35:0);
  const legY=jump?8:3.5, legSp=jump?1.2:0;
  for(const side of [-1,1]){
    const sx0=side*(5+stride*.35+legSp*.4), rot=side*legSwing;
    part(meshes.box,sx0,legY+2,4,6.4,8,7.5,C.tunic,rot,1,0);
    part(meshes.box,sx0+side*1,legY-2,5,7,5.4,10,C.boot,rot,1,0);
    part(meshes.sphere,sx0+side*2.6,legY-3,9,3.4,3,3.4,C.boot,0,1,0);
    part(meshes.box,sx0,legY+.4,9.8,7.2,1.4,7.8,C.belt,rot,1,0); // 靴口
  }
  // 躯干：斗篷上衣 + 肩部披肩 + 腰带金属扣
  part(meshes.cape,0,13+breath,0,17.5,17,13,C.hood,0,1,0);
  part(meshes.cape,0,20+breath,2,20.5,6,15.5,C.capeTrim,0,1,0);
  part(meshes.box,0,9.5,6.5,17,3.6,14,C.belt,0,1,0);
  part(meshes.box,0,9.5,13.5,4.2,3.8,2,C.buckle,0,1,.15);
  // 分段双臂（上臂 + 前臂 + 手，跑步摆动 / 二段跳张开）
  for(const side of [-1,1]){
    const a=jump?side*-1.05:side*armSwing;
    part(meshes.box,side*8.5,15+breath,4,4.6,8.5,6,C.hood,a,1,0);
    part(meshes.box,side*9.5,10.5+breath,5,4.2,7,5.5,C.tunic,a*.6,1,0);
    part(meshes.sphere,side*10.5+stride*.5,8.5+breath,6,3.4,3.4,3.4,C.skin,0,1,0);
  }
  // 围巾（双层领 + 分节飘带）
  part(meshes.box,0,22+breath,3,19,4.4,14.5,C.capeTrim,0,1,0);
  part(meshes.box,0,21+breath,10,16,2.2,2,C.spikeLight,0,.7,0);
  for(let i=0;i<3;i++)
    part(meshes.box,-9-i*3.2,20+breath-(pstate==='run'?Math.sin(t*12-i*.7)*1.4:i*.6),6+i*1.2,
         4.5-i*.5,2.8,3.2,i%2?C.capeTrim:C.spikeLight,-.12-i*.08,1,0);
  // 头部：兜帽 + 分层发片刘海 + 五官 + 大动漫眼
  part(meshes.sphere,0,29+breath,0,18.5,18.5,18,C.hood,0,1,0);
  part(meshes.sphere,-4.2,32+breath,7,7.5,7.5,5.5,C.hoodLight,0,1,0);
  // 分层发片（刘海与鬓发，偏真实动漫发型）
  for(let i=0;i<4;i++){
    const hx=-2+i*3.1;
    part(meshes.hairStrand,hx,34.5+breath,7.5-i*.4,4.6,7.5,3.2,i%2?C.hair:C.hairLight,.16-i*.10,1,0);
  }
  part(meshes.hairStrand,-8.5,30+breath,5,3.6,8,3,C.hairDark,.24,1,0);
  part(meshes.hairStrand,8,30+breath,4,3.4,7,3,C.hair,.18,1,0);
  part(meshes.box,3,32.5+breath,8.5,13.5,2.4,9,C.hoodLight,0,1,0); // 帽檐
  // 脸部（柔光肤色 + 腮红 + 大眼白/虹膜/瞳孔/高光 + 眉 + 鼻口）
  part(meshes.sphere,4.4,27.5+breath,9.5,9.5,11.5,7,C.skinLight,0,1,0);
  part(meshes.sphere,4.2,24.5+breath,12.5,2.6,1.5,1.4,C.blush,0,.45,0);
  part(meshes.sphere,7.4,29+breath,13.2,3.0,3.6,1.8,C.sclera,0,1,0);
  part(meshes.sphere,7.7,28.9+breath,14.3,2.1,2.7,1.2,C.iris,0,1,0);
  part(meshes.sphere,7.9,28.9+breath,15.0,1.1,1.7,.8,C.irisDeep,0,1,0);
  part(meshes.sphere,8.5,29.7+breath,15.4,.75,.75,.6,C.starCore,0,1,.7);
  part(meshes.box,7.4,31.2+breath,14,2.8,.7,1.2,C.hairDark,-.12,1,0); // 眉
  part(meshes.sphere,8.4,26.4+breath,13.3,.8,.6,.8,C.spikeDark,0,.55,0); // 嘴
}
// SH-15 怪兽绘制（walker 圆润毛绒巡逻怪 + flyer 蝙蝠飞行怪，赛璐璐描边）
function drawMonsters(t){
  if(!state.level.monsters)return;
  for(let i=0;i<state.level.monsters.length;i++){
    const ms=state.monsters[i]; if(!ms.alive)continue;
    const m=state.level.monsters[i];
    const r=computeMonsterRect(m,state.levelTime);
    if(!inViewX(r.x+r.w/2,140))continue;
    const cx=WX(r.x)+r.w/2, cy=WY(r.y+r.h/2), f=m.kind==='walker'?1:-1;
    const wob=Math.sin(t*7+i)*1.2;
    if(m.kind==='walker'){
      // 圆润毛绒身体 + 浅色肚皮 + 双角 + 发光琥珀眼 + 小爪 + 投影
      gl.depthMask(false);
      drawMesh(meshes.sphereLow,mm(m4t(cx,WY(r.y+r.h)+2,14),m4s(r.w*1.1,3,r.w*.7)),C.outline,.22,0);
      gl.depthMask(true);
      ball(cx,cy+wob,18,r.w*.62,C.walkerBody,1,0,1);
      for(const k of [-1,0,1]) ball(cx+k*r.w*.24,cy-r.w*.34+wob,20,r.w*.26,C.walkerLight,1,0,1);
      ball(cx+f*2,cy+r.w*.16,24,r.w*.32,C.walkerBelly,1,0,1);
      for(const s of [-1,1]){
        drawMesh(meshes.cone,mm(m4t(cx+s*r.w*.26,cy+r.w*.42+wob,22),m4s(r.w*.22,r.w*.34,r.w*.22)),C.walkerHorn,1,0,1);
        ball(cx+f*5+s*3,cy-r.w*.06+wob,26,2.4,C.walkerEye,1,.35);
        ball(cx+f*5.7+s*3,cy-r.w*.06+wob,27,.9,C.starCore,1,.8);
        ball(cx+s*r.w*.24,WY(r.y+r.h)-2,20,2.6,C.walkerClaw,1,0,1);
      }
    } else {
      // 飞行怪：扇动翅膜 + 发光红眼 + 尖耳 + 尾
      const flap=Math.sin(t*11+i)*.55;
      for(const s of [-1,1]){
        let wm=mm(m4t(cx+s*r.w*.42,cy+2,16),m4rz(s*flap),m4s(r.w*.95,r.h*.9,4));
        drawMesh(meshes.wing,wm,C.flyerWing,1,0,1);
        drawMesh(meshes.wing,mm(m4t(cx+s*r.w*.34,cy+3,18),m4rz(s*flap),m4s(r.w*.6,r.h*.55,3)),C.flyerWingDark,1,0,1);
      }
      ball(cx,cy,20,r.w*.34,C.flyerBody,1,0,1);
      for(const s of [-1,1]){
        drawMesh(meshes.cone,mm(m4t(cx+s*r.w*.16,cy+r.h*.36,22),m4s(r.w*.16,r.h*.36,r.w*.16)),C.flyerBody,1,0,1);
        ball(cx+f*3+s*2.2,cy+1,26,2.0,C.flyerEye,1,.45);
        ball(cx+f*3.6+s*2.2,cy+1.6,27,.7,C.starCore,1,.8);
      }
    }
  }
}
// SH-15 天降陷阱绘制（预警地面脉动红圈 + 落石/落刺，赛璐璐描边）
function drawFalling(t){
  if(!state.level.falling)return;
  for(const f of state.level.falling){
    const fr=computeFallingRect(f,state.levelTime);
    if(!inViewX(f.x+f.w/2,180))continue;
    const gx=WX(f.x)+f.w/2, gy=WY(f.y+f.h);
    // 预警地面红圈（warn 阶段脉动，drop/rest 阶段持续警示）
    if(fr.phase==='warn'||fr.phase==='drop'||fr.phase==='rest'){
      const pulse=fr.phase==='warn'?.5+.5*Math.sin(t*16):.85;
      gl.depthMask(false);
      drawMesh(meshes.sphereLow,mm(m4t(gx,gy-1,13),m4s(f.w*1.6,3,f.w*1.2)),C.warnRing,.28+.25*pulse,.5);
      drawMesh(meshes.sphereLow,mm(m4t(gx,gy-1,14),m4s(f.w*(.7+.5*pulse),2,f.w*(.55+.35*pulse))),C.warnCore,.35+.3*pulse,.7);
      gl.depthMask(true);
    }
    if(fr.phase==='idle')continue;
    const cx=WX(fr.x)+fr.w/2, cy=WY(fr.y+fr.h/2);
    if(fr.kind==='rock'){
      ball(cx,cy,20,fr.w*.56,C.rockBody,1,0,1);
      ball(cx-fr.w*.18,cy+fr.w*.16,24,fr.w*.28,C.rockLight,1,0,1);
      ball(cx+fr.w*.2,cy-fr.w*.12,22,fr.w*.22,C.rockDark,1,0,1);
      ball(cx,cy,27,fr.w*.10,C.rockGlow,.55+ .25*Math.sin(t*10),.6);
    } else {
      drawMesh(meshes.spikeCone,mm(m4t(cx,cy,20),m4s(fr.w,fr.h*1.5,fr.w*.9)),C.spike,1,0,1);
      drawMesh(meshes.spikeCone,mm(m4t(cx-fr.w*.22,cy+fr.h*.2,20+fr.w*.28),m4s(fr.w*.2,fr.h*1.1,3)),C.spikeLight,1,0,1);
      ball(cx,cy+fr.h*.55,20+fr.w*.2,1.4,C.starCore,.7,.6);
    }
  }
}
// SH-15 天气特效层（薄雾花瓣 / 暮色星雨流光，叠加在 AI 风格程序化背景上）
function drawWeatherFX(t){
  const off=camWorldX-480;
  gl.depthMask(false);
  if(curWeather==='dusk'){
    for(let i=0;i<8;i++){
      const gx=off+((i*211+t*10)%1160)-100, gy=(90+i*47+t*5)%430;
      if(gx<camWorldX-520||gx>camWorldX+520)continue;
      ball(WX(gx),WY(gy),-140,1.8+(i%3)*.7,C.starCore,.25+.18*Math.sin(t*2+i),.9);
    }
  } else if(curWeather==='mist'){
    for(let i=0;i<14;i++){
      const gx=off+((i*173+t*14)%1160)-100, gy=(60+i*39+t*7)%450+Math.sin(t*1.3+i)*8;
      if(gx<camWorldX-520||gx>camWorldX+520)continue;
      drawMesh(meshes.sphereLow,mm(m4t(WX(gx),WY(gy),-140),m4s(5,2.6,4)),C.cloudLight,.32,.25);
    }
  } else {
    for(let i=0;i<18;i++){
      const gx=off+((i*197-t*26)%1160+1160)%1160-100, gy=(t*(190+i%4*35)+i*53)%540;
      if(gx<camWorldX-520||gx>camWorldX+520)continue;
      drawMesh(meshes.sphereLow,mm(m4t(WX(gx),WY(gy),-140),m4s(1.6,9,1.6)),C.sunGlow,.22,.6);
    }
  }
  gl.depthMask(true);
}
'''

html = html[:start] + new_actors + html[end:]

# render()：调用新绘制函数
old_render = """  drawBackground(t);
  for(const r of state.platforms) if(inViewX(r.x+r.w/2,260)) drawPlatform(r);
  drawCrate();
  drawSpikes();
  drawStars(t);
  drawFlag(t);
  drawPlayer(t);
  drawParticles();"""
new_render = """  drawBackground(t);
  drawWeatherFX(t);
  for(const r of state.platforms) if(inViewX(r.x+r.w/2,260)) drawPlatform(r);
  drawCrate();
  drawSpikes();
  drawStars(t);
  drawFlag(t);
  drawFalling(t);
  drawMonsters(t);
  drawPlayer(t);
  drawParticles();"""
assert html.count(old_render) == 1, "render call anchor not found"
html = html.replace(old_render, new_render, 1)

HTML.write_text(html, encoding="utf-8")
print(f"[OK] 角色/怪兽/天降/天气绘制集成完成 ({HTML.stat().st_size} bytes)")
