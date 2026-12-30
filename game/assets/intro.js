/* 拾星跃迁 · 开机影片（v1.9 新增）
 * ------------------------------------------------------------------
 * 打开游戏时先播一段 ~9.7s 的电影感开场片，再进入开始界面：
 *   S0 星跃隧道：深空跃迁，星轨拉丝，字幕逐字浮现
 *   S1 标题揭幕：《拾星跃迁》星环 + 逐字弹入 + 星屑爆发
 *   S2 七位跃迁者：7 张角色立绘依次登场（按离中心距离弹出）
 *   S3 六大玩法蒙太奇：闯关 / 竞速 / 逃生 / 清剿 / 解谜 / 坚守 六连小剧场
 *   S4 定版：标题 + 标语 + "点击任意处 · 开始拾星" + 七角色群像
 *
 * 设计约束：
 *  - 纯 Canvas 2D + WebAudio 合成音效，零外部依赖；唯一资源是 7 张角色 PNG（本地）。
 *  - 不等待任何 GLB：影片阶段不解析 3D 模型，主游戏初始化在影片结束（或跳过）后才开始，
 *    因此影片本身不会卡；播片期间用户看不到 3D 加载，也彻底消除启动时的长任务冻帧。
 *  - 自动禁用：?intro=0 / ?intro=off / navigator.webdriver === true（自动化测试）
 *    强制开启：?intro=1（测试影片本身）
 *
 * 对外接口 window.SkyIntro：
 *   available          是否启用（启用时主脚本通过 bindBoot 交棒）
 *   bindBoot(fn)       注册"继续启动主游戏"的回调
 *   skip()             立即跳过影片
 *   abort()            无 WebGL 等异常时立刻撤掉遮罩
 */
(function () {
  'use strict';

  // ---------------- 0. 开关 ----------------
  var qs = (typeof location !== 'undefined' && location.search) || '';
  var FORCE_ON = /[?&]intro=(1|on|true)\b/i.test(qs);
  var DISABLED = !FORCE_ON && (/[?&]intro=(0|off|false)\b/i.test(qs) || window.__SKY_INTRO_OFF__ === true || navigator.webdriver === true);

  if (DISABLED) {
    window.SkyIntro = { available: false, bindBoot: function (cb) { try { cb(); } catch (e) { } }, skip: function () { }, abort: function () { }, replay: function () { } };
    return;
  }

  // ---------------- 1. 常量与工具 ----------------
  var W = 960, H = 540;
  var T = {
    tunnel: 0,       // 星跃隧道
    title: 1.5,      // 标题揭幕
    cast: 3.15,      // 角色走场
    modes: 5.3,      // 玩法蒙太奇
    modeLen: 0.4667, // 每个玩法小剧场时长
    finale: 8.1,     // 定版
    end: 9.75        // 自动落幕
  };
  var FONT = '"PingFang SC","Microsoft YaHei","Hiragino Sans GB","Noto Sans CJK SC","Noto Sans SC",sans-serif';
  var MOBILE = (function () {
    var ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|BlackBerry|IEMobile|Opera Mini|Windows Phone/i.test(ua)) return true;
    if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;
    return navigator.maxTouchPoints > 0 && !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
  })();

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sat(v) { return clamp(v, 0, 1); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mix(c1, c2, t) {
    var r = Math.round(lerp(c1[0], c2[0], t)), g = Math.round(lerp(c1[1], c2[1], t)), b = Math.round(lerp(c1[2], c2[2], t));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function hex(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgba(h, a) { var c = typeof h === 'string' ? hex(h) : h; return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  var ease = {
    outCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
    inCubic: function (t) { return t * t * t; },
    outQuint: function (t) { return 1 - Math.pow(1 - t, 5); },
    inOutCubic: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    outBack: function (t, s) { s = s === undefined ? 1.70158 : s; return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); },
    outExpo: function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }
  };
  function mulberry32(a) {
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function rr(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  // 五角星路径
  function starPath(c, x, y, ro, ri, n, rot) {
    n = n || 5; rot = rot === undefined ? -Math.PI / 2 : rot; ri = ri === undefined ? ro * 0.42 : ri;
    c.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var r = i % 2 ? ri : ro, a = rot + i * Math.PI / n;
      var px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (i) c.lineTo(px, py); else c.moveTo(px, py);
    }
    c.closePath();
  }
  // 四芒星（十字星芒）
  function sparklePath(c, x, y, r, rot) {
    rot = rot || 0; var k = r * 0.22;
    c.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = rot + i * Math.PI / 4, rad = i % 2 ? k : r;
      var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (i) c.lineTo(px, py); else c.moveTo(px, py);
    }
    c.closePath();
  }
  // 逐字排版（带字距）
  function spacedText(c, text, x, y, font, color, spacing, align, alpha) {
    var chars = Array.from(text), i, widths = [], total = 0;
    c.save();
    c.font = font; c.textBaseline = 'middle'; c.textAlign = 'left';
    for (i = 0; i < chars.length; i++) { var w = c.measureText(chars[i]).width; widths.push(w); total += w; }
    total += spacing * Math.max(0, chars.length - 1);
    var sx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    c.globalAlpha = alpha === undefined ? 1 : alpha;
    c.fillStyle = color;
    for (i = 0; i < chars.length; i++) { c.fillText(chars[i], sx, y); sx += widths[i] + spacing; }
    c.restore();
    return total;
  }

  // ---------------- 2. 内容数据 ----------------
  var CHARS = [
    { name: '黄色胶囊', img: 'assets/characters/cards/minion.png', color: '#FFD34E' },
    { name: '憨豆先生', img: 'assets/characters/cards/bean.png', color: '#E8A87C' },
    { name: '奶龙', img: 'assets/characters/cards/nailong.png', color: '#FFC94D' },
    { name: '怪兽伙伴', img: 'assets/characters/cards/monster.png', color: '#7FD6C6' },
    { name: '超人强', img: 'assets/characters/cards/chaorenqiang.png', color: '#4C86FF' },
    { name: '波比', img: 'assets/characters/cards/bobi.png', color: '#35B7FF' },
    { name: '猪猪侠', img: 'assets/characters/cards/zhuzhuxia.png', color: '#E63037' }
  ];
  var MODES = [
    { badge: '闯关', name: '星轨闯关', verb: '抵达终点旗', color: '#FFD34E' },
    { badge: '竞速', name: '限时竞速', verb: '倒计时内冲线', color: '#7FFFD4' },
    { badge: '逃生', name: '星蚀逃生', verb: '甩开身后星蚀潮', color: '#FF6B9D' },
    { badge: '清剿', name: '怪兽清剿', verb: '踩头 / 冲刺清怪', color: '#FF9F43' },
    { badge: '解谜', name: '符文解谜', verb: '点亮三枚星核符文', color: '#A78BFA' },
    { badge: '坚守', name: '星核坚守', verb: '光环内撑过兽潮', color: '#63D2FF' }
  ];

  // ---------------- 3. 预生成静态素材（确定性随机） ----------------
  var STARS = [];
  (function () {
    var r = mulberry32(20261230);
    for (var i = 0; i < 170; i++) STARS.push({ x: r() * W, y: r() * H * 0.82, r: 0.5 + r() * 1.5, ph: r() * 6.28, sp: 0.5 + r() * 1.8, warm: r() < 0.24 });
  })();
  var DUST = [];
  (function () {
    var r = mulberry32(77001);
    for (var i = 0; i < 46; i++) DUST.push({ x: r() * W, y: r() * H, r: 0.8 + r() * 2.0, vx: (r() - 0.5) * 9, vy: -6 - r() * 14, ph: r() * 6.28, a: 0.12 + r() * 0.3 });
  })();
  // 星跃隧道粒子
  var WARP = [];
  (function () {
    var r = mulberry32(424242);
    for (var i = 0; i < 260; i++) WARP.push({ a: r() * Math.PI * 2, rad: 0.12 + r() * 0.95, z: r(), sp: 0.38 + r() * 0.52, warm: r() < 0.3, big: r() < 0.12 });
  })();
  // 标题星屑爆裂
  var BURST = [];
  (function () {
    var r = mulberry32(9911);
    for (var i = 0; i < 46; i++) BURST.push({ a: r() * Math.PI * 2, d: 60 + r() * 420, s: 1.4 + r() * 3.6, sp: 0.35 + r() * 0.55, rot: r() * 6.28 });
  })();
  // 角色走场时的星屑
  var SPARKS = [];
  (function () {
    var r = mulberry32(1337);
    for (var i = 0; i < 64; i++) SPARKS.push({ x: r() * W, y: 120 + r() * 400, r: 1 + r() * 2.6, sp: 20 + r() * 42, ph: r() * 6.28, drift: (r() - 0.5) * 22, warm: r() < 0.5 });
  })();
  // 浮空岛
  var ISLES = [
    { x: 118, y: 446, s: 1.05, ph: 0.2, a: 0.92 },
    { x: 836, y: 462, s: 1.25, ph: 1.1, a: 0.88 },
    { x: 388, y: 506, s: 0.72, ph: 2.3, a: 0.6 },
    { x: 668, y: 412, s: 0.6, ph: 3.5, a: 0.52 },
    { x: 214, y: 300, s: 0.36, ph: 4.2, a: 0.34 },
    { x: 760, y: 296, s: 0.4, ph: 5.1, a: 0.32 }
  ];

  // ---------------- 4. 音频（WebAudio 实时合成配乐/音效） ----------------
  var audio = (function () {
    var ac = null, master = null, noiseBuf = null, dead = false, evs = [], ei = 0;
    function ensure() {
      if (ac || dead) return ac;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { dead = true; return null; }
        ac = new AC();
        master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
        var len = Math.floor(ac.sampleRate * 1.5), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0), r = mulberry32(5);
        for (var i = 0; i < len; i++) d[i] = r() * 2 - 1;
        noiseBuf = buf;
        if (ac.state === 'suspended') { ac.resume().catch(function () { }); }
      } catch (e) { dead = true; ac = null; }
      return ac;
    }
    function unlock() { if (ac && ac.state !== 'running') { try { ac.resume(); } catch (e) { } } }
    function tone(freq, dur, type, vol, o) {
      if (!ac || ac.state !== 'running') return;
      o = o || {};
      try {
        var t0 = ac.currentTime + (o.delay || 0);
        var os = ac.createOscillator(), g = ac.createGain();
        os.type = type || 'sine'; os.frequency.setValueAtTime(freq, t0);
        if (o.to) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + (o.attack || 0.008));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        os.connect(g); g.connect(master); os.start(t0); os.stop(t0 + dur + 0.06);
      } catch (e) { }
    }
    function noise(dur, vol, f0, f1, q) {
      if (!ac || ac.state !== 'running' || !noiseBuf) return;
      try {
        var t0 = ac.currentTime;
        var src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q || 0.9;
        bp.frequency.setValueAtTime(f0, t0); bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(bp); bp.connect(g); g.connect(master); src.start(t0); src.stop(t0 + dur + 0.05);
      } catch (e) { }
    }
    function pad(freqs, dur, vol, type) {
      for (var i = 0; i < freqs.length; i++) tone(freqs[i], dur, type || 'triangle', vol * (i === 0 ? 1.15 : 0.8), { attack: 0.16 });
    }
    function kick(vol) { tone(118, 0.34, 'sine', vol || 0.2, { to: 40, attack: 0.004 }); }
    function sparkle(freq, delay, vol) { tone(freq, 0.5, 'sine', vol || 0.045, { delay: delay || 0, attack: 0.006 }); tone(freq * 2, 0.22, 'sine', (vol || 0.045) * 0.5, { delay: delay || 0, attack: 0.006 }); }

    evs = [
      { t: 0.06, f: function () { tone(55, 1.0, 'sine', 0.10); tone(82.4, 0.9, 'sine', 0.06); noise(0.9, 0.11, 420, 2400, 0.7); } },
      { t: 0.92, f: function () { tone(73.4, 0.8, 'sine', 0.085); tone(110, 0.7, 'triangle', 0.035); } },
      { t: 1.38, f: function () { noise(0.22, 0.16, 600, 3600, 0.8); tone(280, 0.22, 'sawtooth', 0.045, { to: 1000 }); } },
      { t: 1.55, f: function () { kick(0.24); pad([220, 261.6, 329.6, 440], 1.45, 0.042); sparkle(1760, 0.02, 0.035); sparkle(2637, 0.12, 0.025); } },
      { t: 2.02, f: function () { pad([174.6, 220, 261.6, 349.2], 0.95, 0.032); } },
      { t: 2.56, f: function () { [659.3, 784, 880, 1046.5].forEach(function (f, i) { tone(f, 0.28, 'sine', 0.04, { delay: i * 0.065 }); }); } },
      // S2 角色出场：五声音阶上行
      { t: 3.28, f: function () { tone(392, 0.3, 'triangle', 0.06); } },
      { t: 3.37, f: function () { tone(523.3, 0.28, 'triangle', 0.055); } },
      { t: 3.46, f: function () { tone(587.3, 0.26, 'triangle', 0.05); } },
      { t: 3.55, f: function () { tone(659.3, 0.26, 'triangle', 0.05); } },
      { t: 3.64, f: function () { tone(784, 0.28, 'triangle', 0.048); } },
      { t: 3.73, f: function () { tone(880, 0.28, 'triangle', 0.045); } },
      { t: 3.82, f: function () { tone(1046.5, 0.4, 'sine', 0.045); tone(523.3, 0.4, 'triangle', 0.04); } },
      { t: 4.35, f: function () { sparkle(1568, 0, 0.028); sparkle(2093, 0.13, 0.022); } },
      // S3 六玩法：每段一个鼓点 + 音高上行
      { t: 5.3, f: function () { kick(0.15); tone(392, 0.14, 'triangle', 0.07); } },
      { t: 5.7667, f: function () { kick(0.15); tone(440, 0.14, 'triangle', 0.07); } },
      { t: 6.2333, f: function () { kick(0.15); tone(493.9, 0.14, 'triangle', 0.07); } },
      { t: 6.7, f: function () { kick(0.15); tone(523.3, 0.14, 'triangle', 0.07); } },
      { t: 7.1667, f: function () { kick(0.15); tone(587.3, 0.14, 'triangle', 0.07); } },
      { t: 7.6333, f: function () { kick(0.15); tone(659.3, 0.16, 'triangle', 0.07); } },
      // S4 定版
      { t: 8.1, f: function () { kick(0.26); pad([261.6, 329.6, 392, 523.3], 1.5, 0.046); } },
      { t: 8.2, f: function () { [784, 1046.5, 1318.5, 1568, 2093].forEach(function (f, i) { sparkle(f, i * 0.09, 0.03); }); } },
      { t: 8.95, f: function () { [523.3, 659.3, 784].forEach(function (f, i) { tone(f, 0.45, 'sine', 0.035, { delay: i * 0.08 }); }); } }
    ];

    return {
      start: function () { ensure(); },
      unlock: unlock,
      tick: function (t) {
        if (!ac) { ensure(); if (!ac) return; }
        if (ac.state !== 'running') return;               // 未获手势解锁前不消耗事件（解锁后可补发 0.35s 内的）
        while (ei < evs.length) {
          if (t < evs[ei].t - 0.02) break;
          var e = evs[ei++];
          if (t - e.t < 0.35) { try { e.f(); } catch (err) { } }
        }
      },
      stop: function () {
        if (!ac) return;
        try {
          for (var i = 0; i < 4; i++) evs.push({ t: -1, f: function () { } }); // noop
          if (master) master.gain.setTargetAtTime(0.0001, ac.currentTime, 0.12);
          var a = ac; setTimeout(function () { try { a.suspend(); } catch (e) { } }, 380);
        } catch (e) { }
      }
    };
  })();

  // ---------------- 5. DOM 与布局 ----------------
  var root = null, cv = null, ctx = null, skipBtn = null, bootVeil = null, bootTxt = null;
  var dpr = 1, vw = 0, vh = 0, sc = 1, portrait = false;
  var dprScale = 1, perfEma = 16, lastPerfAdj = 0;     // 动态分辨率：低端机掉帧时自动降 dpr
  var IMG = CHARS.map(function () { return null; });
  var imgsOk = false;

  function buildDom() {
    var style = document.createElement('style');
    style.id = 'skyIntroStyle';
    style.textContent = [
      '#skyIntro{position:fixed;inset:0;z-index:99999;background:#03060d;overflow:hidden;cursor:pointer;',
      'font-family:' + FONT + ';-webkit-user-select:none;user-select:none;touch-action:none;-webkit-tap-highlight-color:transparent;',
      'opacity:1;transition:opacity .6s ease}',
      '#skyIntro.si-out{opacity:0;pointer-events:none}',
      '#skyIntro canvas{position:absolute;inset:0;width:100%;height:100%;display:block}',
      '#skyIntro .si-skip{position:absolute;right:max(18px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));',
      'padding:9px 18px;border-radius:999px;border:1px solid rgba(255,255,255,.26);background:rgba(8,12,28,.5);',
      'color:rgba(255,246,220,.88);font-weight:600;font-size:13px;letter-spacing:.16em;font-family:inherit;cursor:pointer;',
      'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);z-index:3;transition:border-color .25s,background .25s,color .25s,opacity .3s}',
      '#skyIntro .si-skip:hover{border-color:#FFD34E;color:#FFE9A6;background:rgba(42,32,12,.62)}',
      '#skyIntro .si-skip:active{transform:scale(.96)}',
      '#skyIntro .si-boot{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:26px;',
      'background:radial-gradient(ellipse at 50% 46%,#0e1738 0%,#060a18 55%,#03060d 100%);z-index:4;cursor:default}',
      '#skyIntro .si-boot.on{display:flex}',
      '#skyIntro .si-ring{width:58px;height:58px;border-radius:50%;position:relative;',
      'background:conic-gradient(from 0deg,rgba(255,211,78,0) 0deg,rgba(255,211,78,.95) 120deg,rgba(255,154,60,.95) 210deg,rgba(123,92,255,0) 350deg);',
      'animation:siSpin 1.05s linear infinite;-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));',
      'mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px))}',
      '#skyIntro .si-ring i{position:absolute;inset:11px;border-radius:50%;background:radial-gradient(circle,#FFF3C4 0%,#FFD34E 38%,rgba(255,154,60,0) 72%);opacity:.9}',
      '#skyIntro .si-boot-t{font-size:15px;letter-spacing:.42em;color:#FFE9B0;text-indent:.42em;font-weight:600}',
      '#skyIntro .si-boot-s{font-size:12px;letter-spacing:.3em;color:rgba(200,212,255,.55);text-indent:.3em}',
      '@keyframes siSpin{to{transform:rotate(360deg)}}'
    ].join('');
    document.head.appendChild(style);
    root = document.createElement('div'); root.id = 'skyIntro';
    cv = document.createElement('canvas'); cv.id = 'skyIntroCanvas';
    skipBtn = document.createElement('button'); skipBtn.className = 'si-skip'; skipBtn.type = 'button'; skipBtn.textContent = '跳过 ›';
    bootVeil = document.createElement('div'); bootVeil.className = 'si-boot';
    bootVeil.innerHTML = '<div class="si-ring"><i></i></div><div class="si-boot-t">正在点亮星空</div><div class="si-boot-s">SKY-HOP · 拾星跃迁</div>';
    root.appendChild(cv); root.appendChild(skipBtn); root.appendChild(bootVeil);
    document.body.appendChild(root);
    ctx = cv.getContext('2d', { alpha: false });
  }

  function layout() {
    if (!cv) return;
    vw = window.innerWidth || document.documentElement.clientWidth || 960;
    vh = window.innerHeight || document.documentElement.clientHeight || 540;
    var ratio = Math.min(window.devicePixelRatio || 1, 2) * dprScale;
    // 像素预算：2D 全屏影片在 4K/高 DPR 设备上没必要渲染到 8MP
    var budget = 1920 * 1080 * 2.2, px = vw * vh * ratio * ratio;
    if (px > budget) ratio *= Math.sqrt(budget / px);
    dpr = Math.max(0.68, ratio);
    cv.width = Math.max(1, Math.round(vw * dpr)); cv.height = Math.max(1, Math.round(vh * dpr));
    portrait = MOBILE && vh > vw;                       // 竖屏手机：画面横放 90°（与主游戏一致）
    var aw = portrait ? vh : vw, ah = portrait ? vw : vh;
    sc = Math.min(aw / W, ah / H);
  }
  function applyFrame() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#03060d'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (portrait) { ctx.translate(vw / 2, vh / 2); ctx.rotate(Math.PI / 2); ctx.translate(-vh / 2, -vw / 2); }
    var aw = portrait ? vh : vw, ah = portrait ? vw : vh;
    ctx.translate((aw - W * sc) / 2, (ah - H * sc) / 2);
    ctx.scale(sc, sc);
  }

  // ---------------- 6. 公共绘制块 ----------------
  function fillRadial(x, y, r, stops, x0, y0, r0) {
    // 只填充渐变的外接方框（旧版整屏 fillRect，5~6 层叠加时软件光栅化很吃 pixel）
    var g = ctx.createRadialGradient(x0 === undefined ? x : x0, y0 === undefined ? y : y0, r0 || 0, x, y, r);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 深空静态底图（线性渐变 + 3 团星云 + 地平线暖光）：只画一次，之后每帧 1 次 drawImage
  var bgCv = null, vigCv = null;
  function spaceBackdrop() {
    if (bgCv) return bgCv;
    bgCv = document.createElement('canvas'); bgCv.width = W; bgCv.height = H;
    var c = bgCv.getContext('2d');
    function rad(x, y, r, stops, x0, y0, r0) {
      var gg = c.createRadialGradient(x0 === undefined ? x : x0, y0 === undefined ? y : y0, r0 || 0, x, y, r);
      for (var i = 0; i < stops.length; i++) gg.addColorStop(stops[i][0], stops[i][1]);
      c.fillStyle = gg; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#04070f'); g.addColorStop(0.36, '#0a1130'); g.addColorStop(0.68, '#131e4c'); g.addColorStop(1, '#0a1028');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    rad(260, 560, 560, [[0, 'rgba(96,72,225,.30)'], [0.55, 'rgba(64,50,160,.12)'], [1, 'rgba(0,0,0,0)']]);
    rad(760, 520, 520, [[0, 'rgba(255,150,70,.16)'], [0.5, 'rgba(160,80,60,.06)'], [1, 'rgba(0,0,0,0)']]);
    rad(520, 250, 420, [[0, 'rgba(90,150,255,.12)'], [1, 'rgba(0,0,0,0)']]);
    rad(480, 560, 420, [[0, 'rgba(255,190,90,.20)'], [0.6, 'rgba(255,140,60,.05)'], [1, 'rgba(0,0,0,0)']], 480, 590, 60);
    return bgCv;
  }
  // 暗角遮罩缓存（480×270 低分辨率，柔和渐变放大无瑕疵）
  function drawVignette(a) {
    if (!vigCv) {
      vigCv = document.createElement('canvas'); vigCv.width = 480; vigCv.height = 270;
      var c = vigCv.getContext('2d');
      var g = c.createRadialGradient(240, 135, 150, 240, 135, 320);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.68)');
      c.fillStyle = g; c.fillRect(0, 0, 480, 270);
    }
    ctx.save(); ctx.globalAlpha = a; ctx.drawImage(vigCv, 0, 0, W, H); ctx.restore();
  }
  function drawStarfield(t, heavy) {
    for (var i = 0; i < STARS.length; i++) {
      var s = STARS[i], tw = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(s.ph + t * s.sp * 1.7));
      ctx.globalAlpha = tw * (s.warm ? 0.95 : 0.75);
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#DCE6FF';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.2832); ctx.fill();
      if (s.r > 1.45 && heavy) {
        ctx.globalAlpha = tw * 0.5; ctx.strokeStyle = s.warm ? '#FFE3A0' : '#DCE6FF'; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(s.x - s.r * 3.2, s.y); ctx.lineTo(s.x + s.r * 3.2, s.y);
        ctx.moveTo(s.x, s.y - s.r * 3.2); ctx.lineTo(s.x, s.y + s.r * 3.2); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawDust(t, warm) {
    for (var i = 0; i < DUST.length; i++) {
      var p = DUST[i];
      var x = ((p.x + p.vx * t) % (W + 20) + W + 20) % (W + 20) - 10;
      var y = ((p.y + p.vy * t) % (H + 20) + H + 20) % (H + 20) - 10;
      ctx.globalAlpha = p.a * (0.55 + 0.45 * Math.sin(p.ph + t * 1.4));
      ctx.fillStyle = warm ? '#FFE6A8' : '#9FB6FF';
      ctx.beginPath(); ctx.arc(x, y, p.r, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function drawTree(x, y, h) {
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    ctx.lineTo(x + h * 0.34, y - h * 0.42); ctx.lineTo(x + h * 0.2, y - h * 0.42);
    ctx.lineTo(x + h * 0.46, y); ctx.lineTo(x - h * 0.46, y);
    ctx.lineTo(x - h * 0.2, y - h * 0.42); ctx.lineTo(x - h * 0.34, y - h * 0.42);
    ctx.closePath(); ctx.fill();
  }
  function drawIsles(t, alphaMul) {
    alphaMul = alphaMul === undefined ? 1 : alphaMul;
    for (var i = 0; i < ISLES.length; i++) {
      var I = ISLES[i], bob = Math.sin(t * 0.55 + I.ph) * 5;
      ctx.save();
      ctx.translate(I.x, I.y + bob); ctx.scale(I.s, I.s);
      ctx.globalAlpha = I.a * alphaMul;
      // 底部垂落的岩锥
      var gg = ctx.createLinearGradient(0, 0, 0, 78);
      gg.addColorStop(0, '#131d40'); gg.addColorStop(1, '#080d20');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.moveTo(-92, 2);
      ctx.quadraticCurveTo(-62, 42, -18, 62);
      ctx.quadraticCurveTo(-4, 72, 8, 60);
      ctx.quadraticCurveTo(56, 44, 88, 2);
      ctx.closePath(); ctx.fill();
      // 岩壁裂纹高光
      ctx.strokeStyle = 'rgba(120,150,230,.18)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-60, 14); ctx.lineTo(-34, 44); ctx.moveTo(30, 10); ctx.lineTo(18, 40); ctx.moveTo(66, 10); ctx.lineTo(48, 34); ctx.stroke();
      // 草皮
      ctx.fillStyle = '#143c46'; ctx.beginPath(); ctx.ellipse(0, 2, 92, 13, 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#1f6a5c'; ctx.beginPath(); ctx.ellipse(0, -2, 92, 10, 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(126,232,180,.35)'; ctx.beginPath(); ctx.ellipse(-14, -5, 58, 4.2, 0, 0, 6.2832); ctx.fill();
      // 树
      ctx.fillStyle = '#0a1730';
      drawTree(-46, -4, 30); drawTree(22, -6, 40); drawTree(60, -3, 24); drawTree(-14, -5, 18);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 深空背景（S1 / S2 / S4 共用）
  function drawSpace(t, opt) {
    opt = opt || {};
    ctx.drawImage(spaceBackdrop(), 0, 0);
    drawStarfield(t, true);
    drawDust(t, true);
    if (!opt.noIsles) drawIsles(t, opt.isleAlpha === undefined ? 1 : opt.isleAlpha);
  }

  // 旋绕星环（标题 & 定版共用）
  function drawOrbitRing(cx, cy, t, rx, ry, rot, alpha, scaleK) {
    scaleK = scaleK === undefined ? 1 : scaleK;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(1, ry / rx);
    ctx.globalAlpha = alpha;
    // 细环
    ctx.strokeStyle = 'rgba(255,220,140,.34)'; ctx.lineWidth = 1.6 / scaleK;
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,170,255,.22)'; ctx.lineWidth = 3.2 / scaleK;
    ctx.beginPath(); ctx.arc(0, 0, rx + 12, 0.25, 1.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, rx + 12, 3.45, 4.55); ctx.stroke();
    ctx.restore();
    // 环上星点
    var n = 3;
    for (var i = 0; i < n; i++) {
      var a = t * (0.36 + i * 0.11) + i * 2.1 + 0.4;
      var px = cx + Math.cos(a) * rx * Math.cos(rot) - Math.sin(a) * ry * Math.sin(rot);
      var py = cy + Math.cos(a) * rx * Math.sin(rot) + Math.sin(a) * ry * Math.cos(rot);
      var pr = (i === 0 ? 7 : 4.5) * (0.85 + 0.15 * Math.sin(t * 3 + i));
      var gg = ctx.createRadialGradient(px, py, 0, px, py, pr * 5.5);
      gg.addColorStop(0, 'rgba(255,246,210,.95)'); gg.addColorStop(0.22, 'rgba(255,211,78,.75)'); gg.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.globalAlpha = alpha; ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(px, py, pr * 5.5, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#FFFBE6'; sparklePath(ctx, px, py, pr * 1.9, t * 0.8 + i); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 金色渐变标题（逐字弹入）
  function drawLogo(text, cx, cy, size, t0, step, dur, t, alphaMul, glowK) {
    var chars = Array.from(text), i, widths = [], total = 0, gap = size * 0.065;
    ctx.save();
    ctx.font = '900 ' + size + 'px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (i = 0; i < chars.length; i++) { widths.push(ctx.measureText(chars[i]).width); total += widths[i]; }
    total += gap * (chars.length - 1);
    var x = cx - total / 2;
    glowK = glowK === undefined ? 1 : glowK;
    for (i = 0; i < chars.length; i++) {
      var w = widths[i], ccx = x + w / 2; x += w + gap;
      var p = sat((t - (t0 + i * step)) / dur);
      if (p <= 0) continue;
      var e = ease.outBack(p, 2.1);
      ctx.save();
      ctx.translate(ccx, cy + (1 - e) * size * 0.26);
      ctx.scale(0.5 + 0.5 * e, 0.5 + 0.5 * e);
      ctx.globalAlpha = sat(p * 1.9) * alphaMul;
      // 外发光
      ctx.shadowColor = 'rgba(255,166,54,.62)'; ctx.shadowBlur = size * 0.30 * glowK;
      ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.105;
      ctx.strokeStyle = 'rgba(42,22,74,.96)'; ctx.strokeText(chars[i], 0, 0);
      ctx.shadowBlur = 0;
      // 二次描边（暖色内描边）
      ctx.lineWidth = size * 0.038; ctx.strokeStyle = 'rgba(255,236,170,.9)'; ctx.strokeText(chars[i], 0, 0);
      // 金色渐变填充
      var gl = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.48);
      gl.addColorStop(0, '#FFFCEB'); gl.addColorStop(0.34, '#FFE680'); gl.addColorStop(0.68, '#FFBB3F'); gl.addColorStop(1, '#E8771C');
      ctx.fillStyle = gl; ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
    return total;
  }

  // ---------------- 7. S0 星跃隧道 ----------------
  function drawTunnel(t, p) {
    // 背景
    ctx.fillStyle = '#03050d'; ctx.fillRect(0, 0, W, H);
    var pulse = 0.5 + 0.5 * Math.sin(p * Math.PI);
    fillRadial(480, 270, 120 + 460 * p, [[0, 'rgba(48,74,190,' + (0.35 + 0.35 * p) + ')'], [0.45, 'rgba(24,36,120,.30)'], [1, 'rgba(3,5,13,0)']]);
    // 跃迁拉丝星轨
    var i, s;
    for (i = 0; i < WARP.length; i++) {
      var q = WARP[i];
      var z = q.z - p * 0.9 * q.sp; z = z - Math.floor(z);         // 0..1，0 最近
      var z0 = Math.min(1, z + 0.018 + 0.05 * p * q.sp);
      var k = 1 / (0.08 + z * 1.55), k0 = 1 / (0.08 + z0 * 1.55);
      var dx = Math.cos(q.a) * q.rad * 720, dy = Math.sin(q.a) * q.rad * 400;
      var x1 = 480 + dx * k * 0.42, y1 = 270 + dy * k * 0.42;
      var x0 = 480 + dx * k0 * 0.42, y0 = 270 + dy * k0 * 0.42;
      if (x1 < -60 || x1 > W + 60 || y1 < -60 || y1 > H + 60) continue;
      var a = sat(1.15 - z * 1.15) * (0.35 + 0.65 * p);
      ctx.globalAlpha = a;
      ctx.strokeStyle = q.warm ? '#FFE2A0' : '#B9CCFF';
      ctx.lineWidth = (q.big ? 2.8 : 1.5) * (0.45 + k * 0.28);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // 速度线：由中心向外的短射线
    var rr2 = mulberry32(Math.floor(t * 14) + 7);
    ctx.lineCap = 'round';
    for (i = 0; i < 18; i++) {
      var ang = rr2() * 6.2832, r0 = 120 + rr2() * 200, r1 = r0 + 40 + rr2() * 150;
      ctx.globalAlpha = 0.10 + rr2() * 0.18;
      ctx.strokeStyle = '#CFE0FF'; ctx.lineWidth = 1 + rr2() * 1.4;
      ctx.beginPath(); ctx.moveTo(480 + Math.cos(ang) * r0, 270 + Math.sin(ang) * r0 * 0.62);
      ctx.lineTo(480 + Math.cos(ang) * r1, 270 + Math.sin(ang) * r1 * 0.62); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // 中心光核
    var cr = 26 + 16 * pulse + 12 * Math.sin(t * 9);
    var gg = ctx.createRadialGradient(480, 270, 0, 480, 270, cr * 6.5);
    gg.addColorStop(0, 'rgba(255,254,244,1)'); gg.addColorStop(0.1, 'rgba(255,236,164,.96)');
    gg.addColorStop(0.28, 'rgba(255,180,70,.55)'); gg.addColorStop(0.6, 'rgba(123,92,255,.16)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(480, 270, cr * 6.5, 0, 6.2832); ctx.fill();
    // 十字星芒
    ctx.fillStyle = 'rgba(255,250,225,.9)';
    sparklePath(ctx, 480, 270, cr * 2.5 + 8 * Math.sin(t * 7), t * 0.5); ctx.fill();
    // 中心细环
    ctx.strokeStyle = 'rgba(255,225,150,.5)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(480, 270, 46 + 12 * pulse, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,180,255,.3)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(480, 270, 66 + 22 * pulse, 0, 6.2832); ctx.stroke();
    // 暗角
    drawVignette(1);
    // 字幕（打字机）
    var line = '星雨坠落的夜晚，群星在等待一位跃迁者。';
    var n = Math.floor(sat((t - 0.34) / 0.95) * line.length + 0.001);
    if (n > 0) {
      var sub = line.slice(0, n);
      var a = sat((t - 0.3) / 0.3) * sat((1.5 - t) / 0.22);
      ctx.save();
      ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '500 21px ' + FONT;
      ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 12;
      ctx.fillStyle = '#DCE4FF';
      ctx.fillText(sub, 480, 470);
      if (n < line.length) { ctx.fillStyle = 'rgba(255,236,170,.8)'; ctx.fillRect(480 + ctx.measureText(sub).width / 2 + 5, 460, 2, 20); }
      ctx.restore();
    }
    // 白闪（本镜末尾）
    if (t > 1.34) {
      var wf = sat((t - 1.34) / 0.2);
      fillRadial(480, 270, 700, [[0, 'rgba(255,252,238,' + (wf * 0.95) + ')'], [0.5, 'rgba(255,240,200,' + (wf * 0.75) + ')'], [1, 'rgba(255,220,160,' + (wf * 0.35) + ')']]);
      ctx.fillStyle = 'rgba(255,251,236,' + (wf * 0.9) + ')'; ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------------- 8. S1 标题揭幕 ----------------
  function drawTitle(t, p) {
    drawSpace(t, { isleAlpha: 0.95 });
    // 白闪退去
    if (p < 0.24) { ctx.fillStyle = 'rgba(255,251,236,' + (1 - p / 0.24) + ')'; ctx.fillRect(0, 0, W, H); }
    var inA = sat((t - T.title) / 0.28);
    // 星环
    var ringK = ease.outCubic(sat((t - (T.title + 0.02)) / 0.8));
    drawOrbitRing(480, 232, t, 300 * (0.6 + 0.4 * ringK), 79 * (0.6 + 0.4 * ringK), -0.16, inA * (0.55 + 0.45 * ringK), 1);
    // 背后光晕
    fillRadial(480, 240, 300, [[0, 'rgba(255,196,84,' + (0.16 * inA) + ')'], [0.55, 'rgba(255,150,60,' + (0.05 * inA) + ')'], [1, 'rgba(0,0,0,0)']], 480, 240, 40);
    // 星屑爆发
    var bp = sat((t - (T.title + 0.12)) / 0.95);
    if (bp > 0 && bp < 1) {
      for (var i = 0; i < BURST.length; i++) {
        var b = BURST[i], d = 50 + b.d * ease.outCubic(bp);
        var x = 480 + Math.cos(b.a) * d, y = 236 + Math.sin(b.a) * d * 0.5;
        var a = (1 - bp) * sat(bp * 6);
        ctx.globalAlpha = a; ctx.fillStyle = i % 3 ? '#FFE28C' : '#FFF8E0';
        sparklePath(ctx, x, y, b.s * (1.3 - bp * 0.5), b.rot + bp * 3.2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // 标题四字
    drawLogo('拾星跃迁', 480, 232, 108, T.title + 0.06, 0.088, 0.42, t, 1, 1.15);
    // 副标 SKY-HOP
    var p2 = sat((t - (T.title + 0.52)) / 0.45);
    if (p2 > 0) {
      var e2 = ease.outCubic(p2);
      ctx.save(); ctx.globalAlpha = e2;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 8;
      spacedText(ctx, 'SKY-HOP', 480, 326 + (1 - e2) * 8, '700 21px ' + FONT, 'rgba(206,220,255,.92)', lerp(22, 13, e2), 'center', e2);
      ctx.restore();
    }
    // 信息条
    var p3 = sat((t - (T.title + 0.72)) / 0.5);
    if (p3 > 0) {
      var e3 = ease.outCubic(p3);
      ctx.save(); ctx.globalAlpha = e3;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 8;
      spacedText(ctx, '46 关 · 6 大玩法 · 7 位跃迁者', 480, 362 + (1 - e3) * 8, '600 19px ' + FONT, '#FFE6AE', 3, 'center', e3);
      // 两侧装饰线
      var lw = 120 * e3;
      ctx.strokeStyle = 'rgba(255,211,78,.55)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(480 - 190 - lw, 362); ctx.lineTo(480 - 190, 362);
      ctx.moveTo(480 + 190, 362); ctx.lineTo(480 + 190 + lw, 362); ctx.stroke();
      ctx.restore();
    }
    // 暗角
    drawVignette(1);
    // 镜头淡出
    var fo = sat((t - (T.cast - 0.2)) / 0.2);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------------- 9. S2 七位跃迁者 ----------------
  var CAST_DELAY = [3, 2, 4, 1, 5, 0, 6];   // 出场顺序：离中心由近到远（值为角色索引）
  var CAST_DRAW = [0, 6, 1, 5, 2, 4, 3];    // 绘制顺序：远的先画，中间的压在上面
  function drawCast(t, p) {
    drawSpace(t, { isleAlpha: 0.5 });
    // 聚光
    fillRadial(480, 330, 430, [[0, 'rgba(120,130,255,.26)'], [0.5, 'rgba(90,80,220,.10)'], [1, 'rgba(0,0,0,0)']]);
    // 顶部小标题
    var hp = sat((t - (T.cast + 0.1)) / 0.5), he = ease.outCubic(hp);
    if (hp > 0) {
      ctx.save(); ctx.globalAlpha = he;
      ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 8;
      spacedText(ctx, '七 位 跃 迁 者', 480, 54 + (1 - he) * 8, '700 21px ' + FONT, '#FFE9B6', 2, 'center', he);
      ctx.strokeStyle = 'rgba(255,211,78,.45)'; ctx.lineWidth = 1.3;
      var lw = 110 * he;
      ctx.beginPath(); ctx.moveTo(480 - 150 - lw, 54); ctx.lineTo(480 - 150, 54); ctx.moveTo(480 + 150, 54); ctx.lineTo(480 + 150 + lw, 54); ctx.stroke();
      ctx.restore();
    }
    // 星屑上飘
    for (var si = 0; si < SPARKS.length; si++) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp) % 470 + 470) % 470 + 90;
      var xx = s.x + Math.sin(t * 0.7 + s.ph) * s.drift;
      ctx.globalAlpha = sat((t - T.cast) / 0.6) * (0.2 + 0.55 * (0.5 + 0.5 * Math.sin(s.ph + t * 2.2)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, xx, yy, s.r * 1.7, t * 0.4 + s.ph); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 地面光带
    var gg = ctx.createLinearGradient(0, 404, 0, 470);
    gg.addColorStop(0, 'rgba(110,120,255,0)'); gg.addColorStop(0.55, 'rgba(120,130,255,.22)'); gg.addColorStop(1, 'rgba(10,14,40,0)');
    ctx.fillStyle = gg; ctx.fillRect(60, 404, 840, 66);
    var zk = 1 + 0.016 * sat((t - T.cast) / 2.2);         // 缓推镜头
    ctx.save(); ctx.translate(480, 330); ctx.scale(zk, zk); ctx.translate(-480, -330);
    for (var d = 0; d < CAST_DRAW.length; d++) {
      var i = CAST_DRAW[d];
      var delayIdx = CAST_DELAY.indexOf(i), dist = Math.abs(i - 3);
      var img = IMG[i];
      var start = T.cast + 0.12 + delayIdx * 0.092;
      var pi = sat((t - start) / 0.46);
      if (pi <= 0) continue;
      var ei = ease.outBack(pi, 1.7);
      var sizeK = 1 - 0.12 * dist / 3;
      var ih = 232 * sizeK, iw = ih * 0.8;
      var bx = 480 + (i - 3) * 126;
      var bob = Math.sin(t * 1.9 + i * 0.9) * 3.5;
      var by = 434 + (1 - ei) * 84 + bob;                 // 脚底基线
      var A = sat(pi * 2.3);
      // 入场扩散环
      if (pi < 1) {
        var r1 = 30 + 110 * ease.outCubic(pi), a1 = (1 - pi) * 0.55;
        ctx.strokeStyle = rgba(CHARS[i].color, a1 * A); ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(bx, by - 4, r1, r1 * 0.3, 0, 0, 6.2832); ctx.stroke();
      }
      // 站立光斑
      var og = ctx.createRadialGradient(bx, by - 2, 0, bx, by - 2, 92 * sizeK);
      og.addColorStop(0, rgba(CHARS[i].color, 0.34 * A)); og.addColorStop(0.45, rgba(CHARS[i].color, 0.12 * A)); og.addColorStop(1, rgba(CHARS[i].color, 0));
      ctx.fillStyle = og; ctx.beginPath(); ctx.ellipse(bx, by, 96 * sizeK, 26 * sizeK, 0, 0, 6.2832); ctx.fill();
      // 角色立绘
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = A;
        ctx.translate(bx, by); ctx.rotate((1 - ei) * (i < 3 ? -0.07 : 0.07));
        ctx.drawImage(img, -iw / 2, -ih, iw, ih);
        ctx.restore();
      } else {
        // 图片未就绪时的柔光占位（几乎不会出现：0.9s 预载 + 3.2s 后才出场）
        ctx.globalAlpha = A * 0.35; ctx.fillStyle = CHARS[i].color;
        rr(ctx, bx - iw * 0.3, by - ih * 0.86, iw * 0.6, ih * 0.86, 30); ctx.fill(); ctx.globalAlpha = 1;
      }
      // 名字
      var np = sat((t - (start + 0.16)) / 0.3);
      if (np > 0) {
        ctx.save(); ctx.globalAlpha = np * A;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 8;
        ctx.font = '700 ' + (15 * Math.max(0.86, sizeK)) + 'px ' + FONT;
        ctx.fillStyle = '#FFF6E0'; ctx.fillText(CHARS[i].name, bx, by + 32);
        ctx.shadowBlur = 0;
        var nw = ctx.measureText(CHARS[i].name).width;
        ctx.fillStyle = CHARS[i].color; ctx.globalAlpha = np * A * 0.9;
        rr(ctx, bx - nw / 2, by + 44, nw, 2.4, 1.2); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
    // 暗角 + 转场压暗
    drawVignette(1);
    var fo = sat((t - (T.modes - 0.18)) / 0.18);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------------- 10. S3 六玩法小剧场 ----------------
  // 小剧场公共：框内底 + 星点
  function miniBG(color, t) {
    var g = ctx.createLinearGradient(0, 0, 0, 360);
    g.addColorStop(0, '#0a1026'); g.addColorStop(1, '#04060e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 570, 360);
    var rg = ctx.createRadialGradient(285, 210, 20, 285, 210, 380);
    rg.addColorStop(0, rgba(color, 0.30)); rg.addColorStop(0.55, rgba(color, 0.10)); rg.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, 570, 360);
    var tg = ctx.createLinearGradient(0, 0, 0, 190);
    tg.addColorStop(0, rgba(color, 0.14)); tg.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = tg; ctx.fillRect(0, 0, 570, 190);
    var r = mulberry32(88);
    for (var i = 0; i < 30; i++) {
      var x = r() * 570, y = r() * 250, s = 0.6 + r() * 1.3, ph = r() * 6.28;
      ctx.globalAlpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(ph + t * 2));
      ctx.fillStyle = '#DCE6FF'; ctx.beginPath(); ctx.arc(x, y, s, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function miniGround(x, y, w, h, color) {
    // 土体
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#4a3a30'); g.addColorStop(1, '#2b211d');
    ctx.fillStyle = g; rr(ctx, x, y, w, h + 8, 8); ctx.fill();
    // 草皮
    ctx.fillStyle = color || '#3BA76A';
    rr(ctx, x - 3, y - 5, w + 6, 15, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.16)'; rr(ctx, x + 4, y - 3, w - 8, 4, 2); ctx.fill();
  }
  // 小人：脚在 (x,y)，h 默认 46
  function miniHero(x, y, color, t, run, air, flip) {
    ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
    var ph = t * 11, baseA = ctx.globalAlpha;
    var sw = run && !air ? Math.sin(ph) * 6 : (air ? 4.5 : 0);
    // 影子
    ctx.globalAlpha = baseA * (air ? 0.16 : 0.34); ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(0, 1, 11, 3.2, 0, 0, 6.2832); ctx.fill(); ctx.globalAlpha = baseA;
    // 腿
    ctx.strokeStyle = '#2c2748'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-3.2, -11); ctx.lineTo(-3.2 - sw * 0.9, air ? -2 : 0);
    ctx.moveTo(3.2, -11); ctx.lineTo(3.2 + sw * 0.9, air ? -2 : 0);
    ctx.stroke();
    // 披风（向后飘）
    ctx.fillStyle = rgba(color, 0.75);
    ctx.beginPath(); ctx.moveTo(-5, -27); ctx.quadraticCurveTo(-19 - (run ? 6 : 2), -20 + Math.sin(ph * 0.6) * 3, -12, -8);
    ctx.quadraticCurveTo(-7, -12, -4, -18); ctx.closePath(); ctx.fill();
    // 身体
    ctx.fillStyle = color; rr(ctx, -8, -27, 16, 19, 8); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.22)'; rr(ctx, -5.5, -25, 5, 11, 2.5); ctx.fill();
    // 头
    ctx.fillStyle = '#FFE1C4'; ctx.beginPath(); ctx.arc(0, -34, 9.4, 0, 6.2832); ctx.fill();
    // 头发/帽檐
    ctx.fillStyle = '#2f2a52'; ctx.beginPath(); ctx.arc(0, -36.4, 9.4, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
    ctx.fillStyle = '#1b1a33'; ctx.beginPath(); ctx.arc(0, -34, 9.4, Math.PI * 1.06, Math.PI * 1.94); ctx.fill();
    // 眼睛
    ctx.fillStyle = '#221c33'; ctx.beginPath(); ctx.arc(4.2, -33.2, 1.5, 0, 6.2832); ctx.fill();
    ctx.restore();
  }
  function miniStar(x, y, r, rot, a) {
    ctx.save(); ctx.globalAlpha = a === undefined ? 1 : a;
    var gg = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
    gg.addColorStop(0, 'rgba(255,236,150,.85)'); gg.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#FFD84E'; starPath(ctx, x, y, r, r * 0.45, 5, rot || -Math.PI / 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,220,.85)'; starPath(ctx, x, y, r * 0.5, r * 0.22, 5, rot || -Math.PI / 2); ctx.fill();
    ctx.restore();
  }
  function miniFlag(x, y, t) {
    // 旗杆 + 红旗
    ctx.strokeStyle = '#d9d2c0'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 58); ctx.stroke();
    ctx.fillStyle = '#FFD34E'; ctx.beginPath(); ctx.arc(x, y - 61, 4, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#E2443C';
    ctx.beginPath(); ctx.moveTo(x + 2, y - 56);
    ctx.quadraticCurveTo(x + 22, y - 52 + Math.sin(t * 6) * 3, x + 44, y - 47);
    ctx.quadraticCurveTo(x + 22, y - 42, x + 2, y - 33); ctx.closePath(); ctx.fill();
  }

  function miniClassic(p, t, color) {
    // 金色：三平台跳跃 + 吃星 + 终点旗
    miniBG(color, t);
    var plats = [[14, 296, 150], [212, 268, 128], [386, 236, 150]];
    for (var i = 0; i < plats.length; i++) miniGround(plats[i][0], plats[i][1], plats[i][2], 40, '#3BA76A');
    miniFlag(504, 236, t);
    // 路径：两段跳
    var x, y, air = false, onPlat = 0;
    if (p < 0.5) {
      var q = p / 0.5; x = lerp(66, 268, q); y = 248 - Math.sin(Math.PI * q) * 64 + Math.sin(Math.PI * q) * 0; air = true;
      if (q > 0.86) { air = false; y = 268 - 46; }
    } else {
      var q2 = (p - 0.5) / 0.5; x = lerp(268, 452, q2); y = 220 - Math.sin(Math.PI * q2) * 58; air = true;
      if (q2 > 0.88) { air = false; y = 236 - 46; }
    }
    // 星星
    var sxs = [[120, 242], [208, 190], [318, 208], [420, 176], [470, 196]];
    for (var k = 0; k < sxs.length; k++) {
      var d = Math.hypot(sxs[k][0] - x, sxs[k][1] - (y - 24));
      var a = sat(1.2 - d / 60);
      if (p > 0.02) miniStar(sxs[k][0], sxs[k][1], 8, t * 2 + k, a > 0.05 ? a : 0.85);
    }
    miniHero(x, y, '#FFD34E', t, true, air, false);
  }

  function miniRace(p, t, color) {
    // 青色：速度线 + 残影冲刺 + 倒计时
    miniBG(color, t);
    // 背景速度线
    var r = mulberry32(9);
    for (var i = 0; i < 13; i++) {
      var yy = 40 + r() * 250, sp = 0.4 + r() * 0.35, len = 40 + r() * 90;
      var xx = ((r() * 700 - t * 420 * sp) % 700 + 700) % 700 - 60;
      ctx.globalAlpha = 0.18 + r() * 0.25; ctx.strokeStyle = '#BFF7E6'; ctx.lineWidth = 1.6 + r() * 1.6;
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + len, yy); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    miniGround(0, 300, 570, 46, '#2FA88B');
    // 终点光柱
    var gx = 492;
    var pg = ctx.createLinearGradient(gx, 120, gx, 300);
    pg.addColorStop(0, 'rgba(127,255,212,0)'); pg.addColorStop(0.6, 'rgba(127,255,212,.4)'); pg.addColorStop(1, 'rgba(127,255,212,.7)');
    ctx.fillStyle = pg; ctx.fillRect(gx - 5, 130, 10, 170);
    miniFlag(gx + 8, 300, t);
    // 冲刺 + 残影
    var e = ease.inOutCubic(p), hx = lerp(64, 432, e), hy = 300 - 46;
    for (var k = 3; k >= 1; k--) {
      var ex = hx - k * 15 * (0.5 + e);
      ctx.globalAlpha = 0.20 - k * 0.045;
      miniHero(ex, hy, '#7FFFD4', t - k * 0.035, true, false, false);
    }
    ctx.globalAlpha = 1;
    miniHero(hx, hy, '#7FFFD4', t, true, false, false);
    // 倒计时环
    var cx = 86, cy = 82, R = 40;
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(127,255,212,.22)';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = '#7FFFD4'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + (1 - p) * 6.2832); ctx.stroke();
    ctx.fillStyle = '#EFFFFA'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 25px ' + FONT; ctx.fillText((10 * (1 - p)).toFixed(1), cx, cy + 1);
    ctx.font = '600 10px ' + FONT; ctx.fillStyle = 'rgba(200,255,238,.7)'; ctx.fillText('SEC', cx, cy + 54);
  }

  function miniEscape(p, t, color) {
    // 粉红：星蚀潮从左侧追来
    miniBG(color, t);
    miniGround(0, 300, 570, 46, '#3E8E7A');
    // 星蚀潮：左侧推进的波浪（多层正弦）
    var front = 52 + 190 * p + Math.sin(t * 3) * 8;
    for (var layer = 0; layer < 3; layer++) {
      var x0 = front + layer * 16;
      var g = ctx.createLinearGradient(0, 0, x0 + 80, 0);
      g.addColorStop(0, layer === 0 ? '#3b0a52' : layer === 1 ? '#5a1380' : '#7a229e');
      g.addColorStop(1, layer === 0 ? '#7a1d8f' : layer === 1 ? '#a13bb5' : '#c95bd0');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(x0, 0);
      for (var y = 0; y <= 360; y += 24) {
        var wx = x0 + Math.sin(y * 0.03 + t * 3.2 + layer * 1.1) * 13 + Math.sin(y * 0.062 - t * 2.2 + layer) * 4;
        ctx.lineTo(wx, y);
      }
      ctx.lineTo(0, 360); ctx.closePath();
      ctx.globalAlpha = layer === 0 ? 0.92 : layer === 1 ? 0.72 : 0.5;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 潮里的小眼睛/气泡
    for (var i = 0; i < 8; i++) {
      var ex = 20 + ((i * 37 + front * 0.4) % Math.max(20, front - 10)), ey = 60 + i * 34 + Math.sin(t * 3 + i) * 8;
      ctx.globalAlpha = 0.3 + 0.25 * Math.sin(t * 4 + i * 1.7);
      ctx.fillStyle = '#F7A8FF'; ctx.beginPath(); ctx.arc(ex, ey, 2.4 + (i % 3), 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 潮头警示锯齿
    ctx.strokeStyle = 'rgba(255,170,230,.7)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (var yy = 0; yy <= 360; yy += 18) {
      var wx2 = front + 30 + Math.sin(yy * 0.045 + t * 4.2) * 14;
      if (yy === 0) ctx.moveTo(wx2, yy); else ctx.lineTo(wx2, yy);
    }
    ctx.stroke();
    // 小人向右逃
    var hx = 292 + 118 * ease.outCubic(p), hy = 300 - 46;
    miniHero(hx, hy, '#FF6B9D', t, true, false, false);
    // 奔跑扬尘
    for (var d = 0; d < 4; d++) {
      var dp = (t * 5 + d * 0.25) % 1;
      ctx.globalAlpha = (1 - dp) * 0.4; ctx.fillStyle = '#FFC3D8';
      ctx.beginPath(); ctx.arc(hx - 12 - dp * 26, hy + 2 - dp * 12, 2 + dp * 3.4, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 警示牌
    ctx.fillStyle = 'rgba(255,107,157,.16)'; rr(ctx, 20, 18, 132, 30, 15); ctx.fill();
    ctx.strokeStyle = 'rgba(255,107,157,.7)'; ctx.lineWidth = 1.4; rr(ctx, 20, 18, 132, 30, 15); ctx.stroke();
    ctx.fillStyle = '#FFD0E0'; ctx.font = '700 13px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('⚠ 星蚀潮逼近', 34, 34);
    // 向右箭头
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    var ax = hx + 26 + ((t * 60) % 10);
    ctx.beginPath(); ctx.moveTo(ax, hy - 12); ctx.lineTo(ax + 10, hy - 4); ctx.lineTo(ax, hy + 4); ctx.stroke();
  }

  function miniPurge(p, t, color) {
    // 橙色：冲刺星刃击碎怪兽 + 解锁终点
    miniBG(color, t);
    miniGround(0, 300, 570, 46, '#3B9A6E');
    // 终点门：解锁前暗，命中后亮
    var open = sat((p - 0.56) / 0.2);
    ctx.fillStyle = open > 0.1 ? rgba('#FF9F43', 0.18 + 0.25 * open) : 'rgba(100,110,140,.18)';
    rr(ctx, 456, 196, 76, 104, 12); ctx.fill();
    ctx.strokeStyle = open > 0.1 ? rgba('#FFB05C', 0.55 + 0.4 * open) : 'rgba(150,160,190,.4)'; ctx.lineWidth = 3;
    rr(ctx, 456, 196, 76, 104, 12); ctx.stroke();
    ctx.fillStyle = open > 0.3 ? '#FFE3B0' : 'rgba(180,190,210,.35)'; ctx.font = '700 12px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(open > 0.3 ? 'OPEN' : 'LOCK', 494, 248);
    // 怪兽
    var alive = p < 0.55;
    if (alive) {
      var bx = 322 + Math.sin(t * 2.2) * 4, by = 300 - 34 + Math.abs(Math.sin(t * 3.2)) * 3;
      miniMonster(bx, by, t, 1);
    } else {
      // 碎片四散
      var fp = sat((p - 0.55) / 0.45), r = mulberry32(31);
      for (var i = 0; i < 22; i++) {
        var a = r() * 6.2832, d = (30 + r() * 120) * ease.outCubic(fp), sz = 2 + r() * 4;
        var fx = 322 + Math.cos(a) * d, fy = 266 + Math.sin(a) * d * 0.8 + fp * fp * 70;
        ctx.globalAlpha = (1 - fp) * 0.95;
        ctx.fillStyle = i % 4 === 0 ? '#FFE08A' : i % 3 === 0 ? '#B07BFF' : '#FF9F43';
        if (i % 3 === 0) { starPath(ctx, fx, fy, sz * 1.4, sz * 0.6, 5, fp * 5 + i); ctx.fill(); }
        else { ctx.beginPath(); ctx.arc(fx, fy, sz, 0, 6.2832); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
      // 命中闪光环
      var rr1 = 20 + 150 * ease.outCubic(fp), ra = (1 - fp) * 0.8;
      ctx.strokeStyle = 'rgba(255,225,150,' + ra + ')'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(322, 266, rr1, 0, 6.2832); ctx.stroke();
      // +150 飘字
      var tp = sat((p - 0.55) / 0.35);
      if (tp > 0) {
        ctx.globalAlpha = sat(1 - tp * 0.9); ctx.fillStyle = '#FFE08A'; ctx.font = '800 26px ' + FONT;
        ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 6;
        ctx.fillText('+150', 322, 190 - tp * 34); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      }
    }
    // 小人冲刺
    var hx, air = false;
    if (p < 0.55) { hx = lerp(72, 282, ease.inCubic(p / 0.55)); air = true; }
    else { hx = lerp(282, 330, sat((p - 0.55) / 0.25)); air = p < 0.82; }
    var hy = air ? 300 - 46 - Math.sin(Math.PI * sat((p) / 0.55)) * 26 : 300 - 46;
    // 星刃弧光（冲刺时）
    if (p < 0.66) {
      var k = sat(1 - p / 0.66);
      ctx.save(); ctx.globalAlpha = 0.75 * k; ctx.strokeStyle = '#FFD34E';
      for (var w = 0; w < 3; w++) {
        ctx.lineWidth = 5 - w * 1.3;
        ctx.beginPath(); ctx.arc(hx - 10, hy - 24, 30 + w * 12, -0.9, 0.9); ctx.stroke();
      }
      ctx.restore();
      // 速度线
      ctx.strokeStyle = 'rgba(255,225,150,' + (0.6 * k) + ')'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (var l = 0; l < 6; l++) { ctx.beginPath(); ctx.moveTo(hx - 30 - l * 14, hy - 10 - l * 7); ctx.lineTo(hx - 58 - l * 18, hy - 10 - l * 7); ctx.stroke(); }
    }
    miniHero(hx, hy, '#FFB44E', t, true, air, false);
  }
  function miniMonster(x, y, t, k) {
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
    var bob = Math.sin(t * 3.2) * 2.5; ctx.translate(0, bob);
    // 角
    ctx.fillStyle = '#3a2a61';
    ctx.beginPath(); ctx.moveTo(-20, -20); ctx.lineTo(-30, -40); ctx.lineTo(-8, -26); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(20, -20); ctx.lineTo(30, -40); ctx.lineTo(8, -26); ctx.closePath(); ctx.fill();
    // 身体
    var g = ctx.createRadialGradient(-8, -12, 4, 0, 0, 40);
    g.addColorStop(0, '#5b3e93'); g.addColorStop(1, '#2b1a52');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -4, 34, 30, 0, 0, 6.2832); ctx.fill();
    // 肚皮
    ctx.fillStyle = '#3a2566'; ctx.beginPath(); ctx.ellipse(0, 8, 20, 15, 0, 0, 6.2832); ctx.fill();
    // 眼睛
    ctx.fillStyle = '#FFF8E0'; ctx.beginPath(); ctx.arc(-12, -12, 7.5, 0, 6.2832); ctx.arc(12, -12, 7.5, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#1c1230'; ctx.beginPath(); ctx.arc(-10, -11, 3.2, 0, 6.2832); ctx.arc(14, -11, 3.2, 0, 6.2832); ctx.fill();
    // 嘴 + 牙
    ctx.fillStyle = '#180f2c'; rr(ctx, -12, 0, 24, 9, 4.5); ctx.fill();
    ctx.fillStyle = '#FFF8E0';
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-5, 6); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(6, 6); ctx.lineTo(9, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function miniPuzzle(p, t, color) {
    // 紫色：三枚符文依次点亮 → 符文门开启
    miniBG(color, t);
    miniGround(0, 300, 570, 46, '#3F5E86');
    // 门（中间偏右）
    var open = sat((p - 0.7) / 0.22);
    var gxg = 430, gy = 196, gw = 96, gh = 104;
    // 门内光
    var pg = ctx.createLinearGradient(0, gy, 0, gy + gh);
    pg.addColorStop(0, 'rgba(196,170,255,' + (0.15 + open * 0.6) + ')'); pg.addColorStop(1, 'rgba(140,100,255,' + (0.1 + open * 0.4) + ')');
    ctx.fillStyle = pg; ctx.fillRect(gxg + 6, gy + 6, gw - 12, gh - 6);
    // 门框
    ctx.strokeStyle = 'rgba(167,139,250,.75)'; ctx.lineWidth = 4; rr(ctx, gxg, gy, gw, gh, 10); ctx.stroke();
    // 两扇门
    var slide = open * (gw / 2 - 3);
    ctx.fillStyle = '#1b1840';
    ctx.save(); ctx.translate(gxg + gw / 2 - slide, 0);
    rr(ctx, -gw / 2 + 2, gy + 4, gw / 2 - 4, gh - 6, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(167,139,250,.5)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.translate(gxg + gw / 2 + slide, 0);
    rr(ctx, 2, gy + 4, gw / 2 - 4, gh - 6, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(167,139,250,.5)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
    // 门开光束
    if (open > 0.15) {
      ctx.save(); ctx.globalAlpha = open * 0.7;
      var bg = ctx.createRadialGradient(gxg + gw / 2, gy + gh / 2, 4, gxg + gw / 2, gy + gh / 2, 110);
      bg.addColorStop(0, 'rgba(210,190,255,.7)'); bg.addColorStop(1, 'rgba(160,120,255,0)');
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(gxg + gw / 2, gy + gh / 2, 110, 0, 6.2832); ctx.fill();
      ctx.restore();
    }
    // 三枚符文
    var xs = [96, 222, 348], ys = [182, 168, 182];
    for (var i = 0; i < 3; i++) {
      var litAt = 0.12 + i * 0.24, lit = p > litAt;
      var lp = lit ? sat((p - litAt) / 0.25) : 0;
      miniRune(xs[i], ys[i] + Math.sin(t * 2 + i * 1.3) * 4, 25, lit ? lp : 0, i, t);
      if (lit && lp < 1) {
        ctx.strokeStyle = 'rgba(210,190,255,' + (1 - lp) * 0.8 + ')'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(xs[i], ys[i], 26 + 44 * ease.outCubic(lp), 0, 6.2832); ctx.stroke();
      }
    }
    // 小人（跳跃触碰符文感）
    var st = Math.floor(p * 3.2), q = (p * 3.2) % 1;
    var hx = lerp([150, 276, 400, 360][Math.min(3, st)], [150, 276, 400, 360][Math.min(3, st) + 1] || 360, ease.outCubic(sat(q * 1.6)));
    var jump = Math.sin(Math.PI * sat(q * 1.6)) * 30;
    miniHero(hx, 300 - 46 - jump, '#B79BFF', t, true, jump > 6, false);
    // 顶部状态
    var litN = p > 0.6 ? 3 : p > 0.36 ? 2 : p > 0.12 ? 1 : 0;
    ctx.fillStyle = '#E7DCFF'; ctx.font = '700 13px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('星核符文 ' + litN + '/3', 22, 32);
  }
  function miniRune(x, y, r, lit, idx, t) {
    ctx.save(); ctx.translate(x, y);
    if (lit > 0.05) {
      var gg = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 2.4);
      gg.addColorStop(0, 'rgba(190,160,255,' + 0.55 * lit * (0.7 + 0.3 * Math.sin(t * 5)) + ')');
      gg.addColorStop(1, 'rgba(140,100,255,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 0, r * 2.4, 0, 6.2832); ctx.fill();
    }
    // 外六边形（light 时填充+描边）
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 3, px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = lit > 0.05 ? 'rgba(76,52,150,' + (0.5 + 0.4 * lit) + ')' : 'rgba(36,32,72,.8)';
    ctx.fill();
    ctx.strokeStyle = lit > 0.05 ? 'rgba(220,204,255,' + (0.6 + 0.4 * lit) + ')' : 'rgba(140,132,200,.45)';
    ctx.lineWidth = 2.4; ctx.stroke();
    // 内部符号（三种形状）
    ctx.strokeStyle = lit > 0.05 ? '#FFF4D0' : 'rgba(170,164,220,.5)';
    ctx.lineWidth = 2.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (idx === 0) { ctx.moveTo(0, -10); ctx.lineTo(9, 7); ctx.lineTo(-9, 7); ctx.closePath(); }
    else if (idx === 1) { ctx.arc(0, -1, 8, 0.6, 5.65); ctx.moveTo(0, -11); ctx.lineTo(0, -1); }
    else { ctx.moveTo(-9, 0); ctx.lineTo(0, -9); ctx.lineTo(9, 0); ctx.lineTo(0, 9); ctx.closePath(); }
    ctx.stroke();
    ctx.restore();
  }
  function miniSurvival(p, t, color) {
    // 蓝色：光环内坚守 + 陨石雨
    miniBG(color, t);
    miniGround(0, 300, 570, 46, '#2F6FA6');
    // 光环圈
    var cx = 285, cy = 268;
    ctx.save();
    var g = ctx.createRadialGradient(cx, cy, 20, cx, cy, 196);
    g.addColorStop(0, 'rgba(99,210,255,.16)'); g.addColorStop(0.75, 'rgba(99,210,255,.10)'); g.addColorStop(1, 'rgba(99,210,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, 196, 74, 0, 0, 6.2832); ctx.fill();
    // 光环边界（双环脉动）
    for (var k = 0; k < 2; k++) {
      ctx.strokeStyle = 'rgba(99,210,255,' + (k ? 0.35 : 0.85) + ')'; ctx.lineWidth = k ? 5 : 2.6;
      var pr = 1 + (k ? 0.03 : 0.012) * Math.sin(t * 4 + k);
      ctx.beginPath(); ctx.ellipse(cx, cy, 196 * pr, 74 * pr, 0, 0, 6.2832); ctx.stroke();
    }
    ctx.restore();
    // 中心星核（悬浮发光核心）
    var coreY = 150 + Math.sin(t * 2.4) * 4;
    var bg2 = ctx.createRadialGradient(cx, coreY, 0, cx, coreY, 38);
    bg2.addColorStop(0, 'rgba(230,250,255,.95)'); bg2.addColorStop(0.35, 'rgba(99,210,255,.7)'); bg2.addColorStop(1, 'rgba(99,210,255,0)');
    ctx.fillStyle = bg2; ctx.beginPath(); ctx.arc(cx, coreY, 38, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#EAFBFF'; sparklePath(ctx, cx, coreY, 17, t * 0.8); ctx.fill();
    // 星核光束照向下方的守护者
    var cg = ctx.createLinearGradient(0, coreY + 8, 0, 240);
    cg.addColorStop(0, 'rgba(160,235,255,.30)'); cg.addColorStop(1, 'rgba(99,210,255,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(cx - 6, coreY + 6); ctx.lineTo(cx + 6, coreY + 6); ctx.lineTo(cx + 30, 240); ctx.lineTo(cx - 30, 240); ctx.closePath(); ctx.fill();
    // 小人 + 护盾泡
    var hx = cx, hy = 300 - 46;
    ctx.save();
    ctx.strokeStyle = 'rgba(160,230,255,.75)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(hx, hy - 27, 36 + Math.sin(t * 5) * 2, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = 'rgba(99,210,255,.10)'; ctx.fill();
    ctx.restore();
    miniHero(hx, hy, '#63D2FF', t, false, false, false);
    // 陨石雨：4 颗相位不同
    for (var i = 0; i < 4; i++) {
      var ph = ((p * 1.8 + i * 0.26) % 1);
      var sx = 180 + i * 68, sy = 10 + ph * 214;
      if (ph < 0.85) {
        // 尾焰
        var tg = ctx.createLinearGradient(sx, sy - 46, sx, sy);
        tg.addColorStop(0, 'rgba(255,150,80,0)'); tg.addColorStop(1, 'rgba(255,170,90,.85)');
        ctx.strokeStyle = tg; ctx.lineWidth = 5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(sx, sy - 46); ctx.lineTo(sx, sy - 4); ctx.stroke();
        ctx.fillStyle = '#FFB35C'; ctx.beginPath(); ctx.arc(sx, sy, 7, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#FFE9C0'; ctx.beginPath(); ctx.arc(sx - 2, sy - 2, 2.6, 0, 6.2832); ctx.fill();
      } else {
        // 命中光环扩散
        var hp2 = (ph - 0.85) / 0.15;
        ctx.strokeStyle = 'rgba(255,200,140,' + (1 - hp2) * 0.8 + ')'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(sx, 232, 6 + 24 * hp2, 0, 6.2832); ctx.stroke();
      }
    }
    // 顶部倒计时
    var left = 18 - Math.floor(p * 4.5);
    ctx.fillStyle = 'rgba(99,210,255,.16)'; rr(ctx, 20, 18, 138, 30, 15); ctx.fill();
    ctx.strokeStyle = 'rgba(99,210,255,.7)'; ctx.lineWidth = 1.4; rr(ctx, 20, 18, 138, 30, 15); ctx.stroke();
    ctx.fillStyle = '#CFF4FF'; ctx.font = '700 13px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('✦ 星空坚守  ' + left + 's', 34, 34);
  }

  var MINI = [miniClassic, miniRace, miniEscape, miniPurge, miniPuzzle, miniSurvival];

  function drawModes(t) {
    var k = clamp(Math.floor((t - T.modes) / T.modeLen), 0, 5);
    var p = sat((t - (T.modes + k * T.modeLen)) / T.modeLen);
    var M = MODES[k], col = M.color, colH = hex(col);
    var local = t - (T.modes + k * T.modeLen);
    // 背景
    ctx.fillStyle = '#04060e'; ctx.fillRect(0, 0, W, H);
    var gg = ctx.createLinearGradient(0, 0, W, H);
    gg.addColorStop(0, '#070b1c'); gg.addColorStop(1, '#03050c');
    ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H);
    fillRadial(610, 290, 470, [[0, rgba(col, 0.26)], [0.45, rgba(col, 0.08)], [1, rgba(col, 0)]]);
    // 斜向光束
    ctx.save(); ctx.globalAlpha = 0.10; ctx.fillStyle = rgba(col, 1);
    ctx.beginPath(); ctx.moveTo(180, 0); ctx.lineTo(310, 0); ctx.lineTo(90, H); ctx.lineTo(-40, H); ctx.closePath(); ctx.fill();
    ctx.restore();
    // 入场
    var inE = ease.outCubic(sat(local / 0.13));
    var inA = sat(local / 0.10);
    // 左栏（序号 / 徽章 / 名 / 动词）
    var lx = 62 + (1 - inE) * 26;
    ctx.save(); ctx.globalAlpha = inA;
    // 序号
    ctx.font = '800 86px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = rgba(col, 0.5); ctx.lineWidth = 1.6; ctx.fillStyle = rgba(col, 0.12);
    var numT = '0' + (k + 1);
    ctx.fillText(numT, lx, 132); ctx.strokeText(numT, lx, 132);
    // 徽章
    ctx.font = '800 26px ' + FONT;
    var bw = ctx.measureText(M.badge).width + 34;
    ctx.fillStyle = col; rr(ctx, lx, 186, bw, 42, 21); ctx.fill();
    ctx.fillStyle = '#0a0d1c'; ctx.textAlign = 'left'; ctx.fillText(M.badge, lx + 17, 208);
    // 玩法名
    ctx.fillStyle = '#FFF8EA'; ctx.font = '900 42px ' + FONT;
    ctx.shadowColor = rgba(col, 0.55); ctx.shadowBlur = 18;
    ctx.fillText(M.name, lx, 274); ctx.shadowBlur = 0;
    // 动词
    ctx.fillStyle = 'rgba(226,234,255,.82)'; ctx.font = '500 19px ' + FONT;
    ctx.fillText(M.verb, lx, 318);
    // 小装饰线
    ctx.strokeStyle = rgba(col, 0.7); ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(lx, 346); ctx.lineTo(lx + 54, 346); ctx.stroke();
    ctx.restore();
    // 演示框
    var fx = 330 + (1 - inE) * 34, fy = 86, fw = 570, fh = 360;
    ctx.save(); ctx.globalAlpha = inA;
    // 外发光
    ctx.save(); ctx.shadowColor = rgba(col, 0.85); ctx.shadowBlur = 30;
    ctx.fillStyle = '#070b1a'; rr(ctx, fx, fy, fw, fh, 26); ctx.fill();
    ctx.restore();
    // 内容（裁剪）
    ctx.save();
    rr(ctx, fx, fy, fw, fh, 24); ctx.clip();
    ctx.translate(fx, fy);
    MINI[k](p, t, col);
    // 内暗角
    var vg = ctx.createRadialGradient(fw / 2, fh / 2, fh * 0.35, fw / 2, fh / 2, fh * 0.86);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.46)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, fw, fh);
    ctx.restore();
    // 描边
    ctx.strokeStyle = rgba(col, 0.85); ctx.lineWidth = 3; rr(ctx, fx, fy, fw, fh, 24); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.2; rr(ctx, fx + 3, fy + 3, fw - 6, fh - 6, 22); ctx.stroke();
    ctx.restore();
    // 底部指示点（居中）
    for (var i = 0; i < 6; i++) {
      var on = i === k, dx = 480 + (i - 2.5) * 34;
      ctx.globalAlpha = on ? 1 : 0.32;
      ctx.fillStyle = on ? MODES[i].color : '#CDD8FF';
      rr(ctx, dx - (on ? 11 : 4), 494, on ? 22 : 8, 8, 4); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 顶部小标
    ctx.globalAlpha = 0.72;
    spacedText(ctx, '6 大玩法 · 轮番上阵', 480, 52, '700 17px ' + FONT, '#E7ECFF', 6, 'center', 0.72);
    ctx.globalAlpha = 1;
    // 切镜白闪（每段开头 0.1s）
    var fl = sat(1 - local / 0.1);
    if (fl > 0) { ctx.fillStyle = rgba(col, 0.22 * fl); ctx.fillRect(0, 0, W, H); }
    // 暗角
    drawVignette(1);
    // 进入/离开黑场
    var cin = 1 - sat(local / 0.14);
    var cout = sat((t - (T.finale - 0.16)) / 0.16);
    var blk = Math.max(cin * 0.9, cout);
    if (blk > 0) { ctx.fillStyle = 'rgba(3,6,13,' + blk + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------------- 11. S4 定版 ----------------
  function drawFinale(t, p) {
    drawSpace(t, { isleAlpha: 0.9 });
    var inA = sat(p / 0.36);
    if (t < T.finale + 0.2) { ctx.fillStyle = 'rgba(3,6,13,' + (1 - sat((t - T.finale) / 0.2)) + ')'; ctx.fillRect(0, 0, W, H); }
    // 星环
    var rk = ease.outCubic(sat((t - T.finale) / 0.8));
    drawOrbitRing(480, 206, t, 260 * (0.7 + 0.3 * rk), 72 * (0.7 + 0.3 * rk), 0.14, inA * 0.9, 1);
    fillRadial(480, 210, 290, [[0, 'rgba(255,196,84,' + (0.15 * inA) + ')'], [1, 'rgba(0,0,0,0)']], 480, 210, 30);
    // 标题
    drawLogo('拾星跃迁', 480, 200, 92, T.finale + 0.06, 0.075, 0.4, t, 1, 1.2);
    // 标语
    var p2 = sat((t - (T.finale + 0.42)) / 0.4), e2 = ease.outCubic(p2);
    if (p2 > 0) {
      ctx.save(); ctx.globalAlpha = e2;
      ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 8;
      spacedText(ctx, '星海无垠 · 一跃千里', 480, 282 + (1 - e2) * 6, '600 22px ' + FONT, '#FFE9BC', 6, 'center', e2);
      ctx.restore();
    }
    // CTA 按钮（呼吸发光）
    var p3 = sat((t - (T.finale + 0.52)) / 0.4), e3 = ease.outBack(p3, 1.4);
    if (p3 > 0) {
      var bw = 318, bh = 54, bx = 480 - bw / 2, by = 336 + (1 - e3) * 10;
      var breath = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3.4));
      ctx.save(); ctx.globalAlpha = sat(p3 * 2) ;
      ctx.shadowColor = 'rgba(255,200,90,' + (0.75 * breath) + ')'; ctx.shadowBlur = 26;
      var bg = ctx.createLinearGradient(0, by, 0, by + bh);
      bg.addColorStop(0, 'rgba(84,60,18,.92)'); bg.addColorStop(1, 'rgba(44,30,10,.92)');
      ctx.fillStyle = bg; rr(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,211,78,' + (0.65 + 0.35 * breath) + ')'; ctx.lineWidth = 2;
      rr(ctx, bx, by, bw, bh, bh / 2); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 19px ' + FONT;
      ctx.fillStyle = 'rgba(255,240,200,' + (0.78 + 0.22 * breath) + ')';
      spacedText(ctx, '点击任意处 · 开始拾星', 480, by + bh / 2 + 1, '700 19px ' + FONT, ctx.fillStyle, 3, 'center', 1);
      ctx.restore();
    }
    // 信息条
    var p4 = sat((t - (T.finale + 0.7)) / 0.4);
    if (p4 > 0) {
      ctx.save(); ctx.globalAlpha = p4 * 0.78;
      spacedText(ctx, '46 关 · 6 大玩法 · 7 位跃迁者 · 星刃冲刺 / 护盾 / 连击', 480, 416, '500 15px ' + FONT, '#C9D4FF', 2, 'center', p4 * 0.78);
      ctx.restore();
    }
    // 底部七角色群像
    for (var i = 0; i < 7; i++) {
      var img = IMG[i], ap = sat((t - (T.finale + 0.3 + i * 0.05)) / 0.4), ae = ease.outCubic(ap);
      if (ap <= 0) continue;
      var ih = 88, iw = 70.4, cx = 480 + (i - 3) * 78, cy = 536 - (1 - ae) * 36;
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.globalAlpha = ap * 0.96; ctx.drawImage(img, cx - iw / 2, cy - ih, iw, ih); ctx.globalAlpha = 1;
      }
    }
    // 星屑上飘
    for (var si = 0; si < SPARKS.length; si += 2) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp * 1.3) % 500 + 500) % 500 + 40;
      ctx.globalAlpha = inA * (0.12 + 0.4 * (0.5 + 0.5 * Math.sin(s.ph + t * 2.4)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, s.x + Math.sin(t * 0.6 + s.ph) * s.drift, yy, s.r * 1.5, t * 0.4 + s.ph); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawVignette(1);
    // 自动落幕前淡出
    var fo = sat((t - (T.end - 0.38)) / 0.38);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------------- 12. 状态机与帧循环 ----------------
  var state = 'idle';      // idle → play → boot → done
  var t0 = 0, lastNow = 0, tt = 0, raf = 0;
  var bootCb = null, bootStarted = false, bootWaitStart = 0, bootGood = 0;
  // 影片进入定版后提前把控制权交给主游戏：3D 初始化与影片最后 1 秒重叠，缩短"正在点亮星空"等待
  function startBootOnce() {
    if (bootStarted) return;
    bootStarted = true;
    if (bootCb) { var cb = bootCb; bootCb = null; try { cb(); } catch (e) { console.error('[SkyIntro] boot cb', e); } }
  }

  function renderFrame(t) {
    applyFrame();
    if (t < T.title) drawTunnel(t, sat(t / T.title));
    else if (t < T.cast) drawTitle(t, t - T.title);
    else if (t < T.modes) drawCast(t, t - T.cast);
    else if (t < T.finale) drawModes(t);
    else drawFinale(t, t - T.finale);
    // 电影颗粒感（稀疏、极淡）
    if ((t * 1000 | 0) % 3 === 0) {
      ctx.globalAlpha = 0.035; ctx.fillStyle = '#FFFFFF';
      var gr = mulberry32((t * 60 | 0) + 5);
      for (var i = 0; i < 26; i++) ctx.fillRect(gr() * W, gr() * H, 1.4, 1.4);
      ctx.globalAlpha = 1;
    }
    // 全局上下黑边（电影宽银幕感）
    var barH = 0;
    ctx.fillStyle = '#020409';
    ctx.fillRect(0, 0, W, barH); ctx.fillRect(0, H - barH, W, barH);
  }

  function loop(now) {
    if (state !== 'play') return;
    var raw = now - lastNow; lastNow = now;
    if (raw < 0) raw = 0;
    var dt = raw / 1000;
    if (dt > 0.2) dt = 0.2;               // 后台切回/极端卡顿不拖慢整条时间轴（旧版 0.1s 上限会把 10s 影片拖成 20s）
    tt += dt;
    perfEma = perfEma * 0.9 + Math.min(160, raw) * 0.1;
    if (tt - lastPerfAdj > 1.25) {        // 每 1.25s 检查一次：持续掉帧就降渲染分辨率（真机与模拟器都适用）
      lastPerfAdj = tt;
      if (perfEma > 38 && dprScale > 0.7) {
        dprScale = Math.max(0.68, dprScale * 0.82);
        layout();
        try { renderFrame(tt); } catch (e) { }
      }
    }
    if (tt >= T.finale + 0.28) startBootOnce();
    try { renderFrame(tt); } catch (e) { /* 影片绘制异常不能卡死进程 */ console.error('[SkyIntro]', e); }
    try { audio.tick(tt); } catch (e) { }
    if (tt >= T.end) { finish(); return; }
    raf = requestAnimationFrame(loop);
  }

  function startPlay() {
    buildDom();
    layout();
    window.addEventListener('resize', function () { if (state === 'play') layout(); }, { passive: true });
    window.addEventListener('orientationchange', function () { setTimeout(function () { if (state === 'play') layout(); }, 160); });
    // 预载 7 张角色立绘（约 150KB × 7，本地文件很快）
    var loaded = 0;
    CHARS.forEach(function (c, i) {
      var im = new Image();
      im.onload = function () { IMG[i] = im; loaded++; if (loaded === CHARS.length) imgsOk = true; };
      im.onerror = function () { loaded++; };
      im.src = c.img;
      IMG[i] = im;
    });
    // 输入（window 捕获阶段）：播放期间吞掉点击/按键，避免手机端点击跳过时顺带触发全屏/按钮；
    // 并借首次手势解锁 WebAudio 上下文
    var onPointer = function (e) {
      if (state !== 'play') return;
      audio.unlock();
      e.preventDefault(); e.stopPropagation();
      skip();
    };
    var onKey = function (e) {
      if (state !== 'play') return;
      audio.unlock();
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape' || e.code === 'NumpadEnter' || e.code === 'KeyS') {
        e.preventDefault(); e.stopPropagation();
        skip();
      }
    };
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey, true);
    try { audio.start(); } catch (e) { }
    state = 'play'; tt = 0; lastNow = performance.now(); t0 = lastNow;
    raf = requestAnimationFrame(loop);
  }

  function skip() {
    if (state !== 'play') return;
    cancelAnimationFrame(raf);
    finish();
  }

  function reveal() {
    if (state !== 'boot') return;
    state = 'done';
    try { audio.stop(); } catch (e) { }
    if (bootVeil) bootVeil.classList.remove('on');
    if (root) {
      root.classList.add('si-out');
      var r = root; root = null;
      setTimeout(function () { if (r && r.parentNode) r.parentNode.removeChild(r); }, 720);
    }
    window.removeEventListener('resize', onBootResize);
  }
  function onBootResize() { /* 遮罩由 CSS 自适应 */ }

  // 影片结束 → 黑幕过渡 → 通知主游戏初始化 → 等 3D 首帧就绪后揭幕
  function finish() {
    if (state === 'boot' || state === 'done') return;
    state = 'boot';
    cancelAnimationFrame(raf);
    if (skipBtn) skipBtn.style.display = 'none';
    if (bootVeil) bootVeil.classList.add('on');
    startBootOnce();
    bootWaitStart = performance.now(); bootGood = 0;
    var tick = function () {
      if (state !== 'boot') return;
      var A = window.ThreeApp;
      var ok = !!(A && A.ready && A.gameReady && A.chars && A.chars.some(Boolean));
      if (ok) bootGood++; else bootGood = 0;
      var dt = performance.now() - bootWaitStart;
      if (bootGood >= 3 || dt > 14000) { reveal(); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // ---------------- 13. 对外接口 ----------------
  window.SkyIntro = {
    available: true,
    playing: function () { return state === 'play'; },
    time: function () { return tt; },          // 当前播放进度（秒），测试/调试用
    // 调试/验收：冻结在指定时刻（停止循环，只画这一帧），resume() 恢复播放
    freezeAt: function (t) {
      if (state !== 'play' && state !== 'hold') return false;
      cancelAnimationFrame(raf); state = 'hold';
      tt = Math.max(0, Math.min(T.end - 0.02, +t || 0));
      try { renderFrame(tt); } catch (e) { console.error('[SkyIntro]', e); }
      return true;
    },
    resume: function () {
      if (state !== 'hold') return;
      state = 'play'; lastNow = performance.now(); perfEma = 16; lastPerfAdj = tt;
      raf = requestAnimationFrame(loop);
    },
    skip: skip,
    abort: function () {                       // 主游戏无 WebGL：立刻撤掉影片，展示降级提示
      if (state === 'boot' || state === 'done') return;
      state = 'done'; cancelAnimationFrame(raf);
      try { audio.stop(); } catch (e) { }
      if (root && root.parentNode) root.parentNode.removeChild(root);
      root = null;
    },
    bindBoot: function (cb) {
      if (state === 'done' || state === 'idle' || bootStarted) { try { cb(); } catch (e) { console.error('[SkyIntro] boot cb', e); } return; }
      bootCb = cb;                             // 影片还在播：等定版/跳过时调用
    }
  };

  // 立刻开播（intro.js 紧跟在 #stage 之后执行，body 已存在）
  if (document.body) startPlay();
  else document.addEventListener('DOMContentLoaded', startPlay, { once: true });
})();
