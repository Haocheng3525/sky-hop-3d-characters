/* GitHub CC0 资产驱动的 three.js 渲染层
 * 资产来源：
 *  - NoLimitNexus/game-models (KayKit Rig_Medium CC0 骨架 + parts + animations)
 *  - KenneyNL/Starter-Kit-3D-Platformer (CC0)
 *  - Quaternius Ultimate Platformer Pack (CC0, via dsaltares/game-off-2023)
 */
(function(){
  const BASE='assets/models/';
  const CHAR_BASE='assets/characters/';
  const CHAR_H=34; // 影棚中统一视觉身高（与原有角色选择布局一致）
  const CHARS=[
    {id:'minion', name:'黄色胶囊', file:'minion.glb', card:'assets/characters/cards/minion.png', desc:'胶囊身体 · 护目镜 · 牛仔背带裤'},
    {id:'bean',   name:'憨豆先生', file:'bean.glb',   card:'assets/characters/cards/bean.png',   desc:'动画原型 · 西装红领带'},
    {id:'runner', name:'跑酷主角', file:'runner.glb', card:'assets/characters/cards/runner.png', desc:'帆布外套 · 皮革护具 · 登山靴'},
    {id:'monster',name:'怪兽伙伴', file:'monster.glb',card:'assets/characters/cards/monster.png',desc:'圆润有机 · 生物表皮 · 柔和眼睛'}
  ];
  const A={ready:false,error:null,looks:CHARS,chars:[],scene:null,renderer:null,
           loader:new THREE.GLTFLoader(),_jumpTimer:0,_lastT:0,_selected:0};
  window.ThreeApp=A;
  const clamp01=v=>Math.max(0,Math.min(1,v));

  const loadCache=new Map();
  function load(url){
    if(!loadCache.has(url)) loadCache.set(url,A.loader.loadAsync(BASE+url));
    return loadCache.get(url);
  }
  // 关卡模型独立载入（不共用可变模板，不走角色缓存）；失败时由调用方跳过该模型
  const loadFresh=url=>A.loader.loadAsync(BASE+url);
  // 每个角色是一个独立 GLB：1 米高、脚底 y=0、正面朝 +Z，自带 Idle / Jump 节点动画
  async function assemble(info){
    const g=await A.loader.loadAsync(CHAR_BASE+info.file);
    const root=g.scene;
    const facing=new THREE.Group();
    const holder=new THREE.Group();
    facing.add(root); holder.add(facing);
    holder.position.set(0,0,20);
    root.traverse(o=>{ if(o.isMesh){ o.frustumCulled=false; o.castShadow=true; o.receiveShadow=true; } });
    const mixer=new THREE.AnimationMixer(root);
    const actions={};
    const idle=THREE.AnimationClip.findByName(g.animations,'Idle');
    const jump=THREE.AnimationClip.findByName(g.animations,'Jump');
    if(idle) actions.Idle=mixer.clipAction(idle);
    if(jump) actions.Jump=mixer.clipAction(jump);
    let cur='';
    const play=nm=>{
      if(!actions[nm]||cur===nm) return;
      const prev=actions[cur], a=actions[nm];
      a.reset().play();
      if(prev) prev.crossFadeTo(a,0.12,false);
      cur=nm;
    };
    play('Idle');
    return {holder,facing,root,mixer,actions,play,info,get current(){return cur;}};
  }

  A.init=async function(canvas){
    if(A.ready) return true;
    if(A._promise) return A._promise;
    A._promise=(async()=>{
      try{
        A.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
        A.renderer.setPixelRatio(1);
        A.renderer.outputEncoding=THREE.sRGBEncoding;
        A.renderer.toneMapping=THREE.ACESFilmicToneMapping;
        A.renderer.toneMappingExposure=0.82;
        A.renderer.shadowMap.enabled=true;
        A.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
        A.renderer.autoClear=false;
        const pmrem=new THREE.PMREMGenerator(A.renderer);
        A.scene=new THREE.Scene();
        A.scene.environment=pmrem.fromScene(new THREE.RoomEnvironment(),0.04).texture;
        // 统一影棚柔光：暖白主光 + 冷色补光 + 柔和轮廓光 + 半球环境
        A.scene.add(new THREE.HemisphereLight(0xa8b8e8,0x241c34,0.35));
        const key=new THREE.DirectionalLight(0xfff1dc,0.95);
        key.position.set(55,80,65); key.castShadow=true;
        key.shadow.mapSize.set(1024,1024);
        key.shadow.camera.left=-32; key.shadow.camera.right=32;
        key.shadow.camera.top=42; key.shadow.camera.bottom=-12;
        key.shadow.camera.near=10; key.shadow.camera.far=200;
        key.shadow.bias=-0.0006;
        A.scene.add(key);
        const fill=new THREE.DirectionalLight(0x8fa8e8,0.30); fill.position.set(-45,35,50); A.scene.add(fill);
        const rim=new THREE.DirectionalLight(0xc8b6ff,0.50); rim.position.set(-50,55,-60); A.scene.add(rim);
        const base=new THREE.Mesh(new THREE.CylinderGeometry(11.5,12,1.4,36),
          new THREE.MeshStandardMaterial({color:0x1b1829,roughness:0.92,metalness:0.05}));
        base.position.set(0,-0.7,20); base.receiveShadow=true; A.scene.add(base);
        A.studioBase=base;
        A.gameRoot=new THREE.Group(); A.scene.add(A.gameRoot); A.gameRoot.visible=false;
        A.chars=await Promise.all(CHARS.map(assemble));
        for(const c of A.chars) A.scene.add(c.holder);
        A.ready=true;
        return true;
      }catch(e){ A.error=String(e&&e.stack||e); console.error('[ThreeApp] init failed',e); return false; }
    })();
    return A._promise;
  };

  // 角色选择：单独大图展示当前选中角色，点击卡片即切换；Jump 动画可点按钮/卡片触发
  A.triggerJump=function(){ A._jumpTimer=0.9; };
  A.renderStudio=function(selected,W,H,t){
    if(!A.ready||!A.renderer) return false;
    const r=A.renderer, sc=A.scene;
    const dt=Math.min(0.05,Math.max(0,t-(A._lastT||t))); A._lastT=t;
    A._selected=selected;
    A.gameRoot.visible=false; A.studioBase.visible=true;
    r.setSize(W,H,false);
    r.setScissorTest(true);
    r.setClearColor(0x0e0e17,1);
    r.setViewport(0,0,W,H); r.setScissor(0,0,W,H);
    r.clear(true,true,true);
    const stageY=Math.round(H*0.53), stageH=Math.round(H*0.40);
    r.setViewport(0,stageY,W,stageH); r.setScissor(0,stageY,W,stageH);
    r.clear(true,true,true);
    const cam=new THREE.PerspectiveCamera(36,W/stageH,5,300);
    cam.position.set(0,22,95); cam.lookAt(0,20,20); cam.updateProjectionMatrix();
    A.chars.forEach((c,i)=>{
      c.holder.visible=(i===selected);
      c.holder.position.set(0,0,20);
      c.holder.scale.setScalar(CHAR_H);
      c.holder.rotation.set(0,0,0);
      c.facing.rotation.y=0;
    });
    const ch=A.chars[selected];
    if(ch){
      // 模型是无骨骼静态雕塑，内置 Idle/Jump 只是根节点微幅 TRS；这里用整体挤压拉伸/腾空/摇摆做出看得见的动作
      const tm=Number.isFinite(t)?t:0;
      let hop=0, stretch=0, jumpP=0;
      if(A._jumpTimer>0){
        A._jumpTimer-=dt;
        jumpP=clamp01(1-Math.max(0,A._jumpTimer)/0.9);
        hop=Math.sin(Math.PI*jumpP)*4.8;                                   // 腾空（约 14% 身高）
        stretch=jumpP<0.14?jumpP/0.14*0.07
          :jumpP<0.72?0.08*Math.sin(Math.PI*(jumpP-0.14)/0.58)
          :-0.13*Math.sin(Math.PI*(jumpP-0.72)/0.28);                     // 起跳拉伸 → 落地压缩
        ch.play('Jump');
      } else {
        const br=Math.sin(tm*2.1);
        stretch=br*0.028;                                                  // 待机呼吸
        hop=0.6*(0.5-0.5*Math.cos(tm*2.1));                                // 轻微上下浮动
        ch.play('Idle');
      }
      ch.mixer.update(dt);
      const sway=A._jumpTimer>0?0:Math.sin(tm*1.05)*0.055;                 // 待机左右轻摇
      const pitch=A._jumpTimer>0?0:Math.sin(tm*0.82+0.6)*0.03;
      ch.holder.position.set(0,hop,20);
      ch.holder.scale.set(CHAR_H*(1-stretch*0.5),CHAR_H*(1+stretch),CHAR_H*(1-stretch*0.5));
      ch.holder.rotation.set(pitch,0,sway);
    }
    r.render(sc,cam);
    r.setScissorTest(false);
    return true;
  };

  // ---------- 游戏内关卡：地形/道具/怪兽/云/背景全部由 GitHub CC0 GLB 构成 ----------
  const GAME_MODELS={
    plat:'kenney/platform-grass-large-round.glb', platSmall:'kenney/platform-medium.glb',
    grass:'kenney/grass.glb', grassSmall:'kenney/grass-small.glb',
    cloudA:'quaternius/Cloud_1.gltf', cloudB:'quaternius/Cloud_2.gltf', cloudC:'quaternius/Cloud_3.gltf',
    cloudK:'kenney/cloud.glb', star:'quaternius/pickups/Star.gltf', flag:'quaternius/Goal_Flag.gltf',
    spikes:'quaternius/Spikes.gltf', hazardSpike:'quaternius/Hazard_SpikeTrap.gltf',
    enemy:'quaternius/Enemy.gltf', bee:'quaternius/Bee.gltf', crab:'quaternius/Crab.gltf',
    rock:'quaternius/Rock_1.gltf', rock2:'quaternius/Rock_2.gltf',
    tree:'quaternius/Tree.gltf', bush:'quaternius/Bush.gltf',
    crate:'quaternius/Cubes/Crate.gltf', dirt:'quaternius/Cubes/Dirt.gltf',
    saw:'quaternius/Hazard_Saw.gltf', lever:'quaternius/Lever.gltf',
    bridge:'quaternius/Bridge_Modular.gltf', door:'quaternius/Door.gltf',
    ball:'quaternius/SpikyBall.gltf', pipe:'quaternius/Pipe_Straight.gltf', bomb:'quaternius/Bomb.gltf'
  };
  const WY=y=>540-y;
  const pool=new Map(), gameCam=new THREE.PerspectiveCamera(38,1,100,2600);
  A.models={}; A.gameReady=false;
  function normalize(tpl){
    const b=new THREE.Box3().setFromObject(tpl);
    const s=b.getSize(new THREE.Vector3()), c=b.getCenter(new THREE.Vector3());
    tpl.position.set(-c.x,-b.min.y,-c.z);
    const g=new THREE.Group(); g.add(tpl);
    return {g,size:[Math.max(s.x,.01),Math.max(s.y,.01),Math.max(s.z,.01)]};
  }
  A.initGame=async function(){
    if(A.gameReady) return true;
    if(A._gamePromise) return A._gamePromise;
    A._gamePromise=(async()=>{
      try{
        const entries=await Promise.all(Object.entries(GAME_MODELS).map(async([k,file])=>{
          try{ const gl=await loadFresh(file); return [k,normalize(gl.scene)]; }
          catch(e){ console.warn('[ThreeApp] skip model',k,file,e); return [k,null]; }
        }));
        for(const [k,v] of entries) if(v) A.models[k]=v;
        A.gameReady=true; return true;
      }catch(e){ console.error('[ThreeApp] game init failed',e); return false; }
    })();
    return A._gamePromise;
  };
  function acq(key,tpl,tint){
    const pk=key+(tint||'');
    let arr=pool.get(pk); if(!arr){arr=[];pool.set(pk,arr);}
    let o=arr.find(x=>!x.userData.used);
    if(!o){
      o=new THREE.Group();
      const m=tpl.clone(true);
      if(tint) m.traverse(n=>{ if(n.isMesh&&n.material){ n.material=n.material.clone(); n.material.color.multiply(new THREE.Color(tint)); } });
      m.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
      o.add(m); A.gameRoot.add(o); arr.push(o);
    }
    o.userData.used=true; o.visible=true;
    return o;
  }
  // 按目标宽/高把模型底面贴在 bottomY，x 居中于 cx
  function put(key,cx,bottomY,z,w,h,rz,ry,tint){
    const info=A.models[key]; if(!info) return null;
    const o=acq(key,info.g,tint);
    const sx=w/info.size[0], sy=h/info.size[1], sz=Math.min(sx,sy)*1.3;
    o.scale.set(sx,sy,sz);
    o.position.set(cx,bottomY,z);
    o.rotation.set(0,ry||0,rz||0);
    return o;
  }
  function flush(){
    for(const arr of pool.values()) for(const o of arr){ o.visible=false; o.userData.used=false; }
  }
  function visible(x,camX,pad){ return x>camX-560-(pad||80) && x<camX+560+(pad||80); }

  A.renderGame=function(st,opt){
    if(!A.ready||!A.gameReady) return false;
    const r=A.renderer, sc=A.scene, W=opt.W, H=opt.H, t=opt.t, camX=opt.camWorldX;
    A.gameRoot.visible=true; A.studioBase.visible=false;
    r.setSize(W,H,false);
    // 叠层画布开着 preserveDrawingBuffer:autoClear=false：每帧必须清颜色为全透明，
    // 否则上一帧人物/平台残影累计，遮住底层的天空与背景（重影、背景与地板消失）
    r.setScissorTest(false);
    r.setClearColor(0x000000,0);
    r.setViewport(0,0,W,H); r.setScissor(0,0,W,H);
    r.clear(true,true,true);
    flush();
    gameCam.aspect=W/H;
    gameCam.position.set(opt.eye[0],opt.eye[1],opt.eye[2]);
    gameCam.lookAt(opt.center[0],opt.center[1],opt.center[2]);
    gameCam.updateProjectionMatrix();
    // 背景：彩色体积云 + 远景树/岩台（视差随相机平滑移动）
    const cloudTypes=['cloudA','cloudB','cloudC'];
    const cloudTints=[0xffb27a,0xff96c8,0xb494ff,0x7fdcff,0xffd280,0x8ce8d0];
    for(let i=0;i<10;i++){
      const span=2600, bx=((i*337+camX*.28)%span+span)%span+camX-1300;
      if(!visible(bx,camX,260)) continue;
      const by=60+(i*71)%230+Math.sin(t*.6+i)*8;
      const ck=cloudTypes[i%4], tint=cloudTints[i%cloudTints.length];
      put(ck,bx,by,-440+(i%3)*45,110+(i%3)*45,55+(i%2)*22,0,0,tint);
    }
    for(let i=0;i<7;i++){
      const span=2400, bx=((i*431+camX*.42)%span+span)%span+camX-1200;
      if(!visible(bx,camX,260)) continue;
      const key=i%2?'tree':'bush';
      put(key,bx,-125,-360-(i%2)*60,75+(i%3)*22,150+(i%3)*40,0,0,0x9ab0c8);
    }
    for(let i=0;i<5;i++){
      const span=2200, bx=((i*517+camX*.35)%span+span)%span+camX-1100;
      if(!visible(bx,camX,260)) continue;
      put(i%2?'rock':'rock2',bx,-110,-420,90+(i%3)*30,65+(i%2)*25,0,0,0x8d89a8);
    }
    // 平台与草地小花：Kenney 草地圆角平台 + 草丛
    for(const r of st.platforms){
      if(r._gone||!visible(r.x+r.w/2,camX,220)) continue;
      const cx=r.x+r.w/2, top=WY(r.y), h=Math.max(18,r.h);
      put('plat',cx,top-h,0,r.w,h,0,0);
      put('dirt',cx,top-h-6,0,r.w*.72,Math.min(h*.42,26),0,0,0xb8a28e);
      const n=clamp(Math.floor(r.w/46),1,4);
      for(let k=0;k<n;k++){
        const gx=r.x+14+(r.w-28)*(n===1?.5:k/(n-1));
        put(k%2?'grass':'grassSmall',gx,top-1,24,12+(k%2)*3,10+(k%2)*2,0,0,0x9ee878);
      }
    }
    // 翻转石桥 / 梯子 / 开关 / 门 / 推石 / 摆动原木 / 旋转碎石
    for(const r of st.activeRects) if(r.mech==='bridge'&&visible(r.x+r.w/2,camX,140))
      put('bridge',r.x+r.w/2,WY(r.y+r.h),8,r.w,r.h);
    for(const l of st.ladders||[]) if(visible(l.x+l.w/2,camX,100))
      put('pipe',l.x+l.w/2,WY(l.y+l.h),14,l.w,l.h,0,0,0xc7a77e);
    for(let i=0;i<(st.level.switches||[]).length;i++){
      const s=st.level.switches[i]; if(!visible(s.x+s.w/2,camX,80))continue;
      put('lever',s.x+s.w/2,WY(s.y+s.h),16,Math.max(16,s.w),Math.max(16,s.h),st.switches[i].on?.25:-.25);
    }
    for(let i=0;i<(st.level.gates||[]).length;i++){
      const g=st.level.gates[i]; if(!visible(g.x+g.w/2,camX,100))continue;
      put('door',g.x+g.w/2,WY(g.y+g.h)+st.gates[i].anim*g.h*.9,12,Math.max(24,g.w*1.6),Math.max(30,g.h));
    }
    for(const b of st.pushBlocks||[]) if(visible(b.x+b.w/2,camX,100))
      put('crate',b.x+b.w/2,WY(b.y+b.h),18,b.w,b.h);
    for(let i=0;i<(st.level.swingLogs||[]).length;i++){
      const rr=computeSwingLogRect(st.level.swingLogs[i],t);
      if(!visible(rr.cx,camX,140))continue;
      put('pipe',rr.cx,WY(rr.cy+rr.h/2),16,rr.w,rr.h,rr.angle*.35,0,0xb07a4c);
    }
    for(const s of st.spinRocks||[]) if(visible(s.x,camX,140))
      put('ball',s.x,WY(s.y),22,s.r*2.2,s.r*2.2,t*3);
    // 岩石尖刺 / 天降落石 / 投射物
    for(const sp of st.level.spikes||[]) for(const tr of getSpikeTriangles(sp)){
      if(!visible(tr.x+tr.w/2,camX,120))continue;
      put('spikes',tr.x+tr.w/2,WY(tr.y+tr.h),12,tr.w+2,tr.h+2,0,0,0x9ec28e);
    }
    for(const f of st.level.falling||[]){
      const fr=computeFallingRect(f,t); if(fr.phase==='idle'||!visible(fr.x+fr.w/2,camX,140))continue;
      put(fr.kind==='rock'?'rock2':'bomb',fr.x+fr.w/2,WY(fr.y+fr.h),18,fr.w,fr.h,t*.8);
    }
    for(const q of st.projectiles||[]) if(visible(q.x,camX,80))
      put('ball',q.x,WY(q.y),24,q.r*2.2,q.r*2.2,t*8,0,0xa9e86b);
    // 怪兽 / 重甲兽（Quaternius 关卡资产）
    for(let i=0;i<(st.monsters||[]).length;i++){
      const m=st.monsters[i]; if(!m.alive)continue;
      const r=computeMonsterRect(st.level.monsters[i],t);
      if(!visible(r.x+r.w/2,camX,140))continue;
      put(st.level.monsters[i].kind==='flyer'?'bee':'enemy',r.x+r.w/2,WY(r.y+r.h),18,r.w*1.15,r.h*1.15,0,0,
          st.level.monsters[i].kind==='flyer'?0xffb0c0:0xc0a8e0);
    }
    for(let i=0;i<(st.beasts||[]).length;i++){
      const b=st.beasts[i]; if(!b.alive)continue;
      const r=computeBeastRect(st.level.beasts[i],t);
      if(!visible(r.x+r.w/2,camX,140))continue;
      put(st.level.beasts[i].kind==='patrol'?'crab':'enemy',r.x+r.w/2,WY(r.y+r.h),18,r.w*1.1,r.h*1.1,0,0,0xd8c0a8);
    }
    // 星星与终点旗
    for(const s of st.stars||[]){
      if(s.collected||!visible(s.x,camX,100))continue;
      const bob=Math.sin(t*3+s.phase)*3;
      put('star',s.x,WY(s.y+11)+bob,22,19,19,0,t*1.8,0xffe07a);
    }
    const ex=st.level.exit;
    put('flag',ex.x,WY(ex.y)-2,14,38,58,0,0,0xffd0a0);
    // 主角：四个 GLB 角色共享统一 1 米身高 / 朝向；除内置 Idle/Jump 外叠加程序化跑跳动作
    const sel=opt.selectedChar||0, ch=A.chars[sel];
    for(let i=0;i<A.chars.length;i++) A.chars[i].holder.visible=(i===sel);
    const pl=st.player, px=pl.x+pl.w/2, py=WY(pl.y+pl.h);
    if(ch){
      const dtA=Math.min(0.05,Math.max(0.001,opt.dt||0.016)), tm=opt.t||0;
      const speed=Math.abs(pl.vx||0), moving=speed>8, airborne=!pl.onGround;
      const dir=(pl.facing||0)>=0?1:-1;
      ch.play(airborne?'Jump':'Idle');
      ch.mixer.update(dtA);
      // 静态雕塑无骨骼：用前倾 + 弹跳 + 蹬地摇摆 + 挤压拉伸，让跑/跳/落地有可见的动作读感
      const an=ch.anim||(ch.anim={phase:0,runK:0,land:0,wasAir:false});
      if(airborne) an.wasAir=true;
      else if(an.wasAir){ an.wasAir=false; an.land=1; }
      an.land=Math.max(0,an.land-dtA/0.24);
      an.runK+=(((moving&&!airborne)?1:0)-an.runK)*Math.min(1,dtA*14);
      if(moving&&!airborne) an.phase+=dtA*(9.8+Math.min(5,speed*0.012));
      const ph=an.phase, mk=an.runK;
      let rz=0, ry=0, sx=1, sy=1, dy=0;
      const br=Math.sin(tm*2.2);
      dy+=br*1.0; sy+=br*0.016; sx-=br*0.008;                     // 待机呼吸起伏
      if(mk>0.01&&!airborne){
        dy+=Math.abs(Math.sin(ph))*7.6*mk;                        // 跑步弹跳
        rz+=-dir*(0.20+0.05*Math.abs(Math.sin(ph)))*mk;           // 朝行进方向前倾
        rz+=Math.sin(ph*2)*0.06*mk;                               // 蹬地前后摆
        ry+=Math.sin(ph)*0.22*mk;                                 // 躯干左右扭
        const sq=Math.sin(ph*2);
        sy+=sq*0.07*mk; sx-=sq*0.042*mk;                          // 触地压缩 / 腾起拉伸
      }
      if(airborne){
        const rising=(pl.vy||0)<0;
        sy*=rising?1.12:1.04; sx*=rising?0.93:0.975;
        rz+=-dir*(rising?0.075:0.035);
        dy+=rising?2.4:0;
      }
      if(an.land>0){
        const l=an.land*an.land;
        sy*=1-0.17*l; sx*=1+0.11*l; dy-=1.2*l;                    // 落地压缩回弹
      }
      ch.facing.rotation.y=dir>0?Math.PI/2:-Math.PI/2;
      ch.holder.position.set(px,py+dy,20);
      ch.holder.scale.set(64*sx,64*sy,64*sx);
      ch.holder.rotation.set(0,ry,rz);
    }
    r.render(sc,gameCam);
    return true;
  };
})();
