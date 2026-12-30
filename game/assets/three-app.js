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
    {id:'nailong',name:'奶龙',     file:'nailong.glb',card:'assets/characters/cards/nailong.png',desc:'奶黄圆润 · 橘色小角 · 奶萌表情'},
    {id:'monster',name:'怪兽伙伴', file:'monster.glb',card:'assets/characters/cards/monster.png',desc:'圆润有机 · 生物表皮 · 柔和眼睛'},
    {id:'chaorenqiang',name:'超人强',    file:'chaorenqiang.glb',card:'assets/characters/cards/chaorenqiang.png',desc:'蓝色眼罩 · 火焰金发 · 蓝金战衣'},
    {id:'bobi',       name:'波比',       file:'bobi.glb',       card:'assets/characters/cards/bobi.png',       desc:'蓝色冲天发 · 墨镜 · 蓝战衣'},
    {id:'zhuzhuxia',  name:'猪猪侠',     file:'zhuzhuxia.glb',  card:'assets/characters/cards/zhuzhuxia.png',  desc:'红色连帽战衣 · 黄额饰 · 金肚徽'}
  ];
  // 移动端/低端设备检测（与 index.html isMobileDevice 同口径）
  function detectMobile(){
    const ua=navigator.userAgent||'';
    if(/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|BlackBerry|IEMobile|Opera Mini|Windows Phone/i.test(ua)) return true;
    if(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1) return true;
    return navigator.maxTouchPoints>0&&!!(window.matchMedia&&window.matchMedia('(pointer:coarse)').matches);
  }
  const MOBILE=detectMobile();
  // 画质档位：2=桌面高画质（草地全密度、地形/角色 1024 阴影隔帧刷新）；1=移动端/中等（草密度 78%，1024 每 3 帧）；0=低档
  // 草叶一律不参与投影/接收阴影视图（草叶上亿级阴影采样是主要瓶颈，改由地形 AO+顶点色承担层次）
  const TIERS={
    2:{grass:1.00, fill:1.00, leafMin:5, leafSpan:4, bladeShadow:false, shadowMap:1024, shadowEvery:2, flower:1.05, dustMax:240},
    1:{grass:0.78, fill:0.78, leafMin:4, leafSpan:3, bladeShadow:false, shadowMap:1024, shadowEvery:3, flower:0.95, dustMax:160},
    0:{grass:0.52, fill:0.52, leafMin:3, leafSpan:2, bladeShadow:false, shadowMap:512,  shadowEvery:4, flower:0.75, dustMax:100}
  };
  const A={ready:false,error:null,looks:CHARS,chars:[],scene:null,renderer:null,mobile:MOBILE,tier:MOBILE?1:2,
           loader:new THREE.GLTFLoader(),_jumpTimer:0,_lastT:0,_selected:0,_frame:0};
  window.ThreeApp=A;
  const clamp01=v=>Math.max(0,Math.min(1,v));

  const loadCache=new Map();
  function load(url){
    if(!loadCache.has(url)) loadCache.set(url,A.loader.loadAsync(BASE+url));
    return loadCache.get(url);
  }
  // 关卡模型独立载入（不共用可变模板，不走角色缓存）；失败时由调用方跳过该模型
  const loadFresh=url=>A.loader.loadAsync(BASE+url);

  // ---------- 自动蒙皮：静态雕塑源模型无骨骼，按几何区域现场分配权重生成 22 骨骼骨架 ----------
  // 骨架：hips → waist → spine → chest → neck → head
  //       chest → clav(x±) → arm → fore → hand ; hips → thigh(x±) → shin → foot → toe
  // 关节比例按各角色模型实测（根空间：脚底 y=0、身高 1、正面 +Z、x 为横向；+x 记作 L 侧）
  const RIGS={
    minion: {crotchY:.215,hipY:.245,kneeY:.115,legX:.062,shoulderY:.472,armX0:.195,elbowX:.330,wristX:.40,armBand:.072,neckY:.800,spineY:.340,chestY:.420,waistY:.2925,ankleY:.055,toeY:.015},
    bean:   {crotchY:.325,hipY:.355,kneeY:.200,legX:.048,shoulderY:.530,armX0:.105,elbowX:.245,wristX:.32,armBand:.068,neckY:.655,spineY:.440,chestY:.480,waistY:.3975,ankleY:.055,toeY:.015},
    nailong:{crotchY:.155,hipY:.190,kneeY:.098,legX:.108,shoulderY:.470,armX0:.215,elbowX:.300,wristX:.360,armBand:.070,neckY:.590,spineY:.350,chestY:.440,waistY:.270,ankleY:.048,toeY:.015},
    monster:{crotchY:.155,hipY:.190,kneeY:.090,legX:.096,shoulderY:.475,armX0:.225,elbowX:.335,wristX:.38,armBand:.066,neckY:.560,spineY:.300,chestY:.400,waistY:.245,ankleY:.060,toeY:.015},
    chaorenqiang:{crotchY:.165,hipY:.195,kneeY:.100,legX:.075,shoulderY:.505,armX0:.155,elbowX:.265,wristX:.355,armBand:.075,armZ:.105,headFrom:.585,neckY:.640,spineY:.360,chestY:.450,waistY:.275,ankleY:.050,toeY:.015},
    bobi:   {crotchY:.105,hipY:.135,kneeY:.060,legX:.070,shoulderY:.395,armX0:.135,elbowX:.235,wristX:.320,armBand:.058,armZ:.075,headFrom:.455,neckY:.560,spineY:.300,chestY:.395,waistY:.215,ankleY:.032,toeY:.010},
    zhuzhuxia:{crotchY:.110,hipY:.140,kneeY:.065,legX:.082,shoulderY:.458,armX0:.150,elbowX:.265,wristX:.350,armBand:.060,headFrom:.515,neckY:.570,spineY:.320,chestY:.415,waistY:.235,ankleY:.036,toeY:.012}
  };
  const BONE_NAMES=['hips','waist','spine','chest','neck','head','clavL','armL','foreL','handL','clavR','armR','foreR','handR','thighL','shinL','footL','toeL','thighR','shinR','footR','toeR'];
  const sstep=(a,b,v)=>{ const t=Math.max(0,Math.min(1,(v-a)/(b-a))); return t*t*(3-2*t); };
  const lerp=(a,b,t)=>a+(b-a)*t;

  function buildPuppet(root,name){
    const S=RIGS[name]||RIGS.bean;
    let src=null; root.traverse(o=>{ if(!src&&o.isMesh) src=o; });
    if(!src||!src.geometry||!src.geometry.attributes||!src.geometry.attributes.position) return null;
    root.updateMatrixWorld(true);
    const geo=src.geometry.clone();
    geo.applyMatrix4(src.matrixWorld);              // 烘焙到角色根空间（脚底 y=0、身高 1）
    const P=geo.attributes.position, n=P.count;
    const si=new Uint16Array(n*4), sw=new Float32Array(n*4), W=new Float32Array(BONE_NAMES.length);
    // 躯干纵向链：6 个高度锚点之间的 5 段平滑过渡（ hips/waist/spine/chest/neck/head ）
    const T=[S.hipY,S.waistY,S.spineY,S.chestY,S.neckY-0.06,S.neckY+0.03];
    const tf=[];
    for(let k=0;k<5;k++){
      const mid=(T[k]+T[k+1])*0.5, half=Math.max(0.016,(T[k+1]-T[k])*0.35);
      tf.push([mid-half,mid+half]);
    }
    for(let i=0;i<n;i++){
      const x=P.getX(i), y=P.getY(i), z=P.getZ(i), ax=Math.abs(x);
      // 手臂权重：肩高带 + 锁骨/上臂/前臂/手掌横向平滑过渡
      const band=1-sstep(S.armBand,S.armBand+0.035,Math.abs(y-S.shoulderY));
      const zGate=S.armZ?(1-sstep(S.armZ,S.armZ+0.04,Math.abs(z))):1;   // 贴图模型：排除同高度的大脸颊/头部外壳
      let wArm=sstep(S.armX0-0.055,S.armX0+0.02,ax)*band*zGate;
      if(S.headFrom&&y>=S.headFrom) wArm=0;
      const wLeg=1-sstep(S.crotchY-0.02,S.hipY+0.025,y);     // 腿部（裆以下）
      const torso=Math.max(0,1-wArm-wLeg);
      W.fill(0);
      const f0=sstep(tf[0][0],tf[0][1],y), f1=sstep(tf[1][0],tf[1][1],y), f2=sstep(tf[2][0],tf[2][1],y);
      const f3=sstep(tf[3][0],tf[3][1],y), f4=sstep(tf[4][0],tf[4][1],y);
      W[0]=torso*(1-f0); W[1]=torso*f0*(1-f1); W[2]=torso*f1*(1-f2);
      W[3]=torso*f2*(1-f3); W[4]=torso*f3*(1-f4); W[5]=torso*f4;
      if(wArm>0){
        const g0=sstep(S.armX0+0.005,S.armX0+0.065,ax);      // clav → arm
        const g1=sstep(S.elbowX-0.035,S.elbowX+0.045,ax);    // arm → fore
        const g2=sstep(S.wristX-0.025,S.wristX+0.025,ax);    // fore → hand
        const c=wArm*(1-g0), u=wArm*g0*(1-g1), f=wArm*g1*(1-g2), h=wArm*g2;
        if(x>=0){ W[6]+=c; W[7]+=u; W[8]+=f; W[9]+=h; }
        else    { W[10]+=c; W[11]+=u; W[12]+=f; W[13]+=h; }
      }
      if(wLeg>0){
        const k=sstep(S.kneeY-0.035,S.kneeY+0.040,y);        // shin → thigh
        const a=sstep(S.ankleY-0.018,S.ankleY+0.022,y);      // foot → shin
        const toe=(1-sstep(S.toeY-0.006,S.toeY+0.012,y))*sstep(0.008,0.035,z);
        const th=wLeg*a*k, sh=wLeg*a*(1-k), ft=wLeg*(1-a)*(1-toe), tt=wLeg*(1-a)*toe;
        const rl=sstep(-0.025,0.025,x);                      // 裆中线左右平滑混合，分腿不撕裂
        W[14]+=th*rl; W[15]+=sh*rl; W[16]+=ft*rl; W[17]+=tt*rl;
        W[18]+=th*(1-rl); W[19]+=sh*(1-rl); W[20]+=ft*(1-rl); W[21]+=tt*(1-rl);
      }
      // 取最大 4 个影响并归一化（GPU 蒙皮上限 4）
      let a=-1,b=-1,c=-1,d=-1,wa=0,wb=0,wc=0,wd=0;
      for(let k=0;k<W.length;k++){
        const v=W[k]; if(v<=0.0005) continue;
        if(v>wa){ d=c; wd=wc; c=b; wc=wb; b=a; wb=wa; a=k; wa=v; }
        else if(v>wb){ d=c; wd=wc; c=b; wc=wb; b=k; wb=v; }
        else if(v>wc){ d=c; wd=wc; c=k; wc=v; }
        else if(v>wd){ d=k; wd=v; }
      }
      const sum=wa+wb+wc+wd||1, o=i*4;
      si[o]=a<0?0:a; sw[o]=wa/sum;
      si[o+1]=b<0?0:b; sw[o+1]=wb/sum;
      si[o+2]=c<0?0:c; sw[o+2]=wc/sum;
      si[o+3]=d<0?0:d; sw[o+3]=wd/sum;
    }
    geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(si,4));
    geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(sw,4));
    const bone={};
    const mk=n=>{ const bb=new THREE.Bone(); bb.name=n; bone[n]=bb; return bb; };
    const hips=mk('hips'); hips.position.set(0,S.hipY,0);
    const waist=mk('waist'); waist.position.set(0,S.waistY-S.hipY,0); hips.add(waist);
    const spine=mk('spine'); spine.position.set(0,S.spineY-S.waistY,0); waist.add(spine);
    const chest=mk('chest'); chest.position.set(0,S.chestY-S.spineY,0); spine.add(chest);
    const neck=mk('neck'); neck.position.set(0,S.neckY-S.chestY,0); chest.add(neck);
    const head=mk('head'); head.position.set(0,0.065,0); neck.add(head);
    const mkArm=(sx,clav,arm,fore,hand)=>{
      const c=mk(clav); c.position.set(sx*(S.armX0-0.045),S.shoulderY-S.chestY,0); chest.add(c);
      const a=mk(arm); a.position.set(sx*0.045,0,0); c.add(a);
      const f=mk(fore); f.position.set(sx*(S.elbowX-S.armX0),0,0); a.add(f);
      const h=mk(hand); h.position.set(sx*(S.wristX-S.elbowX),0,0); f.add(h);
    };
    mkArm(1,'clavL','armL','foreL','handL'); mkArm(-1,'clavR','armR','foreR','handR');
    const mkLeg=(sx,thigh,shin,foot,toe)=>{
      const t=mk(thigh); t.position.set(sx*S.legX,0,0); hips.add(t);
      const s2=mk(shin); s2.position.set(0,S.kneeY-S.hipY,0); t.add(s2);
      const f=mk(foot); f.position.set(0,S.ankleY-S.kneeY,0); s2.add(f);
      const o=mk(toe); o.position.set(0,S.toeY-S.ankleY,0.045); f.add(o);
    };
    mkLeg(1,'thighL','shinL','footL','toeL'); mkLeg(-1,'thighR','shinR','footR','toeR');
    const skel=new THREE.Skeleton(BONE_NAMES.map(nm=>bone[nm]));
    const sk=new THREE.SkinnedMesh(geo,src.material);
    sk.frustumCulled=false; sk.castShadow=true; sk.receiveShadow=true;
    sk.add(hips);
    root.clear(); root.add(sk);
    sk.updateMatrixWorld(true);
    sk.bind(skel);
    return {mesh:sk,bone,spec:S};
  }

  // ---------- 程序化骨架姿态：待机站姿 / 奔跑摆臂迈腿 / 跳跃团身蹬腿 / 落地屈膝 ----------
  const AX=new THREE.Vector3(1,0,0), AZ=new THREE.Vector3(0,0,1);
  const _qa=new THREE.Quaternion(), _qb=new THREE.Quaternion();
  function armQuat(bone,side,lower,swing){          // 先把平举的手臂放下，再前后摆
    _qa.setFromAxisAngle(AX,swing);
    _qb.setFromAxisAngle(AZ,side>0?-lower:lower);
    bone.quaternion.copy(_qa).multiply(_qb);
  }
  // p:{runK,airK,landK,phase,t,rising,airT}
  function posePuppet(ch,p){
    const b=ch.bone; if(!b) return;
    const rk=p.runK||0, ak=p.airK||0, lk=p.landK||0, t=p.t||0;
    // —— 手臂：low=从 T 姿势放下的角（0=平举，π/2=贴身）；swing>0 向后；el=屈肘 ——
    // —— 腿：F>0 大腿前摆；K>0 屈膝；f=踝关节；t=脚趾 ——
    const br=Math.sin(t*1.75), br2=Math.sin(t*2.3+0.7), sw=Math.sin(t*1.05), wt=Math.sin(t*0.72);
    const P={
      lowL:1.28+0.022*br, lowR:1.28-0.022*br,
      swL:0.04+0.045*sw+0.018*Math.sin(t*1.05-0.6),
      swR:0.04-0.045*sw+0.018*Math.sin(t*1.05-0.85),
      elL:0.30+0.05*Math.sin(t*1.75-0.4), elR:0.30+0.05*Math.sin(t*1.75-0.65),
      FL:0.015+0.010*br, FR:-0.015+0.010*br2,
      KL:0.07+0.018*br, KR:0.07+0.018*br2,
      fL:-0.055+0.010*br, fR:-0.055+0.010*br2, tL:0.005, tR:0.005,
      hpX:0.012+0.010*br, hpY:0.025*wt, hpZ:0.020*wt,
      waX:-0.006*br, waY:-0.012*wt, waZ:-0.014*wt,
      spX:0.025*br+0.008*br2, spY:-0.018*sw, spZ:-0.014*wt,
      chX:0.024*br-0.010*br2, chY:0.028*sw, chZ:-0.008*wt,
      nkX:-0.012*br, nkY:-0.010*sw, nkZ:0.006*wt,
      hdX:-0.022*br-0.006*br2, hdY:-0.014*sw, hdZ:0.008*wt,
      clLX:0.010*br2, clLY:0.012*sw, clLZ:0.020*br,
      clRX:0.010*br2, clRY:-0.012*sw, clRZ:-0.020*br,
      haLX:0.05+0.04*br, haLY:0.02*sw, haLZ:0.08,
      haRX:0.05+0.04*br, haRY:-0.02*sw, haRZ:-0.08,
      bob:0.003*br
    };
    const blend=(src,k)=>{ for(const key in src) P[key]=lerp(P[key],src[key],k); };
    if(rk>0.001){
      const ph=p.phase||0, s=Math.sin(ph), s2=Math.sin(2*ph);
      // 非对称步态驱动：前摆加速、摆腿回收期集中屈膝
      const F=q=>0.68*Math.sin(q)+0.10*Math.sin(2*q);
      const K=q=>0.14+1.25*Math.pow(Math.max(0,Math.sin(q+2.45)),1.35)+0.14*Math.max(0,-Math.sin(q));
      const FLr=F(ph), FRr=F(ph+Math.PI), KLr=K(ph), KRr=K(ph+Math.PI);
      const pushL=Math.max(0,-s), pushR=Math.max(0,s);
      blend({
        lowL:1.02+0.03*s, lowR:1.02-0.03*s,
        swL:-0.34+0.88*Math.sin(ph-0.20), swR:-0.34-0.88*Math.sin(ph-0.20),
        elL:1.18+0.34*Math.sin(ph-0.75), elR:1.18-0.34*Math.sin(ph-0.75),
        FL:FLr, FR:FRr, KL:KLr, KR:KRr,
        fL:-0.78*(KLr-FLr)-0.24*pushL, fR:-0.78*(KRr-FRr)-0.24*pushR,
        tL:0.38*pushL, tR:0.38*pushR,
        hpX:0.05+0.025*s2, hpY:0.12*s, hpZ:0.055*s,
        waX:0.06+0.02*s2, waY:0.05*s, waZ:0.025*s,
        spX:0.20+0.025*Math.sin(2*ph+0.4), spY:-0.13*Math.sin(ph+0.2), spZ:0.032*s,
        chX:0.10+0.026*Math.sin(2*ph+0.8), chY:-0.38*s-0.05*s2, chZ:-0.015*s,
        nkX:-0.07-0.015*s2, nkY:0.10*s, nkZ:-0.01*s,
        hdX:-0.12-0.015*s2, hdY:0.22*s, hdZ:0.01*s,
        clLX:0.04+0.03*Math.cos(ph), clLY:0.05*s, clLZ:0.06+0.07*Math.sin(ph-0.1),
        clRX:0.04-0.03*Math.cos(ph), clRY:-0.05*s, clRZ:-0.06-0.07*Math.sin(ph-0.1),
        haLX:0.16*Math.sin(ph-1.1), haLY:0.10*Math.cos(ph-0.9), haLZ:0.12+0.08*Math.sin(ph-1.0),
        haRX:0.16*Math.sin(ph+Math.PI-1.1), haRY:-0.10*Math.cos(ph-0.9), haRZ:-0.12-0.08*Math.sin(ph+Math.PI-1.0),
        bob:0.020*Math.cos(2*ph-0.4)
      },rk);
    }
    if(ak>0.001){
      // 用滞空时长平滑衔接起跳团身 → 顶点 → 下落伸腿，而非硬切换布尔
      const airT=p.airT!==undefined?p.airT:0.25;
      const up=clamp01(airT/0.10), desc=clamp01((airT-0.30)/0.32+(p.rising?0:0.45));
      const J=(a,c)=>lerp(lerp(0.05,a,up),c,desc);
      blend({
        lowL:J(-0.36,0.62), lowR:J(-0.24,0.70),
        swL:J(-0.42,-0.12), swR:J(0.44,-0.12),
        elL:J(0.32,0.55), elR:J(0.42,0.55),
        FL:J(0.98,-0.12), FR:J(-0.45,0.46),
        KL:J(1.28,0.62), KR:J(0.38,0.82),
        fL:J(-0.30,0.12), fR:J(-0.22,0.10),
        tL:J(0.25,0.02), tR:J(0.22,0.02),
        hpX:J(-0.04,0.08), hpY:J(0.06,-0.04), hpZ:J(0.03,0.02),
        waX:J(-0.03,0.05), waY:0, waZ:0,
        spX:J(-0.08,0.14), spY:0, spZ:0,
        chX:J(-0.05,0.08), chY:J(0.10,-0.06), chZ:0,
        nkX:J(0.03,-0.04), nkY:0, nkZ:0,
        hdX:J(0.05,-0.10), hdY:0, hdZ:0,
        clLX:0.14, clLY:0, clLZ:J(0.18,0.12),
        clRX:0.14, clRY:0, clRZ:J(-0.18,-0.12),
        haLX:J(-0.12,0.10), haLY:0, haLZ:J(-0.10,0.12),
        haRX:J(-0.12,0.10), haRY:0, haRZ:J(0.10,-0.12),
        bob:J(0.012,-0.008)
      },ak);
    }
    if(lk>0.001){
      blend({
        lowL:1.05, lowR:1.05, swL:-0.55, swR:-0.55,
        elL:0.75, elR:0.75, FL:0.52, FR:0.52, KL:1.15, KR:1.15,
        fL:-0.52, fR:-0.52, tL:0.08, tR:0.08,
        hpX:0.10, hpY:0, hpZ:0, waX:0.10, waY:0, waZ:0,
        spX:0.30, spY:0, spZ:0, chX:0.16, chY:0, chZ:0,
        nkX:-0.08, nkY:0, nkZ:0, hdX:-0.18, hdY:0, hdZ:0,
        clLX:0.08, clLY:0, clLZ:0.05, clRX:0.08, clRY:0, clRZ:-0.05,
        haLX:0.12, haLY:0, haLZ:0.10, haRX:0.12, haRY:0, haRZ:-0.10,
        bob:-0.030
      },lk);
    }
    armQuat(b.armL,1,P.lowL,P.swL); armQuat(b.armR,-1,P.lowR,P.swR);
    const splay=0.015+0.025*rk;
    b.clavL.rotation.set(P.clLX,P.clLY,P.clLZ); b.clavR.rotation.set(P.clRX,P.clRY,P.clRZ);
    b.foreL.rotation.set(0,-P.elL,0); b.foreR.rotation.set(0,P.elR,0);
    b.handL.rotation.set(P.haLX,P.haLY,P.haLZ); b.handR.rotation.set(P.haRX,P.haRY,P.haRZ);
    b.thighL.rotation.set(-P.FL,0,-splay); b.thighR.rotation.set(-P.FR,0,splay);
    b.shinL.rotation.set(P.KL,0,0); b.shinR.rotation.set(P.KR,0,0);
    b.footL.rotation.set(P.fL,0,0); b.footR.rotation.set(P.fR,0,0);
    b.toeL.rotation.set(P.tL,0,0); b.toeR.rotation.set(P.tR,0,0);
    b.hips.rotation.set(P.hpX,P.hpY,P.hpZ);
    b.waist.rotation.set(P.waX,P.waY,P.waZ);
    b.spine.rotation.set(P.spX,P.spY,P.spZ);
    b.chest.rotation.set(P.chX,P.chY,P.chZ);
    b.neck.rotation.set(P.nkX,P.nkY,P.nkZ);
    b.head.rotation.set(P.hdX,P.hdY,P.hdZ);
    const S=ch.spec||(ch.puppet&&ch.puppet.spec);
    if(S) b.hips.position.y=S.hipY+P.bob;
  }
  A.posePuppet=posePuppet;   // 供卡片图生成/测试直接摆姿态

  // 每个角色是一个独立 GLB：1 米高、脚底 y=0、正面朝 +Z；现场生成蒙皮骨架驱动动作
  async function assemble(info){
    const g=await A.loader.loadAsync(CHAR_BASE+info.file);
    const root=g.scene;
    // 角色 PBR 贴图各向异性拉满：斜视/远近视角下衣料、护具与眼睛保持锐利
    root.traverse(o=>{
      if(!o.isMesh||!o.material) return;
      for(const k of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap']){
        const tex=o.material[k];
        if(tex&&tex.isTexture) tex.anisotropy=A.maxAniso||8;
      }
    });
    const facing=new THREE.Group();
    const holder=new THREE.Group();
    facing.add(root); holder.add(facing);
    holder.position.set(0,0,20);
    const puppet=buildPuppet(root,info.id);
    if(puppet){
      let cur='';
      const play=nm=>{cur=nm;};
      play('Idle');
      return {holder,facing,root,puppet,bone:puppet.bone,mixer:{update(){}},actions:{},play,info,get current(){return cur;}};
    }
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

  // 画质档位切换（0 低 / 1 移动端默认 / 2 桌面高）：阴影贴图尺寸、草叶是否投影、阴影刷新频率
  A.setTier=function(t){
    t=Math.max(0,Math.min(2,t|0));
    A.tier=t;
    const T=TIERS[t], kl=A._keyLight;
    if(kl){
      if(kl.shadow.mapSize.x!==T.shadowMap){
        if(kl.shadow.map) { kl.shadow.map.dispose(); kl.shadow.map=null; }
        kl.shadow.mapSize.set(T.shadowMap,T.shadowMap);
      }
      kl.shadow.needsUpdate=true;
    }
    if(A.renderer) A.renderer.shadowMap.autoUpdate=(T.shadowEvery<=1);
    A._shadowEvery=T.shadowEvery;
    clearPlatformCache();          // 档位变化时静态草地平台按新密度重建（按需、不逐帧）
    A._tierApplied=t;
    return T;
  };
  A.qualityInfo=function(){ return {tier:A.tier,mobile:MOBILE,cfg:TIERS[A.tier]}; };
  A.init=async function(canvas,opts){
    if(A.ready) return true;
    if(A._promise) return A._promise;
    A._promise=(async()=>{
      try{
        // 不保留绘图缓冲（每帧由我们自行清屏重绘，保留只会让浏览器多做一次整帧拷贝，桌面端开销明显）
        A.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,
          powerPreference:'high-performance',preserveDrawingBuffer:false});
        A.renderer.setPixelRatio(1);
        A.renderer.outputEncoding=THREE.sRGBEncoding;
        A.renderer.toneMapping=THREE.ACESFilmicToneMapping;
        A.renderer.toneMappingExposure=0.82;
        A.renderer.shadowMap.enabled=true;
        A.renderer.shadowMap.type=THREE.PCFShadowMap;
        A.renderer.autoClear=false;
        A.maxAniso=Math.min(16,(A.renderer.capabilities&&A.renderer.capabilities.getMaxAnisotropy)?A.renderer.capabilities.getMaxAnisotropy():4);
        const pmrem=new THREE.PMREMGenerator(A.renderer);
        A.scene=new THREE.Scene();
        A.scene.environment=pmrem.fromScene(new THREE.RoomEnvironment(),0.04).texture;
        // 深蓝黑夜空下的冷月光：暖影棚色彩在 renderStudio 中恢复
        const hemi=new THREE.HemisphereLight(0x8ea4dc,0x121828,0.48);
        A.scene.add(hemi); A._hemiLight=hemi;
        const key=new THREE.DirectionalLight(0xdde7ff,0.95);
        key.position.set(55,80,65); key.castShadow=true;
        key.shadow.mapSize.set(2048,2048);
        key.shadow.camera.left=-480; key.shadow.camera.right=480;
        key.shadow.camera.top=340; key.shadow.camera.bottom=-260;
        key.shadow.camera.near=20; key.shadow.camera.far=900;
        key.shadow.bias=-0.0004; key.shadow.normalBias=0.5; key.shadow.radius=3.5;
        A.renderer.shadowMap.autoUpdate=true;
        A.scene.add(key); A.scene.add(key.target); A._keyLight=key;
        const fill=new THREE.DirectionalLight(0x8fa8e8,0.26); fill.position.set(-45,35,50); A.scene.add(fill);
        const rim=new THREE.DirectionalLight(0x9fb4e6,0.42); rim.position.set(-50,55,-60); A.scene.add(rim);
        A._fillLight=fill; A._rimLight=rim;
        A._tierApplied=-1;
        A.setTier(A.tier);
        const base=new THREE.Mesh(new THREE.CylinderGeometry(11.5,12,1.4,36),
          new THREE.MeshStandardMaterial({color:0x1b1829,roughness:0.92,metalness:0.05}));
        base.position.set(0,-0.7,20); base.receiveShadow=true; A.scene.add(base);
        A.studioBase=base;
        A.gameRoot=new THREE.Group(); A.scene.add(A.gameRoot); A.gameRoot.visible=false;
        // v1.9 懒加载：启动时只解析当前选中的角色，其余角色等首屏可交互后逐个后台补齐。
        // 旧版 Promise.all 同时解析 7 个 10~15MB 的 GLB，主线程会冻住 2~4 秒（卡顿 + 画质档位误降导致闪屏）。
        A.chars=new Array(CHARS.length).fill(null);
        A.charsLoaded=0;
        let first=(opts&&Number.isFinite(opts.first))?opts.first|0:0;
        first=Math.max(0,Math.min(CHARS.length-1,first));
        const c0=await loadChar(first);
        if(!c0) throw new Error('character failed to load: '+CHARS[first].id);
        A.ready=true;
        // 后台补齐其余角色：每载入一个都让出主线程，绝不与首屏渲染/开场动画抢时间
        (async()=>{
          await new Promise(r=>setTimeout(r,1400));
          const order=CHARS.map((_,i)=>i).filter(i=>i!==first)
            .sort((a,b)=>Math.abs(a-first)-Math.abs(b-first));
          for(const i of order){
            if(A.chars[i]) continue;
            await idleGap();
            if(A.chars[i]) continue;
            try{ await loadChar(i); }catch(e){ console.warn('[ThreeApp] char load failed',CHARS[i].id,e); }
            await idleGap();
          }
          A.allCharsLoaded=A.chars.every(Boolean);
        })();
        return true;
      }catch(e){ A.error=String(e&&e.stack||e); console.error('[ThreeApp] init failed',e); return false; }
    })();
    return A._promise;
  };

  // ---------- 角色按需加载（v1.9） ----------
  // 单角色：解析 GLB + 生成 22 骨蒙皮并挂入场景；同索引并发调用共享同一 promise
  function loadChar(i){
    i=i|0;
    if(A.chars[i]) return Promise.resolve(A.chars[i]);
    const slots=A._charLoading||(A._charLoading={});
    if(slots[i]) return slots[i];
    slots[i]=assemble(CHARS[i]).then(c=>{
      A.chars[i]=c; A.charsLoaded=(A.charsLoaded||0)+1;
      c.holder.visible=false;
      if(A.scene) A.scene.add(c.holder);
      delete slots[i];
      return c;
    },e=>{ delete slots[i]; throw e; });
    return slots[i];
  }
  function idleGap(){
    return new Promise(r=>{
      if(typeof window.requestIdleCallback==='function') window.requestIdleCallback(()=>r(),{timeout:500});
      else setTimeout(r,140);
    });
  }
  // 供页面/测试显式请求某个角色：切换角色、进入角色选择、进入关卡前调用
  A.ensureChar=function(i){
    // init 完成前（A.chars 还是空数组/场景未建）不处理，boot 时会按当时的 selectedChar 加载
    if(!A.scene||!A.chars||A.chars.length!==CHARS.length) return Promise.resolve(null);
    return loadChar(i).catch(()=>null);
  };
  A.charReady=function(i){ return !!(A.chars&&A.chars[i]); };
  A.loadedCount=function(){ return (A.chars||[]).filter(Boolean).length; };
  A.allCharsLoaded=false;

  // 角色选择：单独大图展示当前选中角色，点击卡片即切换；Jump 动画可点按钮/卡片触发
  A.triggerJump=function(){ A._jumpTimer=0.9; };
  A.renderStudio=function(selected,W,H,t){
    if(!A.ready||!A.renderer) return false;
    // 选中的角色还没解析完：立刻触发加载，本帧交回页面用 2D 程序化影棚兜底（不显示空舞台）
    if(!A.chars[selected]){ A.ensureChar(selected); return false; }
    const r=A.renderer, sc=A.scene;
    const dt=Math.min(0.05,Math.max(0,t-(A._lastT||t))); A._lastT=t;
    A._selected=selected;
    A.gameRoot.visible=false; A.studioBase.visible=true;
    // 从关卡柔光切回影棚布光，避免关卡跟随光影响角色预览卡片
    const kl=A._keyLight;
    if(kl){
      kl.position.set(55,80,65); kl.target.position.set(0,0,0); kl.target.updateMatrixWorld();
      kl.color.set(0xfff1dc); kl.intensity=0.95; kl.shadow.camera.left=-32; kl.shadow.camera.right=32;
      kl.shadow.camera.top=42; kl.shadow.camera.bottom=-12;
      kl.shadow.camera.near=10; kl.shadow.camera.far=200; kl.shadow.bias=-0.0006;
      kl.shadow.camera.updateProjectionMatrix();
    }
    if(A._hemiLight){
      A._hemiLight.color.set(0xa8b8e8); A._hemiLight.groundColor.set(0x241c34);
      A._hemiLight.intensity=0.35;
    }
    if(A._rw!==W||A._rh!==H){ r.setSize(W,H,false); A._rw=W; A._rh=H; }
    r.setScissorTest(true);
    r.setClearColor(0x0e0e17,1);
    r.setViewport(0,0,W,H); r.setScissor(0,0,W,H);
    r.clear(true,true,true);
    A._frame++;
    if(A._shadowEvery>1){ r.shadowMap.autoUpdate=false; r.shadowMap.needsUpdate=(A._frame%A._shadowEvery)===0; }
    const stageY=Math.round(H*0.53), stageH=Math.round(H*0.40);
    r.setViewport(0,stageY,W,stageH); r.setScissor(0,stageY,W,stageH);
    r.clear(true,true,true);
    const cam=new THREE.PerspectiveCamera(36,W/stageH,5,300);
    cam.position.set(0,22,95); cam.lookAt(0,20,20); cam.updateProjectionMatrix();
    A.chars.forEach((c,i)=>{
      if(!c) return;
      c.holder.visible=(i===selected);
      c.holder.position.set(0,0,20);
      c.holder.scale.setScalar(CHAR_H);
      c.holder.rotation.set(0,0,0);
      c.facing.rotation.y=0;
    });
    const ch=A.chars[selected];
    if(ch){
      // 蒙皮骨架驱动：待机站姿（呼吸/轻摇）+ 点击「跳跃预览」的 起跳蹬伸→腾空团身→落地屈膝
      const tm=Number.isFinite(t)?t:0;
      let hop=0, stretch=0, airK=0, landK=0, rising=false;
      if(A._jumpTimer>0){
        A._jumpTimer-=dt;
        const jp=clamp01(1-Math.max(0,A._jumpTimer)/0.9);
        hop=Math.sin(Math.PI*jp)*4.8;                              // 腾空（约 14% 身高）
        stretch=jp<0.14?jp/0.14*0.06
          :jp<0.74?0.05*Math.sin(Math.PI*(jp-0.14)/0.60)
          :-0.11*Math.sin(Math.PI*(jp-0.74)/0.26);                 // 起跳拉升 → 落地压缩
        if(jp<0.80){ airK=Math.min(1,Math.sin(Math.PI*Math.min(1,jp/0.80))*2.4); rising=jp<0.40; }
        if(A._jumpTimer<=0) ch._land=1;                            // 落地冲击（供屈膝缓冲）
        ch.play('Jump');
      } else {
        const br=Math.sin(tm*2.1);
        stretch=br*0.022;                                          // 待机呼吸
        hop=0.5*(0.5-0.5*Math.cos(tm*2.1));                        // 轻微上下浮动
        if(ch._land>0){ ch._land=Math.max(0,ch._land-dt/0.26); landK=ch._land*ch._land; }
        ch.play('Idle');
      }
      ch.mixer.update(dt);
      const sway=A._jumpTimer>0?0:Math.sin(tm*1.05)*0.035;         // 待机左右轻摇
      const pitch=A._jumpTimer>0?0:Math.sin(tm*0.82+0.6)*0.02;
      ch.holder.position.set(0,hop,20);
      ch.holder.scale.set(CHAR_H*(1-stretch*0.5),CHAR_H*(1+stretch),CHAR_H*(1-stretch*0.5));
      ch.holder.rotation.set(pitch,0,sway);
      posePuppet(ch,{runK:0,airK,landK,phase:0,t:tm,rising,airT:A._jumpTimer>0?0.9-Math.max(0,A._jumpTimer):0});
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
        initTextures();
        restylePlatform(A.models.plat);   // 土基换成深色风化泥土/岩 PBR
        restyleSpikes(A.models.spikes);   // 铁刺底座氧化、尖端磨损钢反光
        A.gameReady=true; return true;
      }catch(e){ A.gameError=true; console.error('[ThreeApp] game init failed',e); return false; }
    })();
    return A._gamePromise;
  };
  // 平台土基重着色：深色风化土/岩 PBR（贴图+粗糙度+法线），与接缝泥土融为一体
  function restylePlatform(info){
    if(!info) return;
    initTextures();
    let mesh=null; info.g.traverse(o=>{ if(!mesh&&o.isMesh) mesh=o; });
    if(!mesh) return;
    const geo=mesh.geometry, pos=geo.attributes.position, nor=geo.attributes.normal;
    if(!pos||!nor) return;
    geo.computeBoundingBox();
    const bb=geo.boundingBox, minY=bb.min.y, H=Math.max(0.001,bb.max.y-minY);
    const cols=new Float32Array(pos.count*3);
    // 顶点色作为地层明暗调制（中性倍率），基色由风化土 PBR 贴图提供
    const cTop=new THREE.Color(0xa89886), cRim=new THREE.Color(0xc2b3a0),
          cRockTop=new THREE.Color(0xd2c6b8), cRockBot=new THREE.Color(0x8c8074), c=new THREE.Color();
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i), ny=nor.getY(i);
      const yN=(y-minY)/H;
      const noise=0.90+0.14*Math.sin(x*7.3+z*5.1+y*3.7);
      if(ny>0.55){
        const patch=0.5+0.5*Math.sin(x*0.11+z*0.13)*Math.cos(x*0.07-z*0.09);
        c.copy(cTop).lerp(cRim,patch*0.35);
      } else if(ny>0.12){
        c.copy(cRim).lerp(cTop,((ny-0.12)/0.43)*0.45);
      } else {
        const band=0.5+0.5*Math.sin(yN*11+x*1.7+z*1.3);
        c.copy(cRockBot).lerp(cRockTop,Math.min(1,Math.max(0,yN*0.72+band*0.30)));
        if(ny<-0.55) c.lerp(cRockBot,0.50);
        if(yN>0.82) c.lerp(cRim,((yN-0.82)/0.18)*0.45);
      }
      c.multiplyScalar(noise);
      cols[i*3]=c.r; cols[i*3+1]=c.g; cols[i*3+2]=c.b;
    }
    geo.setAttribute('color',new THREE.BufferAttribute(cols,3));
    const rep=(tex)=>{ const t=tex.clone(); t.repeat.set(3,2); t.needsUpdate=true; return t; };
    mesh.material=new THREE.MeshStandardMaterial({
      map:rep(PBR.soil.map),roughnessMap:rep(PBR.soil.roughnessMap),normalMap:rep(PBR.soil.normalMap),
      color:0xb6a48e,vertexColors:true,roughness:.95,metalness:0,envMapIntensity:.08,side:THREE.DoubleSide});
  }
  // 铁刺渐变：氧化深底 → 磨亮钢尖，保留碰撞匹配外形，仅加强金属质感与明度层次
  function restyleSpikes(info){
    if(!info||!PBR.iron) return;
    info.g.traverse(o=>{
      if(!o.isMesh||!o.geometry||!o.geometry.attributes.position) return;
      const pos=o.geometry.attributes.position;
      o.geometry.computeBoundingBox();
      const bb=o.geometry.boundingBox, h=Math.max(.001,bb.max.y-bb.min.y);
      const cols=new Float32Array(pos.count*3);
      const base=new THREE.Color(0x1f1712), mid=new THREE.Color(0x6f5e4c), tip=new THREE.Color(0xf5f0e4), c=new THREE.Color();
      for(let i=0;i<pos.count;i++){
        const u=Math.max(0,Math.min(1,(pos.getY(i)-bb.min.y)/h));
        const k=Math.pow(u,1.9);
        c.copy(base).lerp(mid,Math.min(1,u*2.2)).lerp(tip,k);
        cols[i*3]=c.r; cols[i*3+1]=c.g; cols[i*3+2]=c.b;
      }
      o.geometry.setAttribute('color',new THREE.BufferAttribute(cols,3));
      o.material=new THREE.MeshStandardMaterial({vertexColors:true,
        roughnessMap:PBR.iron.roughnessMap,normalMap:PBR.iron.normalMap,
        roughness:.32,metalness:.72,envMapIntensity:.78,
        emissive:new THREE.Color(0x4a5878),emissiveIntensity:.24,side:THREE.DoubleSide});
    });
  }

  // ---------- 程序化 PBR 贴图（512×512，确定性种子，init 时生成一次） ----------
  function mulberry(seed){ let a=seed>>>0; return ()=>{ a=(a+0x6D2B79F5)>>>0;
    let t=Math.imul(a^(a>>>15),1|a); t=(t+Math.imul(t^(t>>>7),61|t))^t;
    return ((t^(t>>>14))>>>0)/4294967296; }; }
  function noise2(seed){
    const rnd=mulberry(seed), N=64, g=new Float32Array(N*N);
    for(let i=0;i<g.length;i++) g[i]=rnd();
    const at=(x,y)=>g[((y%N)+N)%N*N+((x%N)+N)%N];
    return (x,y)=>{ const xi=Math.floor(x), yi=Math.floor(y), fx=x-xi, fy=y-yi;
      const u=fx*fx*(3-2*fx), v=fy*fy*(3-2*fy);
      return lerp(lerp(at(xi,yi),at(xi+1,yi),u),lerp(at(xi,yi+1),at(xi+1,yi+1),u),v); };
  }
  const TX=1024, TS=TX/512;   // 1024² 高清程序化 PBR 贴图（绘制坐标按 512 基准 ×TS 放大）
  function mkCanvas(){ const c=document.createElement('canvas'); c.width=c.height=TX; return c; }
  function texFrom(canvas,srgb){
    const t=new THREE.CanvasTexture(canvas);
    t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=A.maxAniso||4;
    if(srgb) t.encoding=THREE.sRGBEncoding;
    return t;
  }
  function packPBR(albC,rghC,hgtC,normalScale){
    const hw=hgtC.getContext('2d').getImageData(0,0,TX,TX).data;
    const h=new Float32Array(TX*TX);
    for(let i=0;i<h.length;i++) h[i]=(hw[i*4]-128)/128;
    const nC=mkCanvas(), nCtx=nC.getContext('2d'), img=nCtx.createImageData(TX,TX), nd=img.data;
    const k=(normalScale||2.2)/TS;
    for(let y=0;y<TX;y++) for(let x=0;x<TX;x++){
      const i=(y*TX+x)*4;
      let nx=(h[y*TX+((x-1+TX)%TX)]-h[y*TX+((x+1)%TX)])*k;
      let ny=(h[((y-1+TX)%TX)*TX+x]-h[((y+1)%TX)*TX+x])*k;
      let nz=1, inv=1/Math.hypot(nx,ny,nz); nx*=inv; ny*=inv; nz*=inv;
      nd[i]=Math.round((nx*.5+.5)*255); nd[i+1]=Math.round((ny*.5+.5)*255);
      nd[i+2]=Math.round((nz*.5+.5)*255); nd[i+3]=255;
    }
    nCtx.putImageData(img,0,0);
    return {map:texFrom(albC,true),roughnessMap:texFrom(rghC,false),normalMap:texFrom(nC,false)};
  }
  // 在同一组 3 张画布上同步绘制（反照率 / 粗糙度 / 高度），保证纹理与法线严格对齐
  function painter(albC,rghC,hgtC){
    const a=albC.getContext('2d'), g=rghC.getContext('2d'), h=hgtC.getContext('2d');
    const all=[a,g,h];
    for(const c of all) c.setTransform(TS,0,0,TS,0,0);   // 512 基准坐标 → 1024 高清画布
    return {
      blob(x,y,rx,ry,rot,col,rval,hval,alpha,pts){
        for(const c of all){ c.save(); c.translate(x,y); c.rotate(rot); c.globalAlpha=alpha;
          c.fillStyle=c===a?col:(c===g?`rgb(${rval},${rval},${rval})`:`rgb(${hval},${hval},${hval})`);
          c.beginPath();
          for(let j=0;j<pts.length;j++)
            if(j===0) c.moveTo(pts[j][0],pts[j][1]); else c.lineTo(pts[j][0],pts[j][1]);
          c.closePath(); c.fill(); c.restore(); }
      },
      stroke(x1,y1,x2,y2,w,col,rval,hval,alpha){
        for(const c of all){ c.save(); c.globalAlpha=alpha; c.lineCap='round'; c.lineWidth=w;
          c.strokeStyle=c===a?col:(c===g?`rgb(${rval},${rval},${rval})`:`rgb(${hval},${hval},${hval})`);
          c.beginPath(); c.moveTo(x1,y1); c.lineTo(x2,y2); c.stroke(); c.restore(); }
      },
      ellipse(x,y,rx,ry,rot,col,rval,hval,alpha){
        for(const c of all){ c.save(); c.translate(x,y); c.rotate(rot); c.globalAlpha=alpha;
          c.fillStyle=c===a?col:(c===g?`rgb(${rval},${rval},${rval})`:`rgb(${hval},${hval},${hval})`);
          c.beginPath(); c.ellipse(0,0,rx,ry,0,0,Math.PI*2); c.fill(); c.restore(); }
      }
    };
  }
  function irregularPts(rnd,rx,ry,n){
    const out=[];
    for(let j=0;j<n;j++){
      const ang=j/n*Math.PI*2, r=.70+rnd()*.52;
      out.push([Math.cos(ang)*rx*r,Math.sin(ang)*ry*r]);
    }
    return out;
  }
  function baseNoise(albC,rghC,hgtC,fill){
    const a=albC.getContext('2d'), g=rghC.getContext('2d'), h=hgtC.getContext('2d');
    const ia=a.createImageData(TX,TX), ig=g.createImageData(TX,TX), ih=h.createImageData(TX,TX);
    for(let y=0;y<TX;y++) for(let x=0;x<TX;x++){
      const i=(y*TX+x)*4, t=fill(x/TS,y/TS);
      ia.data[i]=t[0]; ia.data[i+1]=t[1]; ia.data[i+2]=t[2]; ia.data[i+3]=255;
      const rv=Math.round(t[3]*255), hv=Math.round(128+t[4]*127);
      ig.data[i]=ig.data[i+1]=ig.data[i+2]=rv; ig.data[i+3]=255;
      ih.data[i]=ih.data[i+1]=ih.data[i+2]=hv; ih.data[i+3]=255;
    }
    a.putImageData(ia,0,0); g.putImageData(ig,0,0); h.putImageData(ih,0,0);
  }
  function makeGrassPBR(seed){
    const rnd=mulberry(seed), n1=noise2(seed+11), n2=noise2(seed+23), n3=noise2(seed+37);
    const albC=mkCanvas(), rghC=mkCanvas(), hgtC=mkCanvas();
    const pal=[[66,132,54],[48,104,44],[110,166,74]];        // 鲜绿草地基底 #428436 #30682c #6ea64a
    baseNoise(albC,rghC,hgtC,(x,y)=>{
      const v=n1(x/28,y/28)*.50+n2(x/10,y/10)*.32+n3(x/3.5,y/3.5)*.18;
      const c0=v<.5?pal[1]:pal[0], c1=v<.5?pal[0]:pal[2], u=v<.5?v*2:(v-.5)*2;
      const ao=.84+.24*n2(x/13,y/13);
      return [lerp(c0[0],c1[0],u)*ao,lerp(c0[1],c1[1],u)*ao,lerp(c0[2],c1[2],u)*ao,
              .84+.12*n3(x/6,y/6),(n2(x/5,y/5)-.5)*.28];
    });
    const p=painter(albC,rghC,hgtC);
    // 泥土斑块与低洼 AO（粗糙、下陷）
    for(let k=0;k<18;k++) p.blob(rnd()*TX,rnd()*TX,9+rnd()*26,7+rnd()*18,rnd()*6.28,
      k%3?'#6b4f38':'#5b4330',244,104,.55+ rnd()*.25,irregularPts(rnd,1,1,10));
    // 踩踏压痕：深色磨损带 + 略平滑的压实土面
    for(let k=0;k<11;k++) p.blob(rnd()*TX,rnd()*TX,14+rnd()*24,5+rnd()*9,rnd()*6.28,
      '#4b3c2b',202,96,.26+rnd()*.16,irregularPts(rnd,1,1,9));
    // 长短不一的草丝（浓密、方向自然）
    const greens=['#3b5730','#4d6b3c','#69834a','#7a9156','#2f4a29'];
    for(let k=0;k<1800;k++){
      const x=rnd()*TX, y=rnd()*TX, len=3+rnd()*11, ang=-Math.PI/2+(rnd()-.5)*1.5;
      const col=greens[Math.floor(rnd()*greens.length)];
      p.stroke(x,y,x+Math.cos(ang)*len,y+Math.sin(ang)*len,.55+rnd()*.95,col,
        210+Math.floor(rnd()*30),152+Math.floor(rnd()*44),.45+rnd()*.40);
    }
    // 零星枯草
    for(let k=0;k<240;k++){
      const x=rnd()*TX, y=rnd()*TX, len=4+rnd()*10, ang=-Math.PI/2+(rnd()-.5)*1.9;
      p.stroke(x,y,x+Math.cos(ang)*len,y+Math.sin(ang)*len,.6+rnd()*.8,'#a58b56',240,160,.55+rnd()*.30);
    }
    // 落叶（赭褐/棕，带微弱叶脉）
    for(let k=0;k<65;k++){
      const x=rnd()*TX, y=rnd()*TX, rot=rnd()*6.28, rx=2.5+rnd()*3.2, ry=1.2+rnd()*1.4;
      p.ellipse(x,y,rx,ry,rot,k%2?'#8a6a3c':'#6f4c2a',245,150,.72);
      p.stroke(x-Math.cos(rot)*rx*.7,y-Math.sin(rot)*rx*.7,x+Math.cos(rot)*rx*.7,y+Math.sin(rot)*rx*.7,
        .4,'#5c4226',245,142,.45);
    }
    // 小石块（带一侧微高光、一侧接触阴影）
    for(let k=0;k<95;k++){
      const x=rnd()*TX, y=rnd()*TX, r=1+rnd()*2.4;
      p.ellipse(x+.5,y+.7,r*1.1,r*.9,0,'#2c241c',210,105,.38);
      p.ellipse(x,y,r,r*.85,rnd()*3,'#7b7a72',198,190,.78);
      p.ellipse(x-r*.25,y-r*.25,r*.35,r*.3,0,'#a5a299',195,202,.45);
    }
    return packPBR(albC,rghC,hgtC,2.3);
  }
  function makeSoilPBR(seed){
    const rnd=mulberry(seed), n1=noise2(seed+5), n2=noise2(seed+17);
    const albC=mkCanvas(), rghC=mkCanvas(), hgtC=mkCanvas();
    baseNoise(albC,rghC,hgtC,(x,y)=>{
      const v=n1(x/20,y/20)*.6+n2(x/6,y/6)*.4;
      return [lerp(56,96,v),lerp(42,71,v),lerp(30,50,v),.90+.08*n2(x/8,y/8),(n2(x/4,y/4)-.5)*.35];
    });
    const p=painter(albC,rghC,hgtC);
    for(let k=0;k<140;k++){
      const x=rnd()*TX, y=rnd()*TX, r=1+rnd()*3;
      p.ellipse(x,y,r,r*.75,rnd()*3,k%3?'#6b5a48':'#2e241c',225,120+rnd()*70,.55);
    }
    for(let k=0;k<90;k++){
      const x=rnd()*TX, y=rnd()*TX, len=6+rnd()*18, ang=rnd()*6.28;
      p.stroke(x,y,x+Math.cos(ang)*len,y+Math.sin(ang)*len,.6+rnd()*.8,'#7a6448',240,145,.45);
    }
    return packPBR(albC,rghC,hgtC,2.0);
  }
  function makeIronPBR(seed){
    const rnd=mulberry(seed), n1=noise2(seed+7), n2=noise2(seed+19), n3=noise2(seed+41);
    const albC=mkCanvas(), rghC=mkCanvas(), hgtC=mkCanvas();
    baseNoise(albC,rghC,hgtC,(x,y)=>{
      const v=n1(x/24,y/24)*.55+n2(x/7,y/7)*.30+n3(x/3,y/3)*.15;
      return [lerp(48,86,v),lerp(46,80,v),lerp(43,74,v),.58+.22*n2(x/9,y/9),(n3(x/4,y/4)-.5)*.24];
    });
    const p=painter(albC,rghC,hgtC);
    // 氧化锈斑 + 泥污 + 极少量褪色暗红警示漆残迹（低饱和，不发光）
    for(let k=0;k<34;k++) p.blob(rnd()*TX,rnd()*TX,6+rnd()*22,5+rnd()*16,rnd()*6.28,
      k%5===0?'#7c3c2a':'#7a462b',228,140,.38+rnd()*.34,irregularPts(rnd,1,1,9));
    for(let k=0;k<20;k++) p.blob(rnd()*TX,rnd()*TX,7+rnd()*18,5+rnd()*12,rnd()*6.28,
      '#4c4032',235,112,.30+rnd()*.22,irregularPts(rnd,1,1,8));
    // 金属细划痕（更光滑）
    for(let k=0;k<220;k++){
      const x=rnd()*TX, y=rnd()*TX, len=4+rnd()*22, ang=rnd()*6.28;
      p.stroke(x,y,x+Math.cos(ang)*len,y+Math.sin(ang)*len,.4+rnd()*.8,
        k%3?'#8a847c':'#6a6560',140,175,.35+rnd()*.35);
    }
    // 点蚀凹坑
    for(let k=0;k<110;k++){
      const x=rnd()*TX, y=rnd()*TX, r=.7+rnd()*1.6;
      p.ellipse(x,y,r,r*.85,0,'#2b2826',230,88,.55);
    }
    return packPBR(albC,rghC,hgtC,1.8);
  }
  const PBR={};
  function initTextures(){
    if(PBR.grass) return;
    PBR.grass=makeGrassPBR(20261219);
    PBR.soil=makeSoilPBR(20261220);
    PBR.iron=makeIronPBR(20261221);
  }

  // ---------- 自定义地形模块几何（起伏顶面 + 不规则锯齿接缝 + 倒角边缘 + 接缝 AO） ----------
  function makeModuleGeom(seed){
    const rnd=mulberry(seed), nx=10, nz=5;
    const verts=[], uvs=[], cols=[];
    const top=[];
    for(let iz=0;iz<=nz;iz++) for(let ix=0;ix<=nx;ix++){
      const edgeX=ix===0||ix===nx, edgeZ=iz===0||iz===nz;
      const x=-.5+ix/nx+(edgeX?(rnd()-.5)*.050:0);
      const z=-.5+iz/nz+(edgeZ?(rnd()-.5)*.055:0);
      const bevel=Math.min(1,Math.min(ix,nx-ix)/nx*4.5,Math.min(iz,nz-iz)/nz*4.5);
      const und=((rnd()-.5)*.15+.038*Math.sin(ix*1.15+seed)*Math.cos(iz*1.75+seed)
        +.026*Math.sin((ix*.62+iz*.93)+seed*.7))*bevel;
      const y=und-(1-bevel)*.072;     // 顶边略低，形成自然接缝低洼；中心 ±1.3 单位起伏
      top.push({x,y,z,bevel});
    }
    const push=(p,u,c)=>{ verts.push(p[0],p[1],p[2]); uvs.push(u[0],u[1]); cols.push(c,c,c); };
    const ti=(ix,iz)=>iz*(nx+1)+ix;
    const topStart=0;
    // 顶面（2 组：0 = 草地 PBR，1 = 泥土侧面 PBR）
    for(let iz=0;iz<nz;iz++) for(let ix=0;ix<nx;ix++){
      const a=top[ti(ix,iz)], b=top[ti(ix+1,iz)], c=top[ti(ix+1,iz+1)], d=top[ti(ix,iz+1)];
      const quad=[a,d,c,b];
      for(const v of quad) push([v.x,v.y,v.z],[(v.x+.5)*1.62,(v.z+.5)*1.62],.72+.28*v.bevel);
    }
    const topCount=verts.length/3;
    // 四周土壁：顶边到 -1，底部略收，越往下越暗
    const sides=[[], [], [], []];
    for(let ix=0;ix<nx;ix++){
      sides[0].push(top[ti(ix,0)],top[ti(ix+1,0)]);
      sides[2].push(top[ti(ix+1,nz)],top[ti(ix,nz)]);
    }
    for(let iz=0;iz<nz;iz++){
      sides[1].push(top[ti(nx,iz)],top[ti(nx,iz+1)]);
      sides[3].push(top[ti(0,iz+1)],top[ti(0,iz)]);
    }
    for(const side of sides) for(let k=0;k<side.length;k+=2){
      const p=side[k], q=side[k+1], pb=[p.x*.97,-1,p.z*.97], qb=[q.x*.97,-1,q.z*.97];
      push([p.x,p.y,p.z],[0,1],.88); push([pb[0],pb[1],pb[2]],[0,0],.50);
      push([qb[0],qb[1],qb[2]],[1,0],.50);
      push([p.x,p.y,p.z],[0,1],.88); push([qb[0],qb[1],qb[2]],[1,0],.50);
      push([q.x,q.y,q.z],[1,1],.88);
    }
    // 底面（保证投影闭合）
    push([-.48,-1,-.48],[0,0],.45); push([.48,-1,.48],[1,1],.45); push([.48,-1,-.48],[1,0],.45);
    push([-.48,-1,-.48],[0,0],.45); push([-.48,-1,.48],[0,1],.45); push([.48,-1,.48],[1,1],.45);
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
    geo.clearGroups();
    geo.addGroup(topStart,topCount,0);
    geo.addGroup(topCount,verts.length/3-topCount,1);
    geo.computeVertexNormals();
    return geo;
  }
  // 草丝（弯曲渐细双面片）、落叶、碎石、泥土贴花、尘土粒子几何
  function makeBladeGeom(){
    // 两段式弯曲草叶：根部宽 → 中段渐收 → 叶尖收尖前倾，柔和的根暗尖明亮暗过渡
    const pos=[], uv=[], col=[], idx=[];
    const rows=[[0,1.00,0,.48],[.52,.80,.11,.86],[1,.07,.33,1.06]];
    for(let r=0;r<rows.length;r++){
      const t=rows[r][0], w=rows[r][1], z=rows[r][2], sh=rows[r][3];
      pos.push(-.5*w,t,z, .5*w,t,z);
      uv.push(0,t, 1,t);
      col.push(sh*.94,sh*.94,sh*.94, sh*.94,sh*.94,sh*.94);
    }
    idx.push(0,2,3, 0,3,1, 2,4,5, 2,5,3);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  function makeLeafGeom(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute([-.5,0,0, 0,0.12,-.45, .5,0,0, 0,.02,.45],3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,.5,0,1,1,.5,1],2));
    g.setIndex([0,1,2,0,2,3]); g.computeVertexNormals(); return g;
  }
  // 小型五瓣雏菊（水平略上翘，实例化后可自然藏于草丛中）
  function makeDaisyGeom(){
    const pos=[], uv=[];
    for(let k=0;k<5;k++){
      const a=k/5*Math.PI*2, ca=Math.cos(a), sa=Math.sin(a);
      const P=(r,w,y)=>{ pos.push(ca*r-sa*w,y,sa*r+ca*w); uv.push(.5+ca*r,.5+sa*r); };
      P(.10,0,0); P(.34,.17,.05); P(.56,0,.07);
      P(.10,0,0); P(.56,0,.07); P(.34,-.17,.05);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.computeVertexNormals(); return g;
  }
  let DECO=null;
  function initDecor(){
    if(DECO) return;
    initTextures();
    const grassMats=[0xc6f2a4,0xb4e892,0xd4fab6].map(tint=>new THREE.MeshStandardMaterial({
      map:PBR.grass.map,roughnessMap:PBR.grass.roughnessMap,normalMap:PBR.grass.normalMap,
      color:tint,vertexColors:true,roughness:.92,metalness:0,envMapIntensity:.12}));
    const soilMat=new THREE.MeshStandardMaterial({map:PBR.soil.map,roughnessMap:PBR.soil.roughnessMap,
      normalMap:PBR.soil.normalMap,vertexColors:true,roughness:.96,metalness:0,envMapIntensity:.10});
    const geoms=[];
    for(let v=0;v<6;v++) geoms.push(makeModuleGeom(700+v*31));
    const templates=[];
    for(let v=0;v<6;v++) for(let m=0;m<3;m++){
      const grp=new THREE.Group();
      grp.add(new THREE.Mesh(geoms[v],[grassMats[m],soilMat]));
      templates.push({key:'terr'+v+'_'+m,g:grp});
    }
    const bladeG=makeBladeGeom(), leafG=makeLeafGeom();
    const bladeMat=new THREE.MeshLambertMaterial({color:0xccf4ae,vertexColors:true,side:THREE.DoubleSide});
    const dryMat=new THREE.MeshLambertMaterial({color:0xa58b56,vertexColors:true,side:THREE.DoubleSide});
    const pebbleMat=new THREE.MeshLambertMaterial({color:0x8a887f,flatShading:true});
    const leafMat=new THREE.MeshLambertMaterial({color:0xffffff,side:THREE.DoubleSide});
    const decalMat=new THREE.MeshLambertMaterial({color:0x3e2f22,
      transparent:true,opacity:.50,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    const trampleMat=new THREE.MeshLambertMaterial({color:0x2e251b,
      transparent:true,opacity:.42,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    const flowerMat=new THREE.MeshLambertMaterial({color:0xffffff,side:THREE.DoubleSide});
    const flowerCoreMat=new THREE.MeshLambertMaterial({color:0xffd23e,side:THREE.DoubleSide});
    const stemMat=new THREE.MeshLambertMaterial({color:0x5c7d46,side:THREE.DoubleSide});
    const dustMat=new THREE.MeshLambertMaterial({color:0xc4b49b,
      transparent:true,opacity:.44,depthWrite:false,flatShading:true});
    const mk=(geom,mat,cap,castShadow)=>{
      const im=new THREE.InstancedMesh(geom,mat,cap);
      im.count=0; im.frustumCulled=false; im.castShadow=!!castShadow; im.receiveShadow=true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0,new THREE.Color(0xffffff));
      A.gameRoot.add(im); return im;
    };
    DECO={
      templates,templateMap:new Map(templates.map(t=>[t.key,t.g])),
      soilCoreTpl:(()=>{ const g=new THREE.Group(); g.userData.tplKey='soilCore';
        g.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({
          map:PBR.soil.map,roughnessMap:PBR.soil.roughnessMap,normalMap:PBR.soil.normalMap,
          color:0x3a2b20,roughness:.97,metalness:0,envMapIntensity:.08})));
        return {key:'soilCore',g}; })(),
      plateTpl:(()=>{ const g=new THREE.Group();
        const iron=new THREE.MeshStandardMaterial({
          map:PBR.iron.map,roughnessMap:PBR.iron.roughnessMap,normalMap:PBR.iron.normalMap,
          color:0xe6dac2,roughness:.72,metalness:.40,envMapIntensity:.36});
        const ochre=new THREE.MeshStandardMaterial({
          roughnessMap:PBR.iron.roughnessMap,normalMap:PBR.iron.normalMap,
          color:0xff8a26,roughness:.66,metalness:.12,envMapIntensity:.30,
          emissive:new THREE.Color(0x4a2208),emissiveIntensity:.55});
        g.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),iron));
        // 醒目赭橙警示边框：长边 + 两端封边，闭合时也能一眼认出陷阱位置
        const edge=new THREE.Mesh(new THREE.BoxGeometry(.98,.62,.46),ochre);
        edge.position.set(0,.56,.40); g.add(edge);
        const edge2=new THREE.Mesh(new THREE.BoxGeometry(.98,.62,.46),ochre);
        edge2.position.set(0,.56,-.40); g.add(edge2);
        const edgeL=new THREE.Mesh(new THREE.BoxGeometry(.30,.62,.98),ochre);
        edgeL.position.set(-.36,.56,0); g.add(edgeL);
        const edgeR=new THREE.Mesh(new THREE.BoxGeometry(.30,.62,.98),ochre);
        edgeR.position.set(.36,.56,0); g.add(edgeR);
        return {key:'plate',g}; })(),
      pitTpl:(()=>{ const g=new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({
          color:0x1c150f,roughness:1,metalness:0,envMapIntensity:.04})));
        return {key:'pit',g}; })(),
      pitRimTpl:(()=>{ const g=new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({
          map:PBR.soil.map,roughnessMap:PBR.soil.roughnessMap,normalMap:PBR.soil.normalMap,
          color:0x2d2118,roughness:.97,metalness:0,envMapIntensity:.06})));
        return {key:'pitRim',g}; })(),
      // 静态平台构建素材（几何/材质共享，按平台实例化一次）
      kit:{
        S:[bladeG,bladeMat], M:[bladeG,bladeMat], T:[bladeG,bladeMat], dry:[bladeG,dryMat],
        pebble:[new THREE.DodecahedronGeometry(.5,0),pebbleMat],
        leaf:[leafG,leafMat],
        dirt:[new THREE.CircleGeometry(.5,7),decalMat],
        trample:[new THREE.CircleGeometry(.5,8),trampleMat],
        flower:[makeDaisyGeom(),flowerMat],
        flowerCore:[new THREE.CircleGeometry(.18,7),flowerCoreMat],
        flowerStem:[bladeG,stemMat],
        terr:templates.map(t=>t.g.children[0])
      },
      dust:mk(new THREE.IcosahedronGeometry(.5,0),dustMat,480,false)
    };
  }
  // ---------- 静态草地平台缓存：每块平台的地形模块/草丛/花/石子/落叶只构建一次 ----------
  // 原实现每帧重建整屏约 10 万草叶实例并整块上传 GPU，是桌面/手机卡顿的主因。
  // 现在按平台惰性构建、缓存并复用（StaticDrawUsage 只上传一次），每帧只切换可见性 + 更新动态物件。
  const platCache=new Map();          // platformIndex -> {grp, cx}
  let platLevelKey=null, platQueue=[], platTrapClear=null, platTierRef=-1;
  const _bm=new THREE.Matrix4(), _bp=new THREE.Vector3(), _bq=new THREE.Quaternion(),
        _bs=new THREE.Vector3(), _be=new THREE.Euler(), _bc=new THREE.Color();
  function clearPlatformCache(){
    if(platCache.size&&A.gameRoot){
      for(const rec of platCache.values()) A.gameRoot.remove(rec.grp);
    }
    platCache.clear(); platLevelKey=null; platQueue=[]; platTrapClear=null; platTierRef=-1;
  }
  function bucketPush(b, x,y,z, sx,sy,sz, rx,ry,rz, col){
    _bp.set(x,y,z); _be.set(rx||0,ry||0,rz||0); _bq.setFromEuler(_be); _bs.set(sx,sy,sz);
    _bm.compose(_bp,_bq,_bs);
    const e=_bm.elements, m=b.m;
    m.push(e[0],e[1],e[2],e[3],e[4],e[5],e[6],e[7],e[8],e[9],e[10],e[11],e[12],e[13],e[14],e[15]);
    if(col!==undefined){ _bc.set(col); b.c.push(_bc.r,_bc.g,_bc.b); } else { b.c.push(1,1,1); }
    b.n++;
  }
  const grassGreens=[0x2f8a22,0x3fa02e,0x55b53c,0x28761d,0x6cc94e];
  const dryTints=[0xb59b68,0xa58b56,0xc2a876];
  function buildPlatform(st, pi, T, trapClear){
    const r=st.platforms[pi], K=DECO.kit, cx=r.x+r.w/2, top=WY(r.y), h=Math.max(18,r.h), seed=Math.round(r.x*3+r.y);
    const grp=new THREE.Group(); grp.matrixAutoUpdate=false;
    const buckets=new Map();
    const B=k=>{ let b=buckets.get(k); if(!b){ const d=K[k]; b={geom:d[0],mat:d[1],m:[],c:[],n:0}; buckets.set(k,b); } return b; };
    const inTrap=x=>{ for(let i=0;i<trapClear.length;i++) if(Math.abs(x-trapClear[i][0])<trapClear[i][1]) return true; return false; };
    // 深色土基 + 接缝土芯（模板克隆，几何/材质共享）
    const baseTpl=A.models.plat;
    if(baseTpl){
      const wrap=new THREE.Group(); wrap.add(baseTpl.g.clone(true));
      const sx=r.w/baseTpl.size[0], sy=h/baseTpl.size[1], sz=Math.min(sx,sy)*1.3;
      wrap.position.set(cx,top-h-3.5,0);
      wrap.scale.set(sx,sy,Math.min(sz,62/A.models.plat.size[2]));
      wrap.traverse(n=>{ if(n.isMesh){ n.castShadow=false; n.receiveShadow=true; } });
      grp.add(wrap);
    }
    {
      const wrap=new THREE.Group(); wrap.add(DECO.soilCoreTpl.g.clone(true));
      wrap.position.set(cx,top-6.5,0); wrap.scale.set(r.w-8,8,48);
      wrap.traverse(n=>{ if(n.isMesh){ n.castShadow=false; n.receiveShadow=true; } });
      grp.add(wrap);
    }
    const rows=[{z:-21,depth:21,inset:.09},{z:0,depth:23,inset:.015},{z:21,depth:21,inset:.09}];
    for(let ri=0;ri<rows.length;ri++){
      const row=rows[ri], x0=r.x+row.inset*r.w, x1=r.x+r.w-row.inset*r.w;
      let px=x0, col=0;
      while(px<x1-6){
        const rndA=hsh(seed,ri,col), rndB=hsh(seed+7,ri,col+31);
        const mw=Math.min(x1-px,52+rndA*18);
        const gap=2.2+rndB*2.0;                     // 自然不均匀接缝 2.2–4.2
        const mx=px+mw*.5;
        const modH=8.5+rndB*2.0;
        const dy=(hsh(seed+19,ri,col)-.5)*2.6;      // 相邻模块 ±1.3 高差
        const yaw=(hsh(seed+23,ri,col)-.5)*.018, tilt=(hsh(seed+29,ri,col)-.5)*.010;
        const variant=Math.floor(hsh(seed+37,ri,col)*6), matIdx=Math.floor(hsh(seed+41,ri,col)*3);
        const tsrc=K.terr[variant*3+matIdx];
        const tm=new THREE.Mesh(tsrc.geometry,tsrc.material);
        tm.position.set(mx,top+dy,row.z); tm.scale.set(mw,modH,row.depth); tm.rotation.set(tilt,yaw,0);
        tm.castShadow=true; tm.receiveShadow=true; tm.updateMatrix(); tm.matrixAutoUpdate=false;
        grp.add(tm);
        // 高密度自然草毯：168–236 簇/模块，每簇 4–8 片扇形散开
        const nTufts=Math.round((168+Math.floor(hsh(seed+43,ri,col)*68))*T.grass);
        for(let b=0;b<nTufts;b++){
          const a=hsh(mx*3+ri,col,b), c=hsh(mx*3+ri,col+53,b), d=hsh(mx*3+ri,col+97,b);
          const hd=hsh(mx*3+ri,col+131,b), ha=hsh(mx*3+ri,col+173,b);
          const tx=px+2+a*(mw-4), tz=row.z+(c-.5)*row.depth*.90;
          if(trapClear.length&&inTrap(tx)) continue;
          const bevel=Math.min(1,Math.min((tx-px)/mw,(px+mw-tx)/mw)*4.5,
            Math.min((tz-(row.z-row.depth*.5))/row.depth,(row.z+row.depth*.5-tz)/row.depth)*4.5);
          const ty=top+dy-(1-bevel)*.6+(d-.5)*.8;
          // 短 3–5 / 中 6–9 / 长 10–14（长草仅占 12%）
          const th=hd<.12?10+hd*33:(hd<.52?6+(hd-.12)/.4*3:3+(hd-.52)/.48*2);
          const bk=hd<.12?'T':(hd<.52?'M':'S');
          const nLeaf=T.leafMin+Math.floor(ha*T.leafSpan), baseYaw=a*6.28;
          const tuftTint=grassGreens[Math.floor(hsh(mx+col,b,11)*grassGreens.length)];
          for(let j=0;j<nLeaf;j++){
            const j1=hsh(tx+j,ri,b), j2=hsh(tx+j,col+7,b), j3=hsh(tx+j,ri+19,b);
            const ang=baseYaw+(j/nLeaf-.5)*1.4+(j1-.5)*.35;
            const spread=.7+j2*1.5;
            const lx=tx+Math.cos(ang)*spread, lz=tz+Math.sin(ang)*spread*.75;
            const lh=th*(.78+j3*.38);
            const lean=(j2-.5)*.52;
            const isDry=j3<.055;
            bucketPush(B(isDry?'dry':bk),lx,ty,lz,1.2+j1*1.3,lh,1,
              lean,ang,lean*.5,isDry?dryTints[j%dryTints.length]:tuftTint);
          }
        }
        // 缝隙短草填充（2–4 单位）：填满草簇空隙，形成连续密实草毯
        const nFill=Math.round((56+Math.floor(hsh(seed+151,ri,col)*38))*T.fill);
        for(let b=0;b<nFill;b++){
          const a=hsh(mx+197,col,b), c=hsh(mx+197,col+31,b), d=hsh(mx+197,col+67,b);
          const fx=px+1.5+a*(mw-3), fz=row.z+(c-.5)*row.depth*.94;
          if(trapClear.length&&inTrap(fx)) continue;
          const fb=top+dy-.2+(d-.5)*.5;
          bucketPush(B('S'),fx,fb,fz,.8+a*.8,2+d*2,1,(c-.5)*.3,a*6.28,0,
            grassGreens[Math.floor(d*grassGreens.length)]);
        }
        // 小石块 / 落叶 / 泥土斑块 / 踩踏压痕（草丛间隙可见）
        for(let b=0;b<2;b++){
          const a=hsh(mx+29,col,b), c=hsh(mx+29,col+17,b);
          bucketPush(B('pebble'),px+3+a*(mw-6),top+dy+.3,row.z+(c-.5)*row.depth*.78,
            1.6+a*2.4,1+a*1.2,1.4+a*2.0,0,a*6.28,0,0xb3b0a6);
        }
        for(let b=0;b<3;b++){
          const a=hsh(mx+47,col,b), c=hsh(mx+47,col+23,b);
          bucketPush(B('leaf'),px+3+a*(mw-6),top+dy+.45,row.z+(c-.5)*row.depth*.8,
            3+a*3,1,2+a*2,(c-.5)*.2,a*6.28,(a-.5)*.3,
            b%2?0x8a6a3c:0x6f4c2a);
        }
        if(hsh(seed+59,ri,col)<.80){
          const a=hsh(mx+71,col,1), c=hsh(mx+71,col,2);
          bucketPush(B('dirt'),px+mw*(.2+a*.6),top+dy+.18,row.z+(c-.5)*row.depth*.6,
            7+a*9,1,5+c*7,-Math.PI/2,a*6.28,0);
        }
        if(hsh(seed+67,ri,col)<.42){
          const a=hsh(mx+83,col,1);
          bucketPush(B('trample'),px+mw*(.35+a*.3),top+dy+.22,row.z+1,
            9+a*7,1,6+a*4,-Math.PI/2,a*6.28,0);
        }
        // 小型五瓣野花：花茎略高、花头从草丛中明显挤出（白/淡黄/淡紫 + 暖黄花心）
        const petalTints=[0xffffff,0xfff3b8,0xeadcff];
        const nFlower=Math.max(4,Math.round((8+Math.floor(hsh(seed+73,ri,col)*5))*T.flower));
        for(let b=0;b<nFlower;b++){
          const a=hsh(mx+91,col,b), c=hsh(mx+91,col+13,b), d=hsh(mx+91,col+29,b);
          const fx=px+3+a*(mw-6), fz=row.z+(c-.5)*row.depth*.78;
          const stemH=10+d*6, fb=top+dy+.1, fy=fb+stemH;
          const sc=3.1+d*1.4, yaw=a*6.28;
          bucketPush(B('flowerStem'),fx,fb,fz,.75,stemH,1,(c-.5)*.16,yaw,0,0x5e9c48);
          bucketPush(B('flower'),fx,fy,fz,sc,sc,sc,-Math.PI/2+.28,yaw,0,petalTints[b%petalTints.length]);
          bucketPush(B('flowerCore'),fx,fy+.10,fz,sc*.9,sc*.9,sc*.9,-Math.PI/2+.28,yaw,0);
        }
        px+=mw+gap; col++;
      }
    }
    // 实例化缓冲：精确容量、静态上传一次（不再逐帧重传）
    for(const [k,b] of buckets){
      if(!b.n) continue;
      const im=new THREE.InstancedMesh(b.geom,b.mat,b.n);
      im.instanceMatrix=new THREE.InstancedBufferAttribute(new Float32Array(b.m),16);
      im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      im.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(b.c),3);
      im.instanceColor.setUsage(THREE.StaticDrawUsage);
      im.count=b.n; im.frustumCulled=false; im.castShadow=false; im.receiveShadow=false;
      im.matrixAutoUpdate=false;
      grp.add(im);
    }
    A.gameRoot.add(grp);
    platCache.set(pi,{grp,cx});
    return grp;
  }
  function ensurePlatforms(st, camX, T){
    if(platLevelKey!==st.level||platTierRef!==A.tier){
      clearPlatformCache();
      platLevelKey=st.level; platTierRef=A.tier;
      platTrapClear=[];
      for(const sp of (st.level.spikes||[])) for(const tr of getSpikeTriangles(sp)) platTrapClear.push([tr.x+tr.w/2, tr.w/2+8.5]);
      const n=st.platforms.length, order=[];
      for(let i=0;i<n;i++) order.push(i);
      order.sort((a,b)=>{
        const ra=st.platforms[a], rb=st.platforms[b];
        return Math.abs(ra.x+ra.w/2-camX)-Math.abs(rb.x+rb.w/2-camX);
      });
      platQueue=order;
    }
    const tc=platTrapClear||[];
    // 视野内（含前方 700 单位预取）平台立即构建
    for(let i=0;i<st.platforms.length;i++){
      const r=st.platforms[i], cx=r.x+r.w/2;
      if(r._gone){ const rec=platCache.get(i); if(rec) rec.grp.visible=false; continue; }
      const rec=platCache.get(i);
      if(rec){ rec.grp.visible=visible(cx,camX,180); continue; }
      if(visible(cx,camX,700)) buildPlatform(st,i,T,tc);
    }
    // 其余平台按 4ms/帧 预算后台补齐（整关建完后续奔跑零构建）
    const now=()=>(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
    const t0=now();
    for(let q=platQueue.length-1;q>=0;q--){
      const i=platQueue[q];
      if(platCache.has(i)){ platQueue.splice(q,1); continue; }
      if(now()-t0>4) break;
      const r=st.platforms[i];
      if(r._gone) continue;
      buildPlatform(st,i,T,tc);
      platQueue.splice(q,1);
    }
  }
  const _pm=new THREE.Matrix4(), _pp=new THREE.Vector3(), _pq=new THREE.Quaternion(),
        _ps=new THREE.Vector3(), _pe=new THREE.Euler(), _pc=new THREE.Color();
  const XZ=new THREE.Vector3(1,0,0);
  function inst(mesh,x,y,z,sx,sy,sz,rx,ry,rz,col){
    if(!mesh||mesh.count>=mesh.instanceMatrix.count) return;
    _pp.set(x,y,z); _pe.set(rx||0,ry||0,rz||0); _pq.setFromEuler(_pe); _ps.set(sx,sy,sz);
    _pm.compose(_pp,_pq,_ps); mesh.setMatrixAt(mesh.count,_pm);
    if(col!==undefined){ _pc.set(col); mesh.setColorAt(mesh.count,_pc); }
    mesh.count++;
  }
  function endInst(){
    if(!DECO) return;
    for(const k in DECO){ const m=DECO[k];
      if(m&&m.isInstancedMesh){
        const n=m.count, im=m.instanceMatrix, ir=im.updateRange;
        if(ir){ ir.offset=0; ir.count=n>0?n*16:0; }
        im.needsUpdate=true;
        if(m.instanceColor){ const ic=m.instanceColor, cr=ic.updateRange;
          if(cr){ cr.offset=0; cr.count=n>0?n*3:0; }
          ic.needsUpdate=true; }
      } }
  }
  const hsh=(a,b,c)=>{ const v=Math.sin(a*.137+b*19.19+c*7.31)*43758.5453; return v-Math.floor(v); };

  const PBR_STYLES={
    iron:    {pbr:'iron',paint:0xc6b49c,rough:.74,metal:.50,env:.30,emit:0x332015,emitI:.16},
    spike:   {pbr:'iron',noMap:true,paint:0xffffff,rough:.30,metal:.70,env:.82,emit:0x4a5878,emitI:.24},
    ironDark:{pbr:'iron',paint:0x7e7972,rough:.78,metal:.55,env:.22},
    stone:   {pbr:'soil',paint:0xb2aca0,rough:.92,metal:0,env:.14},
    timber:  {pbr:'soil',paint:0x8f7352,rough:.90,metal:0,env:.12},
    earth:   {pbr:'soil',paint:0x8b704f,rough:.95,metal:0,env:.10},
    beast:   {pbr:'soil',paint:0x9c8d72,rough:.94,metal:0,env:.12},
    beastDk: {pbr:'soil',paint:0x6b6357,rough:.94,metal:0,env:.12}
  };
  function applyStyle(mat,st){
    if(st.pbr&&PBR[st.pbr]){
      const t=PBR[st.pbr];
      mat.map=st.noMap?null:t.map; mat.roughnessMap=t.roughnessMap; mat.normalMap=t.normalMap;
      mat.roughness=st.rough!==undefined?st.rough:.84;
      mat.metalness=st.metal!==undefined?st.metal:0;
      mat.envMapIntensity=st.env!==undefined?st.env:.16;
      mat.emissive.setHex(0x000000); mat.emissiveIntensity=0;
    }
    if(st.paint!==undefined){
      const c=new THREE.Color(st.paint);
      const lum=.2126*mat.color.r+.7152*mat.color.g+.0722*mat.color.b;
      mat.color.copy(c).multiplyScalar(Math.min(1.05,Math.max(.60,.70+1.20*lum)));
    }
    if(st.boost) mat.color.multiplyScalar(st.boost);
    if(st.emit!==undefined){
      mat.emissive.setHex(st.emit);
      mat.emissiveIntensity=Math.min(.26,st.emitI!==undefined?st.emitI:.12); // 仅极克制反光，无霓虹脉动
    }
    if(st.matte){ mat.roughness=1; mat.metalness=0; mat.envMapIntensity=.12; }
    mat.needsUpdate=true;
  }
  function acq(key,tpl,tint,style){
    const pk=key+'|'+(tint||0)+'|'+(style?JSON.stringify(style):'');
    let arr=pool.get(pk); if(!arr){arr=[];pool.set(pk,arr);}
    let o=arr.find(x=>!x.userData.used);
    if(!o){
      o=new THREE.Group();
      const m=tpl.clone(true);
      if(tint||style) m.traverse(n=>{
        if(n.isMesh&&n.material){
          n.material=n.material.clone();
          if(tint){
            const tc=new THREE.Color(tint);
            n.material.color.multiply(tc);
            if(n.userData.cloud&&n.material.emissive){ n.material.emissive.copy(tc).multiplyScalar(.34); }
          }
          if(style) applyStyle(n.material,style);
        }
      });
      m.traverse(n=>{ if(n.isMesh){ n.castShadow=!n.userData.cloud; n.receiveShadow=!n.userData.cloud; } });
      o.add(m); A.gameRoot.add(o); arr.push(o);
    }
    o.userData.used=true; o.visible=true;
    return o;
  }
  function put(key,cx,bottomY,z,w,h,rz,ry,tint,style){
    const info=A.models[key]; if(!info) return null;
    const o=acq(key,info.g,tint,style);
    const sx=w/info.size[0], sy=h/info.size[1], sz=Math.min(sx,sy)*1.3;
    o.scale.set(sx,sy,sz); o.position.set(cx,bottomY,z); o.rotation.set(0,ry||0,rz||0);
    return o;
  }
  function putTpl(tpl,cx,cy,z,sx,sy,sz,rx,ry,rz){
    const o=acq(tpl.key,tpl.g,0,null);
    o.scale.set(sx,sy,sz); o.position.set(cx,cy,z); o.rotation.set(rx||0,ry||0,rz||0);
    return o;
  }
  function flush(){
    for(const arr of pool.values()) for(const o of arr){ o.visible=false; o.userData.used=false; }
  }
  function visible(x,camX,pad){ return x>camX-560-(pad||80) && x<camX+560+(pad||80); }

  // ---------- 隐藏式尖刺状态（贴近触发升起 + 克制尘土粒子，不改任何碰撞判定） ----------
  const trapStates=new Map(), dusts=[];
  let trapLevelRef=null;
  function spawnDust(cx,baseY,seed){
    const rnd=mulberry(seed>>>0);
    const n=14+Math.floor(rnd()*5);
    for(let k=0;k<n;k++){
      const a=rnd()*Math.PI*2;
      dusts.push({x:cx+(rnd()-.5)*18,y:baseY+.5+rnd()*3,z:3+rnd()*18,
        vx:Math.cos(a)*(12+rnd()*30),vy:16+rnd()*30,vz:Math.sin(a)*(7+rnd()*16),
        s:1.7+rnd()*2.3,life:.50,max:.50});
    }
    const capMax=(TIERS[A.tier]||TIERS[2]).dustMax;
    if(dusts.length>capMax) dusts.splice(0,dusts.length-capMax);
  }

  A.renderGame=function(st,opt){
    if(!A.ready||!A.gameReady) return false;
    initDecor();
    const r=A.renderer, sc=A.scene, W=opt.W, H=opt.H, t=opt.t, camX=opt.camWorldX;
    const dt=Math.min(.05,Math.max(.001,opt.dt||.016));
    A._frame++;
    if(A._shadowEvery>1){ r.shadowMap.autoUpdate=false; r.shadowMap.needsUpdate=(A._frame%A._shadowEvery)===0; }
    A.gameRoot.visible=true; A.studioBase.visible=false;
    // 柔和环境光跟随相机移动并轻微呼吸，与暮色星云/云朵保持一致
    const kl=A._keyLight;
    if(kl){ kl.color.set(0xdde7ff); kl.position.set(camX+160,260,190); kl.target.position.set(camX,0,0);
      kl.target.updateMatrixWorld(); kl.intensity=.95+.03*Math.sin(t*.35); } // 冷月光，略提亮保证草地/角色通透
    if(A._hemiLight){
      A._hemiLight.color.set(0x8ea4dc); A._hemiLight.groundColor.set(0x121828);
      A._hemiLight.intensity=.50+.02*Math.sin(t*.27+1);
    }
    if(A._rw!==W||A._rh!==H){ r.setSize(W,H,false); A._rw=W; A._rh=H; }
    // 叠层画布开着 preserveDrawingBuffer:autoClear=false：每帧必须清颜色为全透明，
    // 否则上一帧人物/平台残影累计，遮住底层的天空与背景
    r.setScissorTest(false); r.setClearColor(0x000000,0);
    r.setViewport(0,0,W,H); r.setScissor(0,0,W,H);
    r.clear(true,true,true);
    flush();
    if(DECO.dust) DECO.dust.count=0;
    if(st.level!==trapLevelRef){ trapStates.clear(); dusts.length=0; trapLevelRef=st.level; }
    gameCam.aspect=W/H;
    gameCam.position.set(opt.eye[0],opt.eye[1],opt.eye[2]);
    gameCam.lookAt(opt.center[0],opt.center[1],opt.center[2]);
    gameCam.updateProjectionMatrix();
    // 3D 白色实体云已全部去掉：彩色云霞仅由天空着色器绘制，夜空更通透、主体更突出

    // 静态草地平台（地形模块/草丛/花/石子）按平台缓存构建一次，之后每帧仅切换可见性
    const T=TIERS[A.tier]||TIERS[2];
    ensurePlatforms(st,camX,T);

    // 翻转石桥 / 梯子 / 开关 / 门 / 推石（风化木石与暗铁）
    const IRON=PBR_STYLES.iron, IRON_DK=PBR_STYLES.ironDark, SPIKE=PBR_STYLES.spike, STONE=PBR_STYLES.stone,
          TIMBER=PBR_STYLES.timber, EARTH=PBR_STYLES.earth, BEAST=PBR_STYLES.beast,
          BEAST_DK=PBR_STYLES.beastDk;
    for(const rr of st.activeRects) if(rr.mech==='bridge'&&visible(rr.x+rr.w/2,camX,140))
      put('bridge',rr.x+rr.w/2,WY(rr.y+rr.h),8,rr.w,rr.h,0,0,0,TIMBER);
    for(const l of st.ladders||[]) if(visible(l.x+l.w/2,camX,100))
      put('pipe',l.x+l.w/2,WY(l.y+l.h),14,l.w,l.h,0,0,0,TIMBER);
    for(let i=0;i<(st.level.switches||[]).length;i++){
      const s=st.level.switches[i]; if(!visible(s.x+s.w/2,camX,80))continue;
      put('lever',s.x+s.w/2,WY(s.y+s.h),16,Math.max(16,s.w),Math.max(16,s.h),st.switches[i].on?.25:-.25,0,0,IRON);
    }
    for(let i=0;i<(st.level.gates||[]).length;i++){
      const g=st.level.gates[i]; if(!visible(g.x+g.w/2,camX,100))continue;
      put('door',g.x+g.w/2,WY(g.y+g.h)+st.gates[i].anim*g.h*.9,12,Math.max(24,g.w*1.6),Math.max(30,g.h),0,0,0,IRON_DK);
    }
    for(const b of st.pushBlocks||[]) if(visible(b.x+b.w/2,camX,100))
      put('crate',b.x+b.w/2,WY(b.y+b.h),18,b.w,b.h,0,0,0,STONE);
    for(let i=0;i<(st.level.swingLogs||[]).length;i++){
      const rr=computeSwingLogRect(st.level.swingLogs[i],t);
      if(!visible(rr.cx,camX,140))continue;
      put('pipe',rr.cx,WY(rr.cy+rr.h/2),16,rr.w,rr.h,rr.angle*.35,0,0,TIMBER);
    }
    for(const s of st.spinRocks||[]) if(visible(s.x,camX,140))
      put('ball',s.x,WY(s.y),22,s.r*2.2,s.r*2.2,t*3,0,0,STONE);

    // 醒目尖刺陷阱：略高于地形起伏的赭橙警示框铁板 + 深色土坑，玩家靠近时铁板掀开、高耸亮钢尖刺升起并扬起尘土
    const pxPlayer=st.player.x+st.player.w/2;
    for(let si=0;si<(st.level.spikes||[]).length;si++){
      const sp=st.level.spikes[si], tris=getSpikeTriangles(sp);
      for(let ti=0;ti<tris.length;ti++){
        const tr=tris[ti], cx=tr.x+tr.w/2, base=WY(tr.y+tr.h);
        if(!visible(cx,camX,140))continue;
        const key=si+':'+ti+':'+Math.round(sp.x);
        let ts=trapStates.get(key); if(!ts){ ts={rise:0}; trapStates.set(key,ts); }
        const dist=Math.abs(pxPlayer-cx);
        const wantUp=dist<250||(ts.rise>.01&&dist<295);
        const prev=ts.rise;
        ts.rise=wantUp?Math.min(1,ts.rise+dt/.15):Math.max(0,ts.rise-dt/.50);
        const deckTop=base+1.7;                         // 警示框台面略高于地形模块起伏，不被草丛埋住
        if(prev<=.02&&ts.rise>.02) spawnDust(cx,deckTop,Math.round(sp.x*17+ti*31+t*1000));
        const ease=wantUp?1-Math.pow(1-ts.rise,3):ts.rise*ts.rise;
        // 深色土坑暗腔 + 四周翻土边沿
        putTpl(DECO.pitTpl,cx,deckTop-.95,10,tr.w+8.5,.4,19);
        putTpl(DECO.pitRimTpl,cx-(tr.w/2+5.4),deckTop+.05,10,2.0,.7,21.5);
        putTpl(DECO.pitRimTpl,cx+(tr.w/2+5.4),deckTop+.05,10,2.0,.7,21.5);
        putTpl(DECO.pitRimTpl,cx,deckTop+.05,-.9,tr.w+12.6,.7,2.0);
        putTpl(DECO.pitRimTpl,cx,deckTop+.05,20.9,tr.w+12.6,.7,2.0);
        // 两片亮橙警示框铁板，触发时向外掀开露出土坑与铁刺
        const half=(tr.w+4.6)*.5;
        const tilt=.30*ease+.08*((dist<380&&ts.rise<.02)?1:0);
        putTpl(DECO.plateTpl,cx-half/2,deckTop-.8,4.5,half,1.6,9.8,tilt,0,0);
        putTpl(DECO.plateTpl,cx+half/2,deckTop-.8,15.5,half,1.6,9.8,-tilt,0,0);
        // 铁刺从土坑升起（横向严格匹配碰撞宽 tr.w+2）：高耸亮钢尖 + 深色氧化底座，远处也一眼可见
        if(ts.rise>.005){
          const sh=tr.h+11, bottomY=deckTop-sh*1.15*(1-ease);
          put('spikes',cx,bottomY,12,tr.w+3.2,sh,0,0,0,SPIKE);
        }
      }
    }
    // 天降落石 / 铁壳炸弹 / 投射物：写实石与氧化铁
    for(const f of st.level.falling||[]){
      const fr=computeFallingRect(f,t); if(fr.phase==='idle'||!visible(fr.x+fr.w/2,camX,140))continue;
      put(fr.kind==='rock'?'rock2':'bomb',fr.x+fr.w/2,WY(fr.y+fr.h),18,fr.w*1.12,fr.h*1.12,t*.8,0,0,
        fr.kind==='rock'?STONE:IRON);
    }
    for(const q of st.projectiles||[]) if(visible(q.x,camX,80))
      put('ball',q.x,WY(q.y),24,q.r*2.5,q.r*2.5,t*8,0,0,IRON_DK);
    // 怪兽 / 重甲兽：低饱和泥土毛皮与风化甲壳，融入暮色环境
    for(let i=0;i<(st.monsters||[]).length;i++){
      const m=st.monsters[i]; if(!m.alive)continue;
      const rr=computeMonsterRect(st.level.monsters[i],t);
      if(!visible(rr.x+rr.w/2,camX,140))continue;
      const fly=st.level.monsters[i].kind==='flyer';
      put(fly?'bee':'enemy',rr.x+rr.w/2,WY(rr.y+rr.h),18,rr.w*1.12,rr.h*1.12,0,0,0,fly?BEAST:BEAST_DK);
    }
    for(let i=0;i<(st.beasts||[]).length;i++){
      const b=st.beasts[i]; if(!b.alive)continue;
      const rr=computeBeastRect(st.level.beasts[i],t);
      if(!visible(rr.x+rr.w/2,camX,140))continue;
      put(st.level.beasts[i].kind==='patrol'?'crab':'enemy',rr.x+rr.w/2,WY(rr.y+rr.h),18,rr.w*1.08,rr.h*1.08,
        0,0,0,BEAST_DK);
    }
    // 星星与终点旗（保持原有视觉）
    for(const s of st.stars||[]){
      if(s.collected||!visible(s.x,camX,100))continue;
      put('star',s.x,WY(s.y+11)+Math.sin(t*3+s.phase)*3,22,19,19,0,t*1.8,0xffe07a);
    }
    // 金冠星（300 分）：更大更暖的金橙双层星；星之护盾（冰蓝）：蓝白双层星（直接覆盖材质色，避免金色底乘蓝变绿）
    for(const s of st.goldStars||[]){
      if(s.collected||!visible(s.x,camX,110))continue;
      const yy=WY(s.y+12)+Math.sin(t*2.6+s.phase)*4;
      put('star',s.x,yy,20,35,35,0,t*1.3,0,{paint:0xc86a00,emit:0xff7a00,emitI:.10});
      put('star',s.x,yy,22,23,23,0,-t*2.4,0,{paint:0xf08a00,emit:0,emitI:0});
    }
    for(const s of st.shieldStars||[]){
      if(s.collected||!visible(s.x,camX,110))continue;
      const yy=WY(s.y+12)+Math.sin(t*2.9+s.phase)*4;
      put('star',s.x,yy,20,31,31,0,-t*1.5,0,{paint:0x1f86f0,emit:0x156fe0,emitI:.16});
      put('star',s.x,yy,22,21,21,0,t*2.2,0,{paint:0x38a8ff,emit:0x1a7fe8,emitI:.12});
    }
    const ex=st.level.exit;
    put('flag',ex.x,WY(ex.y)-2,14,38,58,0,0,0xffd0a0);
    // 尘土粒子（重力 + 淡出收缩）
    for(let i=dusts.length-1;i>=0;i--){
      const p=dusts[i]; p.life-=dt;
      if(p.life<=0){ dusts.splice(i,1); continue; }
      p.x+=p.vx*dt; p.y+=p.vy*dt; p.z+=p.vz*dt; p.vy-=44*dt;
      const f=p.life/p.max, s=p.s*(.55+.85*(1-f));
      inst(DECO.dust,p.x,p.y,p.z,s,s*.8,s,f*0xd8c8b4);
    }
    endInst();
    // 主角：四个 GLB 角色共享统一 1 米身高 / 朝向；蒙皮骨架驱动跑/跳/落地动作
    const sel=opt.selectedChar||0, ch=A.chars[sel];
    if(!ch) A.ensureChar(sel);                                   // 极端情况（运行中切到未加载角色）：马上补齐
    for(let i=0;i<A.chars.length;i++) if(A.chars[i]) A.chars[i].holder.visible=(i===sel);
    const pl=st.player, pxx=pl.x+pl.w/2, py=WY(pl.y+pl.h);
    if(ch){
      const dtA=dt, tm=opt.t||0;
      const speed=Math.abs(pl.vx||0), moving=speed>8, airborne=!pl.onGround;
      const dir=(pl.facing||0)>=0?1:-1;
      ch.play(airborne?'Jump':'Idle');
      ch.mixer.update(dtA);
      const an=ch.anim||(ch.anim={phase:0,runK:0,airK:0,land:0,wasAir:false,airT:0});
      if(airborne){
        if(!an.wasAir) an.airT=0;
        an.wasAir=true; an.airT=(an.airT||0)+dtA;
      } else {
        if(an.wasAir){ an.wasAir=false; an.land=1; }
        an.airT=0;
      }
      an.land=Math.max(0,an.land-dtA/0.26);
      an.runK+=(((moving&&!airborne)?1:0)-an.runK)*Math.min(1,dtA*14);
      an.airK+=((airborne?1:0)-an.airK)*Math.min(1,dtA*16);
      if(moving&&!airborne) an.phase+=dtA*(9.8+Math.min(5,speed*0.012));
      const ph=an.phase, mk=an.runK, landK=an.land*an.land;
      let sx=1, sy=1, dy=0;
      const br=Math.sin(tm*2.2);
      dy+=br*0.9; sy+=br*0.014; sx-=br*0.007;
      if(mk>0.01&&!airborne){
        dy+=Math.abs(Math.sin(ph))*5.0*mk;
        const sq=Math.sin(ph*2); sy+=sq*0.05*mk; sx-=sq*0.03*mk;
      }
      if(airborne){
        const rising=(pl.vy||0)<0;
        sy*=rising?1.07:1.02; sx*=rising?0.96:0.985; dy+=rising?1.8:0;
      }
      if(landK>0){ sy*=1-0.12*landK; sx*=1+0.08*landK; dy-=1.0*landK; }
      ch.facing.rotation.y=dir>0?Math.PI/2:-Math.PI/2;
      ch.holder.position.set(pxx,py+dy,20);
      ch.holder.scale.set(64*sx,64*sy,64*sx);
      ch.holder.rotation.set(0,0,0);
      posePuppet(ch,{runK:mk,airK:an.airK,landK,phase:ph,t:tm,rising:(pl.vy||0)<0,airT:an.airT||0});
    }
    // 新玩法光效：星之护盾光环 / 无敌闪烁 / 星刃冲刺拖尾（加色混合球体，低开销）
    if(!A._aura){
      A._aura={};
      for(const [k,c] of [['shield',0x8fd0ff],['invuln',0xffffff],['dash',0xffe08a]]){
        const m=new THREE.Mesh(new THREE.SphereGeometry(1,14,10),
          new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:.2,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
        m.visible=false; A.gameRoot.add(m); A._aura[k]=m;
      }
    }
    const au=A._aura;
    au.shield.visible=false; au.invuln.visible=false; au.dash.visible=false;
    const pcy=WY(pl.y+pl.h/2);
    if((st.shield||0)>0){
      const m=au.shield, rr=44+Math.sin(t*7)*2.2; m.visible=true;
      m.position.set(pxx,pcy,20); m.scale.set(rr,rr*1.16,rr);
      m.material.opacity=.06+.035*Math.min(2,st.shield)+.015*Math.sin(t*9);
      // 每层护盾一颗环绕玩家的冰蓝星（最直观的层数指示，与 HUD 圆点一致）
      const n=Math.min(2,st.shield|0);
      for(let i=0;i<n;i++){
        const a=t*3.2+i*Math.PI+(n===1?Math.PI*0.5:0);
        put('star',pxx+Math.cos(a)*36,pcy+Math.sin(a)*30-7,26,16,16,0,a*0.8,0,{paint:0x38a8ff,emit:0x1a7fe8,emitI:.14});
      }
    }
    if((st.invuln||0)>0){
      const m=au.invuln; m.visible=true;
      m.position.set(pxx,pcy,20); m.scale.set(46,54,46);
      m.material.opacity=.07+.10*Math.abs(Math.sin(t*18));
    }
    if((st.dashT||0)>0){
      const m=au.dash, dir=st.dashDir||1; m.visible=true;
      m.position.set(pxx-dir*24,pcy,17); m.scale.set(74,26,26);
      m.material.opacity=.40*Math.min(1,(st.dashT||0)/.16);
    }
    // 多玩法机制可视化：星蚀潮墙 / 星核符文 / 坚守光环边界 / 终点能量锁
    if(!A._modeFX){
      A._modeFX={};
      const mk=(color)=>{
        const m=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),
          new THREE.MeshBasicMaterial({color,transparent:true,opacity:.3,depthWrite:false,
            blending:THREE.AdditiveBlending,toneMapped:false}));
        m.visible=false; A.gameRoot.add(m); return m;
      };
      A._modeFX.tide=mk(0xff3d7f); A._modeFX.tideCore=mk(0xff9ec4);
      A._modeFX.lock=mk(0xff5a6e); A._modeFX.arenaL=mk(0x63d2ff); A._modeFX.arenaR=mk(0x63d2ff);
    }
    const fx=A._modeFX;
    for(const k in fx) fx[k].visible=false;
    if((st.tideSpeed||0)>0 && visible(st.tideX,camX,280)){
      const tx=st.tideX, pulse=.30+.05*Math.sin(t*9);
      fx.tide.visible=true; fx.tide.position.set(tx-34,WY(270),18);
      fx.tide.scale.set(68,620,20); fx.tide.material.opacity=pulse;
      fx.tideCore.visible=true; fx.tideCore.position.set(tx-8,WY(270),20);
      fx.tideCore.scale.set(16,620,22); fx.tideCore.material.opacity=.52;
    }
    for(const r of st.runes||[]){
      if(!visible(r.x,camX,110))continue;
      const yy=WY(r.y)+Math.sin(t*3+(r.phase||0))*4;
      if(r.lit){
        put('star',r.x,yy,25,15,15,0,t*1.1,0,{paint:0x2fd6a8,emit:0x20c997,emitI:.18});
      } else {
        put('star',r.x,yy,20,32,32,0,t*1.6,0,{paint:0x7c4dff,emit:0x9d6bff,emitI:.22});
        put('star',r.x,yy,22,18,18,0,-t*2.5,0,{paint:0xd8c4ff,emit:0,emitI:0});
      }
    }
    if((st.holdTotal||0)>0){
      const ax=st.arenaX||0, aw=st.arenaW||480;
      for(const [m,x] of [[fx.arenaL,ax],[fx.arenaR,ax+aw]]){
        if(!visible(x,camX,180))continue;
        m.visible=true; m.position.set(x,WY(260),18); m.scale.set(7,520,16);
        m.material.opacity=.32+.08*Math.sin(t*6);
      }
    }
    if(st.exitLocked){
      const ex=st.level.exit;
      if(visible(ex.x,camX,140)){
        fx.lock.visible=true; fx.lock.position.set(ex.x,WY(ex.y-38),16);
        fx.lock.scale.set(9,98,16); fx.lock.material.opacity=.45+.1*Math.sin(t*8);
      }
    }
    for(const b of st.level.beasts||[]) if((b.armDelay||0)>0 && visible(b.x+b.w/2,camX,120))
      put('bomb',b.x+b.w/2,WY(b.y+b.h),27,34,34,t*8,0,0,{paint:0xff4d4d,emit:0xff3322,emitI:.3});
    r.render(sc,gameCam);
    return true;
  };
})();
