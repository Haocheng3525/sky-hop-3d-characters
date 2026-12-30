/* 拾星跃迁 · 开机影片 v2.1（v1.9 新增，v2.0 升级为 3D+2D 混合 + 原创配乐 + 慢节奏 19.8s；v2.1 视觉重做 + 本地打开修复）
 * 视觉：three.js 实时 3D 舞台（星空/星云/曲速隧道/水晶浮礁/镜面舞台+七光台+聚光柱/金属星环/七角色 3D 站位）+ Canvas 2D 叠加层（行星地平线、
 *       烫金衬线标题、星屑、角色名牌按 3D 投影跟随、六玩法 2D 蒙太奇、CTA）；WebGL 不可用时自动回退纯 2D。
 *       标题字体：内嵌 Noto Serif SC 子集（OFL，assets/intro-fonts.js），金箔渐变 + 立体厚度 + 扫光。
 *       兼容：file:// 直接双击打开时浏览器禁止 WebGL 上传本地图片（texSubImage2D SecurityError），
 *       此时 3D 舞台照常渲染，七位角色改由 2D 叠加层按 3D 投影位置绘制（不再出现"人物消失"）。
 * 音乐：WebAudio 实时合成的 D 大调原创主题曲（80BPM 前段 → 100BPM 蒙太奇 → 定版全奏），含铺底 pad、拨弦/钟琴旋律、
 *       贝斯、鼓组、混响与压缩；右下角「♪」按钮可开/关（也支持 M 键）。
 * 节奏（秒）：S0 隧道 0–3.0 / S1 标题 3.0–6.0 / S2 七角色 6.0–12.0 / S3 六玩法 12.0–16.8 / S4 定版 16.8–19.8。

 * 以下为 v1.9 原说明：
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
    tunnel: 0,       // 星跃隧道（3.0s）
    title: 3.0,      // 标题揭幕（3.0s）
    cast: 6.0,       // 七位跃迁者（6.0s）
    modes: 12.0,     // 六大玩法蒙太奇（4.8s）
    modeLen: 0.8,    // 每个玩法小剧场时长
    finale: 16.8,    // 定版（3.0s）
    end: 19.8        // 自动落幕
  };
  var FONT = '"PingFang SC","Microsoft YaHei","Hiragino Sans GB","Noto Sans CJK SC","Noto Sans SC",sans-serif';
  // 标题字体：内嵌 Noto Serif SC 900（仅"拾星跃迁"四字）；未就绪/不支持 FontFace 时回退系统宋体族
  var SERIF_TITLE = '"SkyTitle","Noto Serif SC","Noto Serif CJK SC","Source Han Serif SC","Songti SC","STZhongsong","STSong","SimSun",serif';
  var SERIF_TEXT = '"SkySerif","Noto Serif SC","Noto Serif CJK SC","Source Han Serif SC","Songti SC","STZhongsong","STSong","SimSun",serif';
  var titleFontReady = false, titleFontsAsked = false;
  var IS_FILE = (typeof location !== 'undefined' && location.protocol === 'file:');
  function loadTitleFonts() {
    if (titleFontsAsked) return; titleFontsAsked = true;
    try {
      if (!window.FontFace || !document.fonts || !window.__SKY_INTRO_FONTS) return;
      var d = window.__SKY_INTRO_FONTS;
      var f1 = new FontFace('SkyTitle', 'url(' + d.title + ') format("woff2")', { weight: '900', style: 'normal' });
      document.fonts.add(f1);
      f1.load().then(function () { titleFontReady = true; }).catch(function () { });
      var f2 = new FontFace('SkySerif', 'url(' + d.text + ') format("woff2")', { weight: '600', style: 'normal' });
      document.fonts.add(f2);
      f2.load().catch(function () { });
    } catch (e) { }
  }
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

  // ---------------- 4. 音频（WebAudio 实时合成原创主题曲：D 大调，前段 80BPM → 蒙太奇 100BPM；含混响/压缩/鼓组/主旋律） ----------------
  var audio = (function () {
    var AC = window.AudioContext || window.webkitAudioContext;
    var MASTER_VOL = 0.62;
    var ac = null, master = null, wet = null, rev = null, comp = null, noiseBuf = null, dead = false;
    var muted = false, startAt = null, noteIdx = 0, scheduled = 0, stopped = false;

    // ---- 音高 ----
    var STEP = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
    function nf(name) {
      var m = /^([A-G]#?)(-?\d)$/.exec(name);
      if (!m) return 440;
      var midi = (parseInt(m[2], 10) + 1) * 12 + STEP[m[1]];
      return 440 * Math.pow(2, (midi - 69) / 12);
    }

    function ensure() {
      if (ac) return ac;
      if (dead || !AC) { dead = true; return null; }
      try {
        ac = new AC();
        comp = ac.createDynamicsCompressor();
        comp.threshold.value = -16; comp.knee.value = 20; comp.ratio.value = 3; comp.attack.value = 0.006; comp.release.value = 0.28;
        master = ac.createGain(); master.gain.value = MASTER_VOL;
        master.connect(comp); comp.connect(ac.destination);
        // 混响（程序化脉冲响应）
        var sr = ac.sampleRate, len = Math.floor(sr * 2.3), ir = ac.createBuffer(2, len, sr), r = mulberry32(31337);
        for (var ch = 0; ch < 2; ch++) {
          var d = ir.getChannelData(ch);
          for (var i = 0; i < len; i++) { var k = i / len; d[i] = (r() * 2 - 1) * Math.pow(1 - k, 2.2) * (0.35 + 0.65 * Math.exp(-k * 5.5)); }
        }
        rev = ac.createConvolver(); rev.buffer = ir;
        wet = ac.createGain(); wet.gain.value = 0.34; rev.connect(wet); wet.connect(comp);
        // 噪声源
        var nl = Math.floor(sr * 2), nb = ac.createBuffer(1, nl, sr), nd = nb.getChannelData(0);
        for (i = 0; i < nl; i++) nd[i] = r() * 2 - 1; noiseBuf = nb;
        if (ac.state === 'suspended') { try { var pr = ac.resume(); if (pr && pr.catch) pr.catch(function () { }); } catch (e) { } }
      } catch (e) { dead = true; ac = null; }
      return ac;
    }
    function send(node, amt) {
      if (!amt || !wet) return;
      try { var g = ac.createGain(); g.gain.value = amt; node.connect(g); g.connect(wet); } catch (e) { }
    }

    // ---- 合成器 ----
    function pluck(t, note, dur, vol, bright) {
      if (!ac) return;
      try {
        var f = nf(note), o = ac.createOscillator(), fl = ac.createBiquadFilter(), g = ac.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.detune.setValueAtTime(-3, t);
        fl.type = 'lowpass'; fl.Q.value = 0.7;
        fl.frequency.setValueAtTime(Math.min(5600, f * (bright || 3.6)), t);
        fl.frequency.exponentialRampToValueAtTime(Math.max(260, f * 0.85), t + Math.max(0.08, dur));
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(fl); fl.connect(g); g.connect(master); send(g, 0.34);
        o.start(t); o.stop(t + dur + 0.06);
        var o2 = ac.createOscillator(), g2 = ac.createGain();
        o2.type = 'sine'; o2.frequency.setValueAtTime(f * 2, t);
        g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.2), t + 0.006);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.55);
        o2.connect(g2); g2.connect(master); send(g2, 0.5);
        o2.start(t); o2.stop(t + dur * 0.6 + 0.05);
      } catch (e) { }
    }
    function bell(t, note, vol, dur) {
      if (!ac) return;
      dur = dur || 1.7;
      try {
        var f = nf(note), car = ac.createOscillator(), mod = ac.createOscillator(), mg = ac.createGain(), g = ac.createGain();
        car.type = 'sine'; car.frequency.setValueAtTime(f, t);
        mod.type = 'sine'; mod.frequency.setValueAtTime(f * 3.5, t);
        mg.gain.setValueAtTime(f * 1.7, t); mg.gain.exponentialRampToValueAtTime(f * 0.06, t + 0.85);
        mod.connect(mg); mg.connect(car.frequency);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.006);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.32), t + 0.32);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        car.connect(g); g.connect(master); send(g, 0.55);
        car.start(t); mod.start(t); car.stop(t + dur + 0.06); mod.stop(t + dur + 0.06);
      } catch (e) { }
    }
    function lead(t, note, dur, vol) {
      if (!ac) return;
      pluck(t, note, dur, vol, 4.6);
      try {
        var f = nf(note), o = ac.createOscillator(), fl = ac.createBiquadFilter(), g = ac.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.detune.setValueAtTime(6, t);
        fl.type = 'lowpass'; fl.Q.value = 0.8;
        fl.frequency.setValueAtTime(Math.min(3400, f * 3.2), t);
        fl.frequency.exponentialRampToValueAtTime(Math.max(500, f * 1.1), t + Math.max(0.15, dur));
        var atk = 0.03, rel = Math.min(0.4, dur * 0.35), susT = t + Math.max(atk + 0.02, dur - rel);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.4), t + atk);
        g.gain.setValueAtTime(Math.max(0.0002, vol * 0.26), susT);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(fl); fl.connect(g); g.connect(master); send(g, 0.42);
        o.start(t); o.stop(t + dur + 0.06);
      } catch (e) { }
    }
    function pad(t, notes, dur, vol) {
      if (!ac) return;
      var atk = Math.min(0.9, dur * 0.36), rel = Math.min(0.95, dur * 0.4);
      var susT = t + Math.max(atk + 0.03, dur - rel);
      for (var i = 0; i < notes.length; i++) {
        try {
          var f = nf(notes[i]);
          var a = ac.createOscillator(), fa = ac.createBiquadFilter(), ga = ac.createGain();
          a.type = 'triangle'; a.frequency.setValueAtTime(f, t); a.detune.setValueAtTime(i % 2 ? 5 : -5, t);
          fa.type = 'lowpass'; fa.frequency.setValueAtTime(Math.min(2400, f * 4.2), t); fa.Q.value = 0.5;
          ga.gain.setValueAtTime(0.0001, t); ga.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.56), t + atk);
          ga.gain.setValueAtTime(Math.max(0.0002, vol * 0.56), susT);
          ga.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          a.connect(fa); fa.connect(ga); ga.connect(master); send(ga, 0.5);
          a.start(t); a.stop(t + dur + 0.06);
          var b = ac.createOscillator(), fb = ac.createBiquadFilter(), gb = ac.createGain();
          b.type = 'sawtooth'; b.frequency.setValueAtTime(f, t); b.detune.setValueAtTime(i % 2 ? -9 : 9, t);
          fb.type = 'lowpass'; fb.Q.value = 0.6;
          fb.frequency.setValueAtTime(640, t); fb.frequency.linearRampToValueAtTime(1250, t + dur * 0.55);
          gb.gain.setValueAtTime(0.0001, t); gb.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.17), t + atk + 0.15);
          gb.gain.setValueAtTime(Math.max(0.0002, vol * 0.17), susT);
          gb.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          b.connect(fb); fb.connect(gb); gb.connect(master); send(gb, 0.55);
          b.start(t); b.stop(t + dur + 0.06);
        } catch (e) { }
      }
    }
    function bass(t, note, dur, vol) {
      if (!ac) return;
      try {
        var f = nf(note), o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(f, t);
        var rel = Math.min(0.25, dur * 0.4), susT = t + Math.max(0.05, dur - rel);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.025);
        g.gain.setValueAtTime(Math.max(0.0002, vol * 0.82), susT);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(master);
        o.start(t); o.stop(t + dur + 0.06);
        var o2 = ac.createOscillator(), g2 = ac.createGain();
        o2.type = 'triangle'; o2.frequency.setValueAtTime(f * 2, t);
        g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.2), t + 0.03);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o2.connect(g2); g2.connect(master);
        o2.start(t); o2.stop(t + dur + 0.06);
      } catch (e) { }
    }
    function noiseRaw(t, dur, vol, type, f0, f1, q, wetAmt) {
      if (!ac || !noiseBuf) return;
      try {
        var src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        var fl = ac.createBiquadFilter(); fl.type = type; fl.Q.value = q || 0.8;
        fl.frequency.setValueAtTime(f0, t); if (f1) fl.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.012, dur * 0.25));
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(fl); fl.connect(g); g.connect(master); if (wetAmt) send(g, wetAmt);
        src.start(t, (t * 7.31) % 1.6); src.stop(t + dur + 0.06);
      } catch (e) { }
    }
    function kick(t, vol) {
      if (!ac) return;
      try {
        var o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(136, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.15);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.4);
      } catch (e) { }
    }
    function snare(t, vol) {
      noiseRaw(t, 0.17, vol, 'bandpass', 1900, 1500, 0.7, 0.25);
      if (!ac) return;
      try {
        var o = ac.createOscillator(), g = ac.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(188, t);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.5), t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.12);
      } catch (e) { }
    }
    function hat(t, vol, open) { noiseRaw(t, open ? 0.22 : 0.045, vol, 'highpass', 7800, 9200, 0.6, 0.12); }
    function cymbal(t, vol, dur) { noiseRaw(t, dur || 1.5, vol, 'highpass', 5200, 7200, 0.5, 0.4); }
    function boom(t, vol) {
      if (!ac) return;
      try {
        var o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(76, t); o.frequency.exponentialRampToValueAtTime(30, t + 1.1);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.25);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + 1.3);
      } catch (e) { }
      noiseRaw(t, 0.85, vol * 0.32, 'lowpass', 900, 180, 0.6, 0.35);
    }
    function riser(t, dur, vol, f0, f1) {
      if (!ac || !noiseBuf) return;
      try {
        var src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        var fl = ac.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 1.1;
        fl.frequency.setValueAtTime(f0 || 380, t); fl.frequency.exponentialRampToValueAtTime(f1 || 5400, t + dur);
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + dur * 0.92);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
        src.connect(fl); fl.connect(g); g.connect(master); send(g, 0.4);
        src.start(t, 0.2); src.stop(t + dur + 0.12);
        var o = ac.createOscillator(), go = ac.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(880, t + dur);
        go.gain.setValueAtTime(0.0001, t); go.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.32), t + dur * 0.9);
        go.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06);
        o.connect(go); go.connect(master); send(go, 0.4); o.start(t); o.stop(t + dur + 0.1);
      } catch (e) { }
    }

    // ---- 谱面（D 大调；前 16.8s 为 80BPM 1 拍 0.75s，蒙太奇段提速到 100BPM 1 拍 0.6s）----
    var SCORE = [];
    function add(t, fn) { SCORE.push({ t: t, f: fn }); }
    function chord(t, dur, notes, vol) { add(t, function (at) { pad(at, notes, dur, vol); }); }
    function bassN(t, note, dur, vol) { add(t, function (at) { bass(at, note, dur, vol); }); }
    function mel(t, note, dur, vol, kind) {
      add(t, function (at) {
        if (kind === 'bell') bell(at, note, vol);
        else if (kind === 'lead') lead(at, note, dur, vol);
        else pluck(at, note, dur, vol);
      });
    }
    function dr(t, kind, vol) {
      add(t, function (at) {
        if (kind === 'k') kick(at, vol);
        else if (kind === 's') snare(at, vol);
        else if (kind === 'h') hat(at, vol);
        else if (kind === 'o') hat(at, vol, true);
        else if (kind === 'c') cymbal(at, vol, 1.5);
      });
    }
    function riserAt(t, dur, vol, f0, f1) { add(t, function (at) { riser(at, dur, vol, f0, f1); }); }
    function boomAt(t, vol) { add(t, function (at) { boom(at, vol); }); }

    (function buildScore() {
      // ===== S0 星跃隧道 0–3.0：氛围铺底 + 星光铃声 + 上升音效 =====
      chord(0.02, 3.1, ['D3', 'A3', 'D4', 'F#4', 'E5'], 0.085);
      bassN(0.04, 'D2', 2.7, 0.16);
      boomAt(0.04, 0.26);
      bell(0.62, 'D5', 0.032); bell(0.98, 'A5', 0.03); bell(1.34, 'F#5', 0.03);
      bell(1.7, 'E5', 0.028); bell(2.04, 'A5', 0.03); bell(2.34, 'D6', 0.032);
      pluck(1.34, 'F#4', 0.8, 0.034); pluck(2.04, 'A4', 0.8, 0.032);
      riserAt(2.2, 0.85, 0.085, 420, 5200);

      // ===== S1 标题揭幕 3.0–6.0：D → Bm，主题旋律第一次出现 =====
      boomAt(3.0, 0.4); dr(3.0, 'k', 0.3); dr(3.0, 'c', 0.1);
      chord(3.0, 1.55, ['D3', 'A3', 'D4', 'F#4', 'A4'], 0.1);
      bassN(3.0, 'D2', 1.4, 0.2);
      mel(3.0, 'F#5', 0.66, 0.085, 'lead'); mel(3.375, 'A5', 0.34, 0.07, 'lead'); mel(3.75, 'B5', 0.42, 0.08, 'lead'); mel(4.125, 'A5', 0.32, 0.065, 'lead');
      bell(3.0, 'D6', 0.032); bell(3.375, 'A5', 0.024); bell(3.75, 'B5', 0.024);
      dr(3.375, 'h', 0.03); dr(3.75, 'h', 0.03); dr(4.125, 'h', 0.03); dr(4.125, 's', 0.085);
      chord(4.5, 1.55, ['B2', 'F#3', 'B3', 'D4', 'F#4'], 0.09);
      bassN(4.5, 'B2', 1.4, 0.19);
      dr(4.5, 'k', 0.24);
      mel(4.5, 'F#5', 0.66, 0.085, 'lead'); mel(5.25, 'E5', 0.34, 0.07, 'lead'); mel(5.625, 'D5', 0.36, 0.072, 'lead');
      bell(4.5, 'B5', 0.034); bell(5.25, 'D6', 0.028); bell(5.625, 'F#5', 0.024);
      dr(4.875, 'h', 0.03); dr(5.25, 'h', 0.03); dr(5.625, 'h', 0.03); dr(5.625, 's', 0.1);
      var arpD = ['D4', 'A4', 'F#4', 'A4', 'D5', 'A4', 'F#4', 'A4'], arpB = ['B3', 'F#4', 'D4', 'F#4', 'B4', 'F#4', 'D4', 'F#4'];
      for (var i = 0; i < 8; i++) {
        var tt = 3.375 + i * 0.375;
        pluck(tt, tt < 4.5 ? arpD[i % 8] : arpB[(i + 3) % 8], 0.5, 0.03);
      }

      // ===== S2 七位跃迁者 6.0–12.0：G → D → A → Bm，旋律逐步上扬 =====
      // 第一乐句 G → D
      dr(6.0, 'k', 0.28); dr(6.0, 'c', 0.1);
      chord(6.0, 1.55, ['G2', 'D3', 'G3', 'B3', 'D4'], 0.095);
      bassN(6.0, 'G2', 1.4, 0.2);
      mel(6.0, 'D5', 0.62, 0.082, 'lead'); mel(6.375, 'E5', 0.3, 0.066, 'lead'); mel(6.75, 'G5', 0.6, 0.085, 'lead'); mel(7.125, 'F#5', 0.3, 0.07, 'lead');
      bell(6.0, 'G5', 0.03); bell(6.75, 'D6', 0.026);
      chord(7.5, 1.55, ['D3', 'A3', 'D4', 'F#4', 'A4'], 0.095);
      bassN(7.5, 'D2', 1.4, 0.2);
      dr(7.5, 'k', 0.24);
      mel(7.5, 'A5', 0.64, 0.088, 'lead'); mel(8.25, 'F#5', 0.4, 0.072, 'lead'); mel(8.625, 'D5', 0.4, 0.072, 'lead');
      bell(7.5, 'D6', 0.032); bell(8.25, 'A5', 0.026);
      var arpG = ['G3', 'B3', 'D4', 'B3', 'G4', 'B3', 'D4', 'B3'];
      for (i = 0; i < 8; i++) {
        tt = 6.0 + i * 0.375;
        if (i % 2 === 1 || i === 0) {
          pluck(tt, tt < 7.5 ? arpG[i % 8] : arpD[(i + 2) % 8], 0.44, 0.03);
        }
        if (i % 2 === 1) dr(tt, 'h', 0.028); else dr(tt, 'h', 0.02);
      }
      dr(6.75, 's', 0.1); dr(8.25, 's', 0.115);

      // 第二乐句 A → Bm（加入更厚鼓组与上行十六分铃音）
      dr(9.0, 'k', 0.3); dr(9.0, 'c', 0.12);
      chord(9.0, 1.55, ['A2', 'E3', 'A3', 'C#4', 'E4'], 0.1);
      bassN(9.0, 'A2', 1.4, 0.21);
      mel(9.0, 'E5', 0.6, 0.085, 'lead'); mel(9.375, 'A5', 0.38, 0.075, 'lead'); mel(9.75, 'B5', 0.6, 0.09, 'lead'); mel(10.125, 'A5', 0.3, 0.07, 'lead');
      bell(9.0, 'A5', 0.03); bell(9.75, 'E6', 0.03);
      chord(10.5, 1.55, ['B2', 'F#3', 'B3', 'D4', 'F#4'], 0.1);
      bassN(10.5, 'B2', 1.4, 0.21);
      mel(10.5, 'B5', 0.58, 0.09, 'lead'); mel(10.875, 'F#5', 0.3, 0.07, 'lead'); mel(11.25, 'D5', 0.34, 0.07, 'lead'); mel(11.625, 'F#5', 0.32, 0.075, 'lead');
      bell(10.5, 'B5', 0.032); bell(11.25, 'D6', 0.026);
      var arpA = ['A3', 'E4', 'C#4', 'E4', 'A4', 'E4', 'C#4', 'E4'], arpBm = ['B3', 'F#4', 'D4', 'F#4', 'B4', 'F#4', 'D4', 'F#4'];
      for (i = 0; i < 8; i++) {
        tt = 9.0 + i * 0.375;
        pluck(tt, tt < 10.5 ? arpA[i % 8] : arpBm[(i + 3) % 8], 0.44, 0.032);
        dr(tt, 'h', i % 2 ? 0.034 : 0.024);
        if (i % 2 === 1) dr(tt, 'k', 0.18);
      }
      dr(9.0, 'k', 0.28); dr(9.75, 's', 0.1); dr(10.5, 'k', 0.26); dr(10.875, 's', 0.11); dr(11.25, 'k', 0.24); dr(11.625, 's', 0.13);
      // 军鼓滚奏 + 铃音上行 + 上升音效（推向 12.0 高潮）
      dr(11.4375, 's', 0.055); dr(11.5313, 's', 0.07); dr(11.625, 's', 0.09); dr(11.7188, 's', 0.1);
      bell(11.25, 'A5', 0.03); bell(11.4375, 'B5', 0.03); bell(11.625, 'C#6', 0.032); bell(11.8125, 'D6', 0.036);
      riserAt(11.3, 0.68, 0.09, 460, 5600);

      // ===== S3 六大玩法 12.0–16.8：100BPM（拍 0.6s），D → A → Bm → G → A → D，高潮主题 =====
      dr(12.0, 'k', 0.3); dr(12.0, 'c', 0.13); boomAt(12.0, 0.22);
      chord(12.0, 1.3, ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'], 0.1);
      var chords3 = [
        [12.0, 1.25, 'D2', ['D3', 'A3', 'D4', 'F#4']],
        [13.2, 1.25, 'A2', ['A2', 'E3', 'A3', 'C#4']],
        [14.4, 1.25, 'B2', ['B2', 'F#3', 'B3', 'D4']],
        [15.6, 0.65, 'G2', ['G2', 'D3', 'G3', 'B3']],
        [16.2, 0.65, 'A2', ['A2', 'E3', 'A3', 'C#4']]
      ];
      for (i = 0; i < chords3.length; i++) {
        chord(chords3[i][0], chords3[i][1], chords3[i][3], 0.09);
        // 每 0.3s 一个低音
        for (var b = 0; b < Math.round((chords3[i][1] - 0.05) / 0.3); b++) bassN(chords3[i][0] + b * 0.3, chords3[i][2], 0.28, 0.2);
      }
      // 鼓组：100BPM
      var beats3 = [12.0, 12.6, 13.2, 13.8, 14.4, 15.0, 15.6, 16.2];
      for (i = 0; i < beats3.length; i++) {
        var bt = beats3[i];
        if (i !== 0) dr(bt, 'k', 0.27);
        if (i % 2 === 1) { dr(bt, 's', 0.125); dr(bt, 'k', 0.16); }
        dr(bt + 0.3, 'h', 0.036); dr(bt, 'h', 0.024);
        dr(bt + 0.15, 'h', 0.018); dr(bt + 0.45, 'h', 0.018);
      }
      dr(14.4, 'c', 0.11); dr(16.2, 's', 0.1); dr(16.35, 's', 0.11); dr(16.5, 's', 0.12); dr(16.65, 's', 0.13);
      // 十六分拨弦琶音
      var arps3 = [
        [12.0, ['D4', 'F#4', 'A4', 'D5', 'A4', 'F#4', 'A4', 'D5']],
        [13.2, ['E4', 'A4', 'C#5', 'E5', 'C#5', 'A4', 'C#5', 'E5']],
        [14.4, ['F#4', 'B4', 'D5', 'F#5', 'D5', 'B4', 'D5', 'F#5']],
        [15.6, ['G4', 'B4', 'D5', 'G5']],
        [16.2, ['A4', 'C#5', 'E5', 'A5']]
      ];
      for (i = 0; i < arps3.length; i++) {
        var st3 = arps3[i][0], pat = arps3[i][1], cnt = i < 3 ? 8 : 4;
        for (b = 0; b < cnt; b++) pluck(st3 + b * 0.15, pat[b % pat.length], 0.26, 0.026, 5.2);
      }
      // 主题旋律（lead + 八度铃音）
      var lead3 = [
        [12.0, 'F#5', 0.45, 0.088], [12.3, 'A5', 0.28, 0.072], [12.6, 'D6', 0.52, 0.09], [12.9, 'A5', 0.27, 0.07],
        [13.2, 'E5', 0.45, 0.086], [13.5, 'A5', 0.28, 0.074], [13.8, 'C#6', 0.52, 0.09], [14.1, 'A5', 0.27, 0.07],
        [14.4, 'B5', 0.45, 0.088], [14.7, 'D6', 0.28, 0.076], [15.0, 'F#5', 0.48, 0.088], [15.3, 'D5', 0.26, 0.07],
        [15.6, 'G5', 0.28, 0.084], [15.9, 'B5', 0.28, 0.08], [16.2, 'E5', 0.26, 0.078], [16.38, 'A5', 0.24, 0.08], [16.56, 'C#6', 0.28, 0.086]
      ];
      for (i = 0; i < lead3.length; i++) mel(lead3[i][0], lead3[i][1], lead3[i][2], lead3[i][3], 'lead');
      bell(12.0, 'D6', 0.034); bell(12.6, 'D6', 0.028); bell(13.2, 'A5', 0.026); bell(13.8, 'C#6', 0.03);
      bell(14.4, 'B5', 0.03); bell(15.0, 'F#5', 0.028); bell(15.6, 'G5', 0.028); bell(16.2, 'A5', 0.03); bell(16.56, 'C#6', 0.034);

      // ===== S4 定版 16.8–19.8：D 大调全奏收束 =====
      boomAt(16.8, 0.44); dr(16.8, 'k', 0.32); dr(16.8, 'c', 0.14);
      chord(16.8, 2.95, ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4', 'F#4'], 0.115);
      bassN(16.8, 'D2', 2.5, 0.22);
      mel(16.8, 'F#5', 0.72, 0.092, 'lead'); mel(17.4, 'A5', 0.55, 0.086, 'lead'); mel(18.0, 'D6', 1.6, 0.096, 'lead');
      bell(16.8, 'D6', 0.036); bell(17.1, 'A5', 0.026); bell(17.4, 'F#5', 0.028); bell(17.7, 'A5', 0.028);
      bell(18.0, 'D6', 0.04); bell(18.3, 'A5', 0.028); bell(18.6, 'F#5', 0.026); bell(18.9, 'D5', 0.024); bell(19.2, 'A5', 0.024);
      dr(17.55, 'k', 0.15); dr(18.0, 'k', 0.2); dr(18.0, 's', 0.08);
      SCORE.sort(function (a, b) { return a.t - b.t; });
    })();

    function unlock() {
      ensure();
      if (!ac) return;
      try {
        if (ac.state !== 'running') {
          var p = ac.resume();
          startAt = null;
          if (p && p.then) p.then(function () { startAt = null; }).catch(function () { });
        }
      } catch (e) { }
    }
    return {
      start: function () { ensure(); },
      unlock: unlock,
      tick: function (t) {
        if (stopped) return;
        if (!ac) { ensure(); if (!ac) return; }
        if (ac.state !== 'running') return;
        if (startAt === null) {
          startAt = ac.currentTime - t + 0.04;
          noteIdx = 0;
          while (noteIdx < SCORE.length && SCORE[noteIdx].t < t - 0.06) noteIdx++;
        }
        var horizon = (ac.currentTime - startAt) + 0.4;
        while (noteIdx < SCORE.length && SCORE[noteIdx].t <= horizon) {
          var ev = SCORE[noteIdx++];
          var at = startAt + ev.t;
          if (at < ac.currentTime - 0.04) continue;
          try { ev.f(Math.max(at, ac.currentTime + 0.008)); scheduled++; } catch (e) { }
        }
      },
      press: function () {           // 音乐按钮：未播放→解锁；播放中→静音/取消静音
        ensure();
        if (!ac) return;
        if (ac.state !== 'running') { unlock(); return; }
        muted = !muted;
        try { master.gain.setTargetAtTime(muted ? 0.0001 : MASTER_VOL, ac.currentTime, 0.08); } catch (e) { }
      },
      state: function () {
        return { ctx: !!ac, on: !!(ac && ac.state === 'running'), muted: muted, notes: scheduled, stopped: stopped };
      },
      stop: function () {
        if (!ac || stopped) { stopped = true; return; }
        stopped = true;
        try {
          if (master) { master.gain.cancelScheduledValues(ac.currentTime); master.gain.setTargetAtTime(0.0001, ac.currentTime, 0.14); }
          var a = ac;
          setTimeout(function () { try { a.suspend(); } catch (e) { } }, 520);
        } catch (e) { }
      }
    };
  })();

  // ---------------- 5. DOM 与布局 ----------------
  var root = null, cv = null, ctx = null, skipBtn = null, soundBtn = null, bootVeil = null, bootTxt = null;
  var dpr = 1, vw = 0, vh = 0, sc = 1, portrait = false;
  var dprScale = 1, perfEma = 16, lastPerfAdj = 0;     // 动态分辨率：低端机掉帧时自动降 dpr
  var aw3 = 0, ah3 = 0, offX3 = 0, offY3 = 0;         // 3D 画幅（横屏逻辑像素）与 2D 画框偏移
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
      '#skyIntro canvas{position:absolute;left:0;top:0;display:block}',
      '#skyIntro #skyIntroGL{z-index:0;background:#04070f;width:100%;height:100%}',
      '#skyIntro #skyIntroCanvas{z-index:1;width:100%;height:100%}',
      '#skyIntro .si-skip{position:absolute;right:max(18px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));',
      'padding:9px 18px;border-radius:999px;border:1px solid rgba(255,255,255,.26);background:rgba(8,12,28,.5);',
      'color:rgba(255,246,220,.88);font-weight:600;font-size:13px;letter-spacing:.16em;font-family:inherit;cursor:pointer;',
      'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);z-index:3;transition:border-color .25s,background .25s,color .25s,opacity .3s}',
      '#skyIntro .si-skip:hover{border-color:#FFD34E;color:#FFE9A6;background:rgba(42,32,12,.62)}',
      '#skyIntro .si-skip:active{transform:scale(.96)}',
      '#skyIntro .si-sound{position:absolute;right:max(18px,env(safe-area-inset-right));bottom:calc(max(14px,env(safe-area-inset-bottom)) + 46px);',
      'padding:8px 16px;border-radius:999px;border:1px solid rgba(255,211,78,.4);background:rgba(20,15,6,.55);',
      'color:#FFE6A6;font-weight:600;font-size:12.5px;letter-spacing:.12em;font-family:inherit;cursor:pointer;',
      'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);z-index:3;transition:border-color .25s,background .25s,color .25s,opacity .25s,transform .2s}',
      '#skyIntro .si-sound:hover{border-color:#FFD34E;background:rgba(60,44,14,.72)}',
      '#skyIntro .si-sound:active{transform:scale(.96)}',
      '#skyIntro .si-sound.off{opacity:.66}',
      '#skyIntro .si-sound.hint{animation:siPulse 1.35s ease-in-out infinite}',
      '@keyframes siPulse{0%,100%{box-shadow:0 0 0 0 rgba(255,211,78,0);border-color:rgba(255,211,78,.4)}50%{box-shadow:0 0 0 7px rgba(255,211,78,.13);border-color:rgba(255,230,160,.95)}}',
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
    soundBtn = document.createElement('button'); soundBtn.className = 'si-sound'; soundBtn.type = 'button'; soundBtn.textContent = '♪ 开启音乐';
    soundBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    soundBtn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); audio.press(); updateSoundUI(); });
    bootVeil = document.createElement('div'); bootVeil.className = 'si-boot';
    bootVeil.innerHTML = '<div class="si-ring"><i></i></div><div class="si-boot-t">正在点亮星空</div><div class="si-boot-s">SKY-HOP · 拾星跃迁</div>';
    root.appendChild(cv); root.appendChild(skipBtn); root.appendChild(soundBtn); root.appendChild(bootVeil);
    document.body.appendChild(root);
    ctx = cv.getContext('2d', { alpha: true });
  }

  var lastSndKey = '';
  function updateSoundUI() {
    if (!soundBtn) return;
    var st = audio.state();
    var txt, hint = '';
    if (!st.on) { txt = '♪ 开启音乐'; hint = ' hint'; }
    else if (st.muted) { txt = '♪ 已静音'; hint = ' off'; }
    else txt = '♪ 音乐';
    var key = txt + hint;
    if (key !== lastSndKey) {
      lastSndKey = key;
      soundBtn.textContent = txt;
      soundBtn.className = 'si-sound' + hint;
    }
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
    aw3 = aw; ah3 = ah; offX3 = (aw - W * sc) / 2; offY3 = (ah - H * sc) / 2;
    if (glOK && renderer && glCv) layoutGL(aw, ah);
  }
  function applyFrame() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (glOK) ctx.clearRect(0, 0, cv.width, cv.height);
    else { ctx.fillStyle = '#03060d'; ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (portrait) { ctx.translate(vw / 2, vh / 2); ctx.rotate(Math.PI / 2); ctx.translate(-vh / 2, -vw / 2); }
    var aw = portrait ? vh : vw, ah = portrait ? vw : vh;
    ctx.translate((aw - W * sc) / 2, (ah - H * sc) / 2);
    ctx.scale(sc, sc);
    // 裁剪到 16:9 舞台：白闪/光束/光晕等越过画框的部分不再涂到上下黑边
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  }

  // ---------------- 5.5 3D 舞台（three.js，和 2D 叠加层结合；WebGL 不可用时自动回退纯 2D） ----------------
  var glOK = false, glCv = null, renderer = null, scene3 = null, camera3 = null, glTexBroken = false;
  var G3 = {};
  var _ndc = null;
  var _texCache = {};

  function glowTexture(c0, c1) {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,.98)'); g.addColorStop(0.2, c0); g.addColorStop(0.52, c1); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    var t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
  }
  function starTexture() {
    if (_texCache.star) return _texCache.star;
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.75)'); g.addColorStop(0.55, 'rgba(190,210,255,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    _texCache.star = new THREE.CanvasTexture(c); _texCache.star.needsUpdate = true; return _texCache.star;
  }

  function buildStarsGL() {
    var n = 1400, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), r = mulberry32(9001), i;
    for (i = 0; i < n; i++) {
      pos[i * 3] = (r() - 0.5) * 62; pos[i * 3 + 1] = (r() - 0.5) * 34; pos[i * 3 + 2] = -48 + r() * 56;
      var warm = r() < 0.28, b = 0.5 + r() * 0.5;
      col[i * 3] = warm ? 1 : b * 0.76; col[i * 3 + 1] = warm ? b * 0.86 : b * 0.86; col[i * 3 + 2] = warm ? b * 0.6 : 1;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    G3.stars = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.3, map: starTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95, sizeAttenuation: true }));
    scene3.add(G3.stars);
    var m = 220, p2 = new Float32Array(m * 3);
    for (i = 0; i < m; i++) { p2[i * 3] = (r() - 0.5) * 28; p2[i * 3 + 1] = (r() - 0.5) * 15; p2[i * 3 + 2] = -9 + r() * 13; }
    var g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(p2, 3));
    G3.dust = new THREE.Points(g2, new THREE.PointsMaterial({ size: 0.5, map: starTexture(), color: 0xbfd0ff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene3.add(G3.dust);
  }

  function buildNebulaGL() {
    G3.nodes = new THREE.Group(); scene3.add(G3.nodes);
    var defs = [
      { x: -10, y: 4.0, z: -26, s: 30, c0: 'rgba(120,100,255,.5)', c1: 'rgba(70,60,190,.16)', ph: 0.2 },
      { x: 11, y: 2.6, z: -30, s: 34, c0: 'rgba(255,150,80,.46)', c1: 'rgba(180,90,70,.14)', ph: 1.7 },
      { x: 1, y: 7, z: -34, s: 27, c0: 'rgba(90,150,255,.4)', c1: 'rgba(50,90,200,.12)', ph: 3.1 },
      { x: -5, y: -6.5, z: -20, s: 21, c0: 'rgba(255,120,170,.3)', c1: 'rgba(150,70,140,.1)', ph: 4.4 }
    ];
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(d.c0, d.c1), transparent: true, opacity: 0.56, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      sp.position.set(d.x, d.y, d.z); sp.scale.set(d.s, d.s * 0.8, 1);
      sp.userData = { bx: d.x, ph: d.ph }; G3.nodes.add(sp);
    }
  }

  function buildWarpGL() {
    var n = 360, pos = new Float32Array(n * 6), col = new Float32Array(n * 6), r = mulberry32(20261), i;
    G3.warpData = [];
    for (i = 0; i < n; i++) {
      var a = r() * Math.PI * 2, rad = 0.55 + Math.pow(r(), 0.72) * 3.7, z0 = r() * 40, sp = 9 + r() * 15, len = 0.3 + r() * 1.2, big = r() < 0.16, warm = r() < 0.3;
      G3.warpData.push({ a: a, rad: rad, z0: z0, sp: sp, len: len, big: big });
      var cr = warm ? 1 : 0.7, cg = warm ? 0.85 : 0.8, cb = warm ? 0.6 : 1;
      for (var k = 0; k < 2; k++) { var j = (i * 2 + k) * 3; col[j] = cr; col[j + 1] = cg; col[j + 2] = cb; }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    G3.warp = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    G3.warp.frustumCulled = false;
    scene3.add(G3.warp);
    G3.core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,236,170,.96)', 'rgba(255,170,70,.38)'), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    G3.core.position.set(0, 0, -22); G3.core.scale.set(16, 16, 1); scene3.add(G3.core);
  }
  function updateWarpGL(t, p) {
    var d = G3.warpData, arr = G3.warp.geometry.attributes.position.array, n = d.length;
    for (var i = 0; i < n; i++) {
      var q = d[i];
      var z = ((q.z0 + t * q.sp) % 40) - 30;            // -30..10，沿 +z 冲向镜头
      var len = q.len * (0.5 + 1.5 * p);
      var x = Math.cos(q.a) * q.rad, y = Math.sin(q.a) * q.rad, j = i * 6;
      arr[j] = x; arr[j + 1] = y; arr[j + 2] = z;
      arr[j + 3] = x; arr[j + 4] = y; arr[j + 5] = Math.min(9, z + len);
    }
    G3.warp.geometry.attributes.position.needsUpdate = true;
    G3.warp.rotation.z = t * 0.2;
    G3.warp.material.opacity = 0.45 + 0.45 * p;
    var k = 1 + 0.1 * Math.sin(t * 3.1);
    G3.core.scale.set(15 * k, 15 * k, 1);
    G3.core.material.opacity = 0.7 + 0.3 * p;
  }


  // 追光柱贴图（上宽下窄、纵向衰减、横向羽化）
  function beamTexture() {
    if (_texCache.beam) return _texCache.beam;
    var c = document.createElement('canvas'); c.width = 64; c.height = 256;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,255,255,.6)'); g.addColorStop(0.3, 'rgba(255,255,255,.3)'); g.addColorStop(0.75, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(10, 0); x.lineTo(54, 0); x.lineTo(40, 256); x.lineTo(24, 256); x.closePath(); x.fill();
    x.globalCompositeOperation = 'destination-in';
    var g2 = x.createLinearGradient(0, 0, 64, 0);
    g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(0.32, 'rgba(0,0,0,.8)'); g2.addColorStop(0.5, 'rgba(0,0,0,1)'); g2.addColorStop(0.68, 'rgba(0,0,0,.8)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g2; x.fillRect(0, 0, 64, 256);
    _texCache.beam = new THREE.CanvasTexture(c); _texCache.beam.needsUpdate = true; return _texCache.beam;
  }
  // 镜面舞台圆台贴图（径向渐隐 + 同心环纹 + 放射刻度）
  function floorTexture() {
    if (_texCache.floor) return _texCache.floor;
    var c = document.createElement('canvas'); c.width = c.height = 512;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(256, 256, 4, 256, 256, 256);
    g.addColorStop(0, 'rgba(122,152,255,.34)'); g.addColorStop(0.3, 'rgba(76,102,222,.22)'); g.addColorStop(0.58, 'rgba(32,48,130,.13)'); g.addColorStop(0.84, 'rgba(14,22,64,.05)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 512, 512);
    for (var i = 1; i <= 7; i++) {
      x.strokeStyle = 'rgba(150,178,255,' + (0.13 - i * 0.012) + ')'; x.lineWidth = 2;
      x.beginPath(); x.arc(256, 256, i * 34, 0, 6.2832); x.stroke();
    }
    for (var k = 0; k < 60; k++) {
      var a = k / 60 * 6.2832;
      x.strokeStyle = 'rgba(160,186,255,.08)'; x.lineWidth = 1.6;
      x.beginPath(); x.moveTo(256 + Math.cos(a) * 214, 256 + Math.sin(a) * 214); x.lineTo(256 + Math.cos(a) * 250, 256 + Math.sin(a) * 250); x.stroke();
    }
    _texCache.floor = new THREE.CanvasTexture(c); _texCache.floor.needsUpdate = true; return _texCache.floor;
  }

  function buildCastGL() {
    G3.cast = new THREE.Group(); scene3.add(G3.cast);
    G3.chars = [];
    var geo = new THREE.PlaneGeometry(1.56, 1.95);
    var pedMat = new THREE.MeshLambertMaterial({ color: 0x2c4488, emissive: 0x0a1338 });
    for (var i = 0; i < CHARS.length; i++) {
      var col = CHARS[i].color, ci = hex(col);
      var mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, alphaTest: 0.02 });
      var mesh = new THREE.Mesh(geo, mat); mesh.visible = false; G3.cast.add(mesh);
      var gs = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(rgba(col, 0.8), rgba(col, 0.2)), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      gs.scale.set(2.0, 1.15, 1); gs.visible = false; gs.renderOrder = -2; G3.cast.add(gs);
      // 光台（矮圆柱台身 + 两道角色色台沿光环）
      var ped = new THREE.Group(); ped.renderOrder = -4;
      var pbody = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.12, 36, 1), pedMat); pbody.renderOrder = -4;
      var prim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.016, 6, 48), new THREE.MeshBasicMaterial({ color: ci, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      prim.rotation.x = Math.PI / 2; prim.position.y = 0.062; prim.renderOrder = -3;
      var prim2 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.009, 6, 48), new THREE.MeshBasicMaterial({ color: ci, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
      prim2.rotation.x = Math.PI / 2; prim2.position.y = -0.05; prim2.renderOrder = -3;
      ped.add(pbody); ped.add(prim); ped.add(prim2); ped.visible = false; G3.cast.add(ped);
      // 追光柱（billboard 面片）
      var beam = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 7.6), new THREE.MeshBasicMaterial({ map: beamTexture(), color: ci, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      beam.visible = false; beam.renderOrder = -3; G3.cast.add(beam);
      G3.chars.push({ mesh: mesh, glow: gs, ped: ped, pedRim: prim, beam: beam, tex: null, use2D: false, on: false, sc: 1, pop: 0, tilt: 0, feet: { x: 0, y: -1, z: 0 } });
    }
    // 镜面舞台圆台
    G3.stageFloor = new THREE.Mesh(new THREE.CircleGeometry(9.6, 72), new THREE.MeshBasicMaterial({ map: floorTexture(), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
    G3.stageFloor.rotation.x = -Math.PI / 2; G3.stageFloor.visible = false; G3.stageFloor.renderOrder = -6; scene3.add(G3.stageFloor);
    // 外圈三重星环
    G3.castRing = new THREE.Group(); scene3.add(G3.castRing);
    var rings = [[5.0, 0.03, 0xa9beff, 0.4], [3.45, 0.02, 0xffd98a, 0.32], [6.3, 0.012, 0x7f9cff, 0.22]];
    for (var ri = 0; ri < rings.length; ri++) {
      var rm = new THREE.Mesh(new THREE.TorusGeometry(rings[ri][0], rings[ri][1], 6, 140), new THREE.MeshBasicMaterial({ color: rings[ri][2], transparent: true, opacity: rings[ri][3], blending: THREE.AdditiveBlending, depthWrite: false }));
      rm.rotation.x = Math.PI / 2; rm.renderOrder = -5; G3.castRing.add(rm);
    }
    var cr = mulberry32(6161), cgeo = new THREE.OctahedronGeometry(0.1, 0), cols = [0xffd98a, 0x9db4ff, 0xff9fc0, 0x8ff0d8];
    G3.crystals = [];
    for (var k = 0; k < 14; k++) {
      var cm = new THREE.MeshBasicMaterial({ color: cols[k % 4], transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
      var c = new THREE.Mesh(cgeo, cm);
      var ang = cr() * 6.28, rad = 2.6 + cr() * 3.4;
      c.position.set(Math.cos(ang) * rad, -0.4 + cr() * 2.6, -1.4 - cr() * 2.6);
      c.userData = { ang: ang, rad: rad, y0: c.position.y, ph: cr() * 6.28, sp: 0.5 + cr() * 0.9, s: 0.6 + cr() * 1.2 };
      c.scale.setScalar(c.userData.s); c.renderOrder = -1; G3.cast.add(c); G3.crystals.push(c);
    }
  }

  function buildTitleGL() {
    G3.titleRing = new THREE.Group(); scene3.add(G3.titleRing);
    var t1 = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.03, 8, 110), new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false }));
    var t2 = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.014, 8, 110), new THREE.MeshBasicMaterial({ color: 0x9ab8ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    var t3 = new THREE.Mesh(new THREE.TorusGeometry(2.18, 0.012, 6, 90), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }));
    G3.titleRing.add(t1); G3.titleRing.add(t2); G3.titleRing.add(t3);
    G3.titleRing.position.set(0, 0.92, -1.4); G3.titleRing.rotation.x = 1.12; G3.titleRing.rotation.z = -0.16;
    G3.titleGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,206,110,.5)', 'rgba(255,150,60,.15)'), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    G3.titleGlow.position.set(0, 0.92, -2.2); G3.titleGlow.scale.set(9, 6, 1); scene3.add(G3.titleGlow);
  }


  function initGL() {
    if (!window.THREE) return false;
    try {
      glCv = document.createElement('canvas'); glCv.id = 'skyIntroGL';
      root.insertBefore(glCv, cv);
      renderer = new THREE.WebGLRenderer({ canvas: glCv, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
      renderer.setClearColor(0x04070f, 1);
      if ('outputEncoding' in renderer && THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
      scene3 = new THREE.Scene();
      scene3.fog = new THREE.FogExp2(0x070c20, 0.024);
      camera3 = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 140);
      scene3.add(new THREE.HemisphereLight(0xa9c2ff, 0x1a1030, 1.2));
      var dl = new THREE.DirectionalLight(0xffdfae, 0.85); dl.position.set(5, 7, 8); scene3.add(dl);
      _ndc = new THREE.Vector3();
      buildStarsGL(); buildNebulaGL(); buildWarpGL(); buildTitleGL(); buildCastGL();
      glOK = true;
    } catch (e) {
      if (window.console) console.warn('[SkyIntro] WebGL 3D 舞台不可用，回退 2D：', e && e.message);
      glOK = false;
      try { if (renderer) renderer.dispose(); } catch (x) { }
      renderer = null; scene3 = null; camera3 = null;
      if (glCv && glCv.parentNode) glCv.parentNode.removeChild(glCv); glCv = null;
    }
    return glOK;
  }

  function layoutGL(aw, ah) {
    try {
      // 3D 画布只铺 16:9 舞台矩形（与 2D 逻辑画框 960×540 完全重合）：任意窗口比例下 2D/3D 构图一致，
      // 画框之外露出遮罩底色，等于自带电影黑边；projectGL 也就能直接输出 960×540 逻辑坐标。
      var sc3 = Math.min(aw / W, ah / H);
      var gw = Math.max(2, Math.round(W * sc3)), gh = Math.max(2, Math.round(H * sc3));
      var ox = (aw - gw) / 2, oy = (ah - gh) / 2;
      var pr = Math.min(dpr, 1.35), maxPx = 2200 * 1238, gp = gw * gh * pr * pr;
      if (gp > maxPx) pr *= Math.sqrt(maxPx / gp);
      pr = Math.max(0.5, pr);
      renderer.setPixelRatio(pr);
      renderer.setSize(gw, gh, false);
      glCv.style.width = gw + 'px'; glCv.style.height = gh + 'px';
      if (portrait) {
        // 竖屏：与 2D 叠加层同一套"旋转 90°"坐标系 —— 舞台中心映射回屏幕中心
        var cx = ox + gw / 2, cy = oy + gh / 2;
        glCv.style.left = (vw - cy - gw / 2) + 'px';
        glCv.style.top = (cx - gh / 2) + 'px';
        glCv.style.transform = 'rotate(90deg)';
      } else {
        glCv.style.left = ox + 'px'; glCv.style.top = oy + 'px'; glCv.style.transform = '';
      }
      camera3.aspect = W / H; camera3.updateProjectionMatrix();
    } catch (e) { }
  }

  function disposeGL() {
    glOK = false;
    if (!renderer) { scene3 = null; camera3 = null; return; }
    try { renderer.dispose(); } catch (e) { }
    // 不强制 loseContext：真实浏览器里主游戏随后就会新建自己的 WebGL 上下文，
    // 这里只释放显存与 DOM（上下文随 canvas 回收），避免部分环境重新建上下文变慢。
    renderer = null; scene3 = null; camera3 = null; G3 = {};
    if (glCv && glCv.parentNode) glCv.parentNode.removeChild(glCv);
    glCv = null;
  }

  function projectGL(x, y, z) {
    if (!glOK || !camera3 || !_ndc) return null;
    _ndc.set(x, y, z).project(camera3);
    return { x: (_ndc.x * 0.5 + 0.5) * W, y: (0.5 - _ndc.y * 0.5) * H };
  }

  function updateCastGL(t, isFinale) {
    var baseY = isFinale ? -3.08 : -1.05;
    var spacing = isFinale ? 1.34 : 1.42;
    var arcZ = isFinale ? 0.14 : 0.24;
    var camQ = camera3.quaternion;
    var scaleK = isFinale ? 0.86 : 1;
    G3.stageFloor.position.set(0, baseY - 0.02, 0);
    G3.stageFloor.visible = true;
    G3.castRing.position.y = baseY - 0.03;
    G3.castRing.rotation.y = t * 0.16;
    var rs = isFinale ? sat((t - T.finale) / 1.0) : sat((t - T.cast) / 1.2);
    G3.castRing.scale.setScalar(isFinale ? (0.84 + 0.08 * ease.outCubic(rs)) : (0.64 + 0.36 * ease.outCubic(rs)));
    G3.castRing.children[0].material.opacity = (isFinale ? 0.28 : 0.4) * rs;
    G3.castRing.children[1].material.opacity = (isFinale ? 0.2 : 0.3) * rs;
    G3.castRing.children[2].material.opacity = (isFinale ? 0.15 : 0.22) * rs;
    for (var d = 0; d < CAST_DRAW.length; d++) {
      var i = CAST_DRAW[d], C = G3.chars[i], dist = Math.abs(i - 3);
      var delayIdx = CAST_DELAY.indexOf(i);
      var start = isFinale ? (T.finale + 0.18 + i * 0.07) : (T.cast + 0.2 + delayIdx * 0.42);
      var dur = isFinale ? 0.78 : 0.92;
      var pi = sat((t - start) / dur);
      var m = C.mesh, gs = C.glow, ped = C.ped, bm = C.beam;
      if (pi <= 0) { C.on = false; m.visible = false; gs.visible = false; ped.visible = false; bm.visible = false; continue; }
      var e = ease.outCubic(pi);
      var pop = sat(pi * 2.2);
      var x = (i - 3) * spacing, z = -dist * arcZ;
      var bob = Math.sin(t * 1.7 + i * 0.9) * 0.04;
      var sc = scaleK * (isFinale ? 1 : (0.94 + 0.06 * (1 - dist / 3))) * (0.62 + 0.38 * e);
      // 落位后 0.25s 的轻微回弹（0.5 处最鼓）
      sc *= 1 + 0.04 * Math.sin(sat((pi - 0.72) / 0.28) * Math.PI);
      var y = baseY + 0.035 + bob + (1 - e) * 0.36 + 1.95 * sc / 2;
      m.position.set(x, y, z);
      m.quaternion.copy(camQ);
      C.tilt = (1 - e) * (i < 3 ? -0.085 : 0.085);
      m.rotateZ(C.tilt);
      m.scale.set(sc, sc, 1);
      var use2D = C.use2D || !C.tex;         // file:// 或贴图上传失败：3D 面片隐藏，改由 2D 叠加层按投影位置画立绘
      m.visible = !use2D;
      m.material.opacity = pop;
      C.on = true; C.sc = sc; C.pop = pop; C.y = y; C.x = x; C.z = z;
      gs.position.set(x, baseY + 0.08, z + 0.05);
      gs.material.opacity = pop * (0.4 + 0.14 * Math.sin(t * 2.2 + i));
      gs.scale.set(1.9 * sc, 1.05 * sc, 1);
      ped.visible = !isFinale;
      ped.position.set(x, baseY - 0.02, z);
      var ps = 0.7 + 0.3 * ease.outBack(sat((t - (start - 0.12)) / 0.5), 1.5);
      ped.scale.set(ps, 1, ps);
      C.pedRim.material.opacity = 0.5 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.3));
      bm.visible = !isFinale;
      bm.position.set(x, baseY + 0.03 + 3.8, z - 0.05);
      bm.quaternion.copy(camQ);
      var bOp = pop * (0.19 + 0.06 * Math.sin(t * 1.6 + i));
      bm.material.opacity = bOp;
      bm.scale.set(sc, 1, 1);
      C.feet.x = x; C.feet.y = baseY + 0.03; C.feet.z = z + 0.1;
    }
    for (var k = 0; k < G3.crystals.length; k++) {
      var c = G3.crystals[k], u = c.userData;
      var a = u.ang + t * 0.12 * u.sp;
      c.position.set(Math.cos(a) * u.rad, (isFinale ? u.y0 - 1.9 : u.y0) + Math.sin(t * u.sp + u.ph) * 0.42, -1.4 - Math.sin(a) * 1.4);
      c.rotation.y = t * 0.6 * u.sp; c.rotation.x = t * 0.4;
      c.material.opacity = isFinale ? 0.2 : 0.26 + 0.26 * (0.5 + 0.5 * Math.sin(t * 1.7 + u.ph));
    }
  }

  function renderGL(t) {
    if (!glOK || !renderer || !scene3) return;
    var shot = t < T.title ? 0 : t < T.cast ? 1 : t < T.modes ? 2 : t < T.finale ? 3 : 4;
    if (shot === 3) return;                 // S3 由满屏 2D 蒙太奇覆盖，跳过 3D 渲染省性能
    var i, p, lt;
    G3.stars.rotation.y = t * 0.012; G3.stars.rotation.z = t * 0.004;
    G3.dust.position.y = Math.sin(t * 0.18) * 0.3;
    for (i = 0; i < G3.nodes.children.length; i++) {
      var n = G3.nodes.children[i]; n.position.x = n.userData.bx + Math.sin(t * 0.08 + n.userData.ph) * 0.8;
    }
    G3.warp.visible = false; G3.core.visible = false;
    G3.titleRing.visible = false; G3.titleGlow.visible = false;
    G3.cast.visible = false; G3.castRing.visible = false; G3.stageFloor.visible = false;
    G3.titleRing.position.y = 0.92; G3.titleGlow.position.y = 0.92;

    if (shot === 0) {
      G3.warp.visible = true; G3.core.visible = true;
      p = sat(t / T.title);
      updateWarpGL(t, p);
      var k0 = ease.inOutCubic(sat(t / 2.6));
      camera3.position.set(Math.sin(t * 0.5) * 0.22, Math.cos(t * 0.4) * 0.16, 3.8 - 1.5 * k0);
      camera3.lookAt(0, 0, -12);
    } else if (shot === 1) {
      lt = t - T.title; p = sat(lt / (T.cast - T.title));
      G3.titleRing.visible = true; G3.titleGlow.visible = true;
      var rk = ease.outCubic(sat(lt / 1.6));
      G3.titleRing.rotation.z = -0.16 + lt * 0.14;
      G3.titleRing.scale.setScalar(0.62 + 0.38 * rk);
      G3.titleRing.children[0].rotation.z = lt * 0.2;
      G3.titleGlow.material.opacity = 0.5 * sat(lt / 0.9);
      camera3.position.set(Math.sin(lt * 0.3) * 0.3, 0.5 + Math.sin(lt * 0.42) * 0.04, 8.4 - 0.45 * ease.outCubic(p));
      camera3.lookAt(0, 0.3, 0);
    } else if (shot === 2) {
      lt = t - T.cast;
      G3.cast.visible = true; G3.castRing.visible = true;
      var push = ease.inOutCubic(sat(lt / 5.4));
      camera3.position.set(Math.sin(lt * 0.4) * 0.5, 0.44 + Math.sin(lt * 0.52) * 0.05, 8.6 - 1.05 * push);
      camera3.lookAt(0, 0.24, -0.2);
      camera3.updateMatrixWorld();
      updateCastGL(t, false);
    } else {
      lt = t - T.finale; p = sat(lt / (T.end - T.finale));
      G3.cast.visible = true; G3.castRing.visible = true; G3.titleRing.visible = true; G3.titleGlow.visible = true;
      G3.titleRing.position.y = 1.85; G3.titleGlow.position.y = 1.85;
      var rk2 = ease.outCubic(sat(lt / 1.3));
      G3.titleRing.rotation.z = -0.16 + lt * 0.13;
      G3.titleRing.scale.setScalar(0.62 + 0.38 * rk2);
      G3.titleGlow.material.opacity = 0.46 * sat(lt / 1.0);
      camera3.position.set(Math.sin(lt * 0.3) * 0.28, 0.72 + Math.sin(lt * 0.5) * 0.035, 9.75 - 0.4 * p);
      camera3.lookAt(0, 0.42, 0);
      camera3.updateMatrixWorld();
      updateCastGL(t, true);
    }
    camera3.updateMatrixWorld();
    if (glTexBroken) { try { renderer.render(scene3, camera3); } catch (e) { } return; }
    try {
      renderer.render(scene3, camera3);
    } catch (e) {
      // 贴图上传异常（常见于 file:// 本地打开）：七位角色改用 2D 叠加绘制，其余 3D 舞台照常
      glTexBroken = true;
      if (window.console) console.warn('[SkyIntro] 角色贴图上传失败，改用 2D 叠加绘制：', e && e.message);
      for (var ci = 0; ci < G3.chars.length; ci++) {
        var CC = G3.chars[ci]; CC.use2D = true;
        if (CC.mesh) { CC.mesh.visible = false; if (CC.mesh.material) { CC.mesh.material.map = null; CC.mesh.material.needsUpdate = true; } }
        if (CC.tex) { try { CC.tex.dispose(); } catch (x) { } CC.tex = null; }
      }
      try { renderer.render(scene3, camera3); } catch (x) { }
    }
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

  // 烫金标题（v2.1）：内嵌衬线展示字体（Noto Serif SC 900）+ 金箔渐变 + 立体厚度 + 暖金发光 + 斜向扫光，逐字升起揭幕
  var _glyphCv = {};   // 静态字形缓存（按 字号|字|字体是否就绪 缓存）
  var _workCv = {};    // 每字合成用工作画布（叠扫光）
  function logoFont(size) {
    return '900 ' + size + 'px ' + (titleFontReady ? SERIF_TITLE
      : '"Noto Serif SC","Noto Serif CJK SC","Source Han Serif SC","Songti SC","STZhongsong","STSong","SimSun",serif');
  }
  function _glyphBase(ch, size) {
    var key = size + '|' + ch + (titleFontReady ? '|T' : '|F');
    var hit = _glyphCv[key];
    if (hit) return hit;
    var CW = Math.ceil(size * 1.9), CH = Math.ceil(size * 1.9);
    var c = document.createElement('canvas'); c.width = CW; c.height = CH;
    var b = c.getContext('2d');
    var cx = CW / 2, cy = CH / 2 - size * 0.02;
    b.font = logoFont(size); b.textAlign = 'center'; b.textBaseline = 'middle';
    // ① 落地阴影
    b.save(); b.shadowColor = 'rgba(0,0,0,.72)'; b.shadowBlur = size * 0.12; b.shadowOffsetY = size * 0.07;
    b.fillStyle = 'rgba(0,0,0,.92)'; b.fillText(ch, cx, cy); b.restore();
    // ② 暖金外发光
    b.save(); b.shadowColor = 'rgba(255,158,58,.95)'; b.shadowBlur = size * 0.2;
    b.fillStyle = '#FFB648'; b.fillText(ch, cx, cy); b.restore();
    // ③ 立体厚度（向下叠层：越靠下越深）
    var dep = Math.max(3, Math.round(size * 0.052));
    for (var i = dep; i >= 1; i--) {
      var k = i / dep;
      b.fillStyle = k > 0.7 ? '#3a1d07' : k > 0.4 ? '#6a390e' : '#98561a';
      b.fillText(ch, cx + i * 0.42, cy + i);
    }
    // ④ 深棕外轮廓 + ⑤ 亮金倒角
    b.lineJoin = 'round'; b.lineWidth = size * 0.05; b.strokeStyle = 'rgba(28,12,4,.96)'; b.strokeText(ch, cx, cy);
    b.lineWidth = size * 0.014; b.strokeStyle = 'rgba(255,249,220,.88)'; b.strokeText(ch, cx, cy);
    // ⑥ 金箔主渐变
    var g = b.createLinearGradient(0, cy - size * 0.52, 0, cy + size * 0.5);
    g.addColorStop(0, '#FFFDF0'); g.addColorStop(0.14, '#FFEFA8'); g.addColorStop(0.34, '#FFD257'); g.addColorStop(0.5, '#F5A932');
    g.addColorStop(0.66, '#C9761F'); g.addColorStop(0.8, '#E9A63E'); g.addColorStop(0.92, '#FFE08A'); g.addColorStop(1, '#FFF2C4');
    b.fillStyle = g; b.fillText(ch, cx, cy);
    // ⑦ 顶部高光 + 底部冷反光（fillText 只作用于字形内部）
    var g2 = b.createLinearGradient(0, cy - size * 0.5, 0, cy - size * 0.1);
    g2.addColorStop(0, 'rgba(255,255,246,.52)'); g2.addColorStop(1, 'rgba(255,255,246,0)');
    b.fillStyle = g2; b.fillText(ch, cx, cy);
    var g3 = b.createLinearGradient(0, cy + size * 0.14, 0, cy + size * 0.5);
    g3.addColorStop(0, 'rgba(186,204,255,0)'); g3.addColorStop(1, 'rgba(186,204,255,.2)');
    b.fillStyle = g3; b.fillText(ch, cx, cy);
    c._cw = CW; c._ch = CH; c._key = key;
    _glyphCv[key] = c;
    return c;
  }
  // glowK 为旧接口保留（发光已烘焙进字形缓存）；alphaMul 控制整行透明度
  function drawLogo(text, cx, cy, size, t0, step, dur, t, alphaMul, glowK) {
    var chars = Array.from(text), i, widths = [], total = 0, gap = size * 0.105;
    ctx.save(); ctx.font = logoFont(size);
    for (i = 0; i < chars.length; i++) { widths.push(ctx.measureText(chars[i]).width); total += widths[i]; }
    ctx.restore();
    total += gap * (chars.length - 1);
    var left = cx - total / 2, x = left;
    // 扫光：每 2.6s 从字行左外侧扫到右外侧
    var cyc = 2.6, sw = (((t - t0) % cyc) + cyc) % cyc / cyc;
    var bandX = left - total * 0.45 + sw * total * 1.9, bw = size * 0.6;
    for (i = 0; i < chars.length; i++) {
      var w = widths[i], ccx = x + w / 2; x += w + gap;
      var p = sat((t - (t0 + i * step)) / dur);
      if (p <= 0) continue;
      var e = ease.outCubic(p);
      var base = _glyphBase(chars[i], size), CW = base._cw, CH = base._ch;
      var wk = _workCv[base._key];
      if (!wk) { wk = document.createElement('canvas'); wk.width = CW; wk.height = CH; _workCv[base._key] = wk; }
      var wc = wk.getContext('2d');
      wc.globalCompositeOperation = 'source-over';
      wc.clearRect(0, 0, CW, CH);
      wc.drawImage(base, 0, 0);
      // 斜向高光带：source-atop 让高光只叠在字形（含发光）上
      wc.globalCompositeOperation = 'source-atop';
      var lx = bandX - ccx + CW / 2;
      var sg = wc.createLinearGradient(lx - bw, CH * 0.16, lx + bw, CH * 0.84);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.4, 'rgba(255,253,238,0)');
      sg.addColorStop(0.5, 'rgba(255,254,244,.8)'); sg.addColorStop(0.6, 'rgba(255,253,238,0)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      wc.fillStyle = sg; wc.fillRect(0, 0, CW, CH);
      wc.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.translate(ccx, cy + (1 - e) * size * 0.18);
      var scK = 0.88 + 0.12 * e;
      ctx.scale(scK, scK);
      ctx.globalAlpha = sat(p * 1.8) * (alphaMul === undefined ? 1 : alphaMul);
      ctx.drawImage(wk, -CW / 2, -CH / 2);
      ctx.restore();
    }
    return total;
  }
  // 标题周围的星芒闪点
  function drawLogoGlints(cx, cy, halfW, size, t, alpha) {
    var pts = [[-halfW - size * 0.12, -size * 0.42, 1.0], [halfW + size * 0.06, size * 0.3, 0.8], [halfW * 0.36, -size * 0.56, 0.62]];
    for (var i = 0; i < pts.length; i++) {
      var tw = 0.5 + 0.5 * Math.sin(t * 2.3 + i * 2.1);
      var r = size * 0.105 * pts[i][2] * (0.55 + 0.6 * tw);
      ctx.save(); ctx.globalAlpha = alpha * (0.45 + 0.55 * tw);
      ctx.translate(cx + pts[i][0], cy + pts[i][1]);
      ctx.fillStyle = 'rgba(255,246,214,.96)';
      sparklePath(ctx, 0, 0, r * 2.6, t * 0.5 + i); ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      sparklePath(ctx, 0, 0, r * 1.15, t * 0.5 + i); ctx.fill();
      ctx.restore();
    }
  }
  // 金色发丝分隔线（两端小菱形），用于各镜小标题/副标
  function drawRule(cx, y, inner, len, alpha) {
    ctx.save(); ctx.globalAlpha = alpha;
    for (var s = -1; s <= 1; s += 2) {
      var x0 = cx + s * inner, x1 = cx + s * (inner + len);
      var g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, 'rgba(255,214,122,.88)'); g.addColorStop(0.55, 'rgba(255,205,110,.4)'); g.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
      ctx.fillStyle = 'rgba(255,228,160,.95)';
      ctx.save(); ctx.translate(x0, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-2.3, -2.3, 4.6, 4.6); ctx.restore();
    }
    ctx.restore();
  }

  // ---------------- 6.5 v2.1 舞台元素：行星地平线 / 背光光束 / 贴图不可用时的 2D 立绘补位 ----------------
  // 行星地平线（只画一次缓存：大气外辉光 + 球面渐变 + 云带 + 左侧晨昏暖光 + 暗面 + 亮缘）
  var planetCv = null, PLANET_TOP = 56;
  function planetLimb() {
    if (planetCv) return planetCv;
    var PH = 210;
    planetCv = document.createElement('canvas'); planetCv.width = W; planetCv.height = PH;
    var c = planetCv.getContext('2d');
    var R = 940, cx = 480, cy = PLANET_TOP + R;
    c.save(); c.shadowColor = 'rgba(92,132,255,.85)'; c.shadowBlur = 38;
    c.fillStyle = '#0c1438'; c.beginPath(); c.arc(cx, cy, R, 0, 6.2832); c.fill(); c.restore();
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 6.2832); c.clip();
    var g = c.createLinearGradient(0, PLANET_TOP, 0, PH);
    g.addColorStop(0, '#6a80e0'); g.addColorStop(0.08, '#3a4bb0'); g.addColorStop(0.3, '#1a2468'); g.addColorStop(0.62, '#0b1138'); g.addColorStop(1, '#05081a');
    c.fillStyle = g; c.fillRect(0, 0, W, PH);
    for (var i = 0; i < 5; i++) {
      c.save(); c.globalAlpha = 0.1 - i * 0.012;
      c.strokeStyle = i % 2 ? '#9fb6ff' : '#ffd9a6'; c.lineWidth = 12 + i * 5;
      c.beginPath(); c.ellipse(cx, cy, R - 62 - i * 30, R - 62 - i * 30, 0, Math.PI * 1.5 - 0.62, Math.PI * 1.5 + 0.62); c.stroke(); c.restore();
    }
    var wg = c.createRadialGradient(140, PLANET_TOP + 24, 0, 140, PLANET_TOP + 24, 330);
    wg.addColorStop(0, 'rgba(255,190,116,.34)'); wg.addColorStop(0.4, 'rgba(255,150,90,.12)'); wg.addColorStop(1, 'rgba(255,140,80,0)');
    c.fillStyle = wg; c.fillRect(0, 0, W, PH);
    var dg = c.createLinearGradient(520, PLANET_TOP, 900, PH);
    dg.addColorStop(0, 'rgba(2,4,12,0)'); dg.addColorStop(1, 'rgba(2,4,12,.72)');
    c.fillStyle = dg; c.fillRect(0, 0, W, PH);
    // 底缘压黑，与背景 #03060d 无缝衔接
    var bgd = c.createLinearGradient(0, PH - 46, 0, PH);
    bgd.addColorStop(0, 'rgba(3,6,13,0)'); bgd.addColorStop(1, 'rgba(3,6,13,1)');
    c.fillStyle = bgd; c.fillRect(0, PH - 46, W, 46);
    c.restore();
    c.save(); c.lineCap = 'round';
    var rg = c.createLinearGradient(120, 0, 840, 0);
    rg.addColorStop(0, 'rgba(255,228,180,.95)'); rg.addColorStop(0.4, 'rgba(196,214,255,.7)'); rg.addColorStop(1, 'rgba(140,170,255,.15)');
    c.strokeStyle = rg; c.lineWidth = 2.2;
    c.beginPath(); c.arc(cx, cy, R - 1.5, Math.PI * 1.5 + 0.62, Math.PI * 1.5 - 0.62, true); c.stroke(); c.restore();
    return planetCv;
  }
  function drawPlanet(y, alpha, t) {
    if (alpha <= 0.005) return;
    ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(planetLimb(), 0, y + Math.sin(t * 0.25) * 1.6); ctx.restore();
  }
  // 背光放射光束
  function drawRays(cx, cy, t, alpha) {
    if (alpha <= 0.01) return;
    ctx.save(); ctx.translate(cx, cy); ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 10; i++) {
      var a = t * 0.1 + i * 0.6283, hw = 26 + 12 * Math.sin(t * 0.6 + i * 1.9);
      var g = ctx.createLinearGradient(0, 0, 0, -470);
      g.addColorStop(0, 'rgba(255,206,126,' + (0.10 * alpha) + ')'); g.addColorStop(0.55, 'rgba(255,180,96,' + (0.028 * alpha) + ')'); g.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.save(); ctx.rotate(a); ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0); ctx.lineTo(hw, -470); ctx.lineTo(-hw, -470); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  // 贴图不可用（file:// 安全策略 / 上传异常）时：按 3D 投影位置用 2D 画立绘，与 3D 舞台无缝拼接
  function drawCastOverlay2D(t, isFinale) {
    if (!glOK || !G3.chars) return;
    for (var di = 0; di < CAST_DRAW.length; di++) {
      var i = CAST_DRAW[di], C = G3.chars[i];
      if (!C || !C.on || !C.use2D) continue;
      var img = IMG[i];
      if (!img || !img.complete || img.naturalWidth === 0) continue;
      var pF = projectGL(C.x, C.feet.y, C.z), pT = projectGL(C.x, C.y + 1.95 * C.sc / 2, C.z);
      if (!pF || !pT) continue;
      var h = pF.y - pT.y, w = h * 0.8;
      if (h < 4) continue;
      ctx.save();
      ctx.globalAlpha = C.pop;
      ctx.translate(pF.x, pF.y); ctx.rotate(C.tilt || 0);
      ctx.drawImage(img, -w / 2, -h, w, h);
      ctx.restore();
    }
  }

  // ---------------- 7. S0 星跃隧道 ----------------
  function drawTunnel2D(t, p) {
    // 纯 2D 回退（WebGL 不可用时）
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
    var n = Math.floor(sat((t - 0.62) / 1.75) * line.length + 0.001);
    if (n > 0) {
      var sub = line.slice(0, n);
      var a = sat((t - 0.5) / 0.45) * sat((T.title - 0.12 - t) / 0.4);
      ctx.save();
      ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '500 22px ' + SERIF_TEXT;
      ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 12;
      ctx.fillStyle = '#DCE4FF';
      ctx.fillText(sub, 480, 470);
      if (n < line.length) { ctx.fillStyle = 'rgba(255,236,170,.8)'; ctx.fillRect(480 + ctx.measureText(sub).width / 2 + 5, 460, 2, 20); }
      ctx.restore();
    }
    // 白闪（本镜末尾）
    if (t > T.title - 0.42) {
      var wf = sat((t - (T.title - 0.42)) / 0.42);
      fillRadial(480, 270, 700, [[0, 'rgba(255,252,238,' + (wf * 0.95) + ')'], [0.5, 'rgba(255,240,200,' + (wf * 0.75) + ')'], [1, 'rgba(255,220,160,' + (wf * 0.35) + ')']]);
      ctx.fillStyle = 'rgba(255,251,236,' + (wf * 0.72) + ')'; ctx.fillRect(0, 0, W, H);
    }
  }


  // 2D 叠加层（3D 舞台之上）：光束、字幕、白闪
  function drawTunnel(t, p) {
    if (!glOK) { drawTunnel2D(t, p); return; }
    if (t < 0.45) { ctx.fillStyle = 'rgba(3,6,13,' + (1 - t / 0.45) + ')'; ctx.fillRect(0, 0, W, H); }
    ctx.save();
    ctx.translate(480, 270);
    for (var i = 0; i < 14; i++) {
      var a = i * 0.4488 + t * 0.16, r0 = 90 + 40 * Math.sin(t * 2 + i), r1 = 740;
      ctx.globalAlpha = 0.04 + 0.07 * p * (0.6 + 0.4 * Math.sin(i * 1.7 + t * 3));
      ctx.strokeStyle = i % 3 ? '#FFE6B0' : '#AFC6FF'; ctx.lineWidth = 1.5 + (i % 4);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke();
    }
    ctx.restore(); ctx.globalAlpha = 1;
    drawVignette(1);
    // 字幕（打字机，放慢）
    var line = '星雨坠落的夜晚，群星在等待一位跃迁者。';
    var n = Math.floor(sat((t - 0.62) / 1.75) * line.length + 0.001);
    if (n > 0) {
      var sub = line.slice(0, n);
      var a2 = sat((t - 0.5) / 0.45) * sat((T.title - 0.12 - t) / 0.4);
      if (a2 > 0) {
        ctx.save(); ctx.globalAlpha = a2; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '500 22px ' + SERIF_TEXT;
        ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 12;
        ctx.fillStyle = '#DCE4FF';
        ctx.fillText(sub, 480, 470);
        if (n < line.length) { ctx.fillStyle = 'rgba(255,236,170,.8)'; ctx.fillRect(480 + ctx.measureText(sub).width / 2 + 5, 460, 2, 20); }
        ctx.restore();
      }
    }
    // 白闪（进入标题）
    if (t > T.title - 0.42) {
      var wf = sat((t - (T.title - 0.42)) / 0.42);
      fillRadial(480, 270, 720, [[0, 'rgba(255,252,238,' + (wf * 0.96) + ')'], [0.5, 'rgba(255,240,200,' + (wf * 0.78) + ')'], [1, 'rgba(255,220,160,' + (wf * 0.36) + ')']]);
      ctx.fillStyle = 'rgba(255,251,236,' + (wf * 0.7) + ')'; ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------------- 8. S1 标题揭幕 ----------------
  function drawTitle2D(t, p) {
    // 纯 2D 回退（WebGL 不可用）
    drawSpace(t, { isleAlpha: 0 });
    if (p < 0.55) { ctx.fillStyle = 'rgba(255,251,236,' + (1 - p / 0.55) + ')'; ctx.fillRect(0, 0, W, H); }
    var lt = t - T.title, inA = sat(lt / 0.6);
    drawPlanet(334, inA * 0.96, t);
    drawRays(480, 222, t, inA);
    fillRadial(480, 222, 380, [[0, 'rgba(255,198,96,' + (0.16 * inA) + ')'], [0.55, 'rgba(255,150,60,' + (0.05 * inA) + ')'], [1, 'rgba(0,0,0,0)']], 480, 222, 60);
    var bp = sat((t - (T.title + 0.2)) / 1.7);
    if (bp > 0 && bp < 1) {
      for (var i = 0; i < BURST.length; i++) {
        var b = BURST[i], d = 52 + b.d * ease.outCubic(bp);
        ctx.globalAlpha = (1 - bp) * sat(bp * 5) * 0.95; ctx.fillStyle = i % 3 ? '#FFE28C' : '#FFF8E0';
        sparklePath(ctx, 480 + Math.cos(b.a) * d, 226 + Math.sin(b.a) * d * 0.5, b.s * (1.25 - bp * 0.45), b.rot + bp * 2.2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    var tw = drawLogo('拾星跃迁', 480, 222, 116, T.title + 0.22, 0.2, 0.78, t, 1, 1.2);
    if (lt > 0.5) drawLogoGlints(480, 222, tw / 2 + 6, 116, t, sat((lt - 0.5) / 0.5));
    var p2 = sat((t - (T.title + 1.55)) / 0.7), e2 = ease.outCubic(p2);
    if (p2 > 0) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 8;
      spacedText(ctx, 'SKY-HOP', 480, 314 + (1 - e2) * 8, '600 15px ' + SERIF_TEXT, 'rgba(226,234,255,.94)', 12, 'center', e2);
      ctx.restore();
      drawRule(480, 314 + (1 - e2) * 8, 96, 72 * e2, e2 * 0.85);
    }
    var p3 = sat((t - (T.title + 2.0)) / 0.7), e3 = ease.outCubic(p3);
    if (p3 > 0) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 8;
      spacedText(ctx, '46 关  ·  6 大玩法  ·  7 位跃迁者', 480, 354 + (1 - e3) * 8, '600 18px ' + SERIF_TEXT, '#FFE4AE', 2.5, 'center', e3);
      ctx.restore();
    }
    drawVignette(1);
    var fo = sat((t - (T.cast - 0.32)) / 0.32);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }


  // 2D 叠加层（3D 星环/浮空岛之上）：背光、星屑、金色标题、副标、信息条
  function drawTitle(t, p) {
    if (!glOK) { drawTitle2D(t, p); return; }
    var lt = t - T.title;
    if (lt < 0.55) { ctx.fillStyle = 'rgba(255,251,236,' + Math.pow(1 - lt / 0.55, 1.7) + ')'; ctx.fillRect(0, 0, W, H); }
    var inA = sat(lt / 0.6);
    // 行星地平线 + 背光 + 光束
    drawPlanet(334, inA * 0.96, t);
    fillRadial(480, 222, 400, [[0, 'rgba(255,198,96,' + (0.16 * inA) + ')'], [0.55, 'rgba(255,150,60,' + (0.05 * inA) + ')'], [1, 'rgba(0,0,0,0)']], 480, 222, 60);
    drawRays(480, 222, t, inA);
    var bp = sat((t - (T.title + 0.2)) / 1.7);
    if (bp > 0 && bp < 1) {
      for (var i = 0; i < BURST.length; i++) {
        var b = BURST[i], d = 52 + b.d * ease.outCubic(bp);
        var x = 480 + Math.cos(b.a) * d, y = 226 + Math.sin(b.a) * d * 0.5;
        ctx.globalAlpha = (1 - bp) * sat(bp * 5) * 0.95; ctx.fillStyle = i % 3 ? '#FFE28C' : '#FFF8E0';
        sparklePath(ctx, x, y, b.s * (1.25 - bp * 0.45), b.rot + bp * 2.2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // 主标题：烫金衬线（逐字升起 + 扫光）
    var tw = drawLogo('拾星跃迁', 480, 222, 116, T.title + 0.22, 0.2, 0.78, t, 1, 1.2);
    if (lt > 0.5) drawLogoGlints(480, 222, tw / 2 + 6, 116, t, sat((lt - 0.5) / 0.5));
    // 副标 SKY-HOP + 发丝线
    var p2 = sat((t - (T.title + 1.55)) / 0.7), e2 = ease.outCubic(p2);
    if (p2 > 0) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 8;
      spacedText(ctx, 'SKY-HOP', 480, 314 + (1 - e2) * 8, '600 15px ' + SERIF_TEXT, 'rgba(226,234,255,.94)', 12, 'center', e2);
      ctx.restore();
      drawRule(480, 314 + (1 - e2) * 8, 96, 72 * e2, e2 * 0.85);
    }
    // 数据行
    var p3 = sat((t - (T.title + 2.0)) / 0.7), e3 = ease.outCubic(p3);
    if (p3 > 0) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 8;
      spacedText(ctx, '46 关  ·  6 大玩法  ·  7 位跃迁者', 480, 354 + (1 - e3) * 8, '600 18px ' + SERIF_TEXT, '#FFE4AE', 2.5, 'center', e3);
      ctx.restore();
    }
    drawVignette(1);
    var fo = sat((t - (T.cast - 0.32)) / 0.32);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------------- 9. S2 七位跃迁者 ----------------
  var CAST_DELAY = [3, 2, 4, 1, 5, 0, 6];   // 出场顺序：离中心由近到远（值为角色索引）
  var CAST_DRAW = [0, 6, 1, 5, 2, 4, 3];    // 绘制顺序：远的先画，中间的压在上面
  function drawCast2D(t, p) {
    // 纯 2D 回退（WebGL 不可用）
    drawSpace(t, { isleAlpha: 0 });
    fillRadial(480, 330, 430, [[0, 'rgba(120,130,255,.26)'], [0.5, 'rgba(90,80,220,.10)'], [1, 'rgba(0,0,0,0)']]);
    var hp = sat((t - (T.cast + 0.15)) / 0.7), he = ease.outCubic(hp);
    if (hp > 0) {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 10;
      spacedText(ctx, '七 位 跃 迁 者', 480, 48 + (1 - he) * 8, '600 23px ' + SERIF_TEXT, '#FFE9BC', 4, 'center', he);
      ctx.shadowBlur = 0;
      spacedText(ctx, 'THE SEVEN LEAPERS', 480, 74 + (1 - he) * 8, '600 10px ' + FONT, 'rgba(255,224,160,.86)', 5, 'center', he * 0.85);
      ctx.restore();
      drawRule(480, 48, 164, 116 * he, he * 0.9);
    }
    for (var si = 0; si < SPARKS.length; si++) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp) % 470 + 470) % 470 + 90;
      var xx = s.x + Math.sin(t * 0.7 + s.ph) * s.drift;
      ctx.globalAlpha = sat((t - T.cast) / 0.6) * (0.2 + 0.55 * (0.5 + 0.5 * Math.sin(s.ph + t * 2.2)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, xx, yy, s.r * 1.7, t * 0.4 + s.ph); ctx.fill();
    }
    ctx.globalAlpha = 1;
    var gg = ctx.createLinearGradient(0, 396, 0, 470);
    gg.addColorStop(0, 'rgba(110,120,255,0)'); gg.addColorStop(0.55, 'rgba(120,130,255,.22)'); gg.addColorStop(1, 'rgba(10,14,40,0)');
    ctx.fillStyle = gg; ctx.fillRect(60, 396, 840, 74);
    var zk = 1 + 0.016 * sat((t - T.cast) / (T.modes - T.cast));
    ctx.save(); ctx.translate(480, 330); ctx.scale(zk, zk); ctx.translate(-480, -330);
    for (var d = 0; d < CAST_DRAW.length; d++) {
      var i = CAST_DRAW[d];
      var delayIdx = CAST_DELAY.indexOf(i), dist = Math.abs(i - 3);
      var img = IMG[i];
      var start = T.cast + 0.2 + delayIdx * 0.42;
      var pi = sat((t - start) / 0.9);
      if (pi <= 0) continue;
      var ei = ease.outBack(pi, 1.7);
      var sizeK = 1 - 0.12 * dist / 3;
      var ih = 236 * sizeK, iw = ih * 0.8;
      var bx = 480 + (i - 3) * 122;
      var bob = Math.sin(t * 1.9 + i * 0.9) * 3.5;
      var by = 430 + (1 - ei) * 84 + bob;
      var A = sat(pi * 2.3);
      if (pi < 1) {
        var r1 = 30 + 110 * ease.outCubic(pi), a1 = (1 - pi) * 0.55;
        ctx.strokeStyle = rgba(CHARS[i].color, a1 * A); ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(bx, by - 4, r1, r1 * 0.3, 0, 0, 6.2832); ctx.stroke();
      }
      var og = ctx.createRadialGradient(bx, by - 2, 0, bx, by - 2, 92 * sizeK);
      og.addColorStop(0, rgba(CHARS[i].color, 0.34 * A)); og.addColorStop(0.45, rgba(CHARS[i].color, 0.12 * A)); og.addColorStop(1, rgba(CHARS[i].color, 0));
      ctx.fillStyle = og; ctx.beginPath(); ctx.ellipse(bx, by, 96 * sizeK, 26 * sizeK, 0, 0, 6.2832); ctx.fill();
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.save(); ctx.globalAlpha = A;
        ctx.translate(bx, by); ctx.rotate((1 - ei) * (i < 3 ? -0.07 : 0.07));
        ctx.drawImage(img, -iw / 2, -ih, iw, ih); ctx.restore();
      } else {
        ctx.globalAlpha = A * 0.35; ctx.fillStyle = CHARS[i].color;
        rr(ctx, bx - iw * 0.3, by - ih * 0.86, iw * 0.6, ih * 0.86, 30); ctx.fill(); ctx.globalAlpha = 1;
      }
      var np = sat((t - (start + 0.42)) / 0.42);
      if (np > 0) {
        ctx.save(); ctx.globalAlpha = np * A;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '600 ' + (17 * Math.max(0.86, sizeK)) + 'px ' + SERIF_TEXT;
        var nw = ctx.measureText(CHARS[i].name).width;
        ctx.fillStyle = 'rgba(4,7,18,.46)';
        rr(ctx, bx - nw / 2 - 11, by + 14, nw + 22, 34, 17); ctx.fill();
        ctx.strokeStyle = rgba(CHARS[i].color, 0.32); ctx.lineWidth = 1;
        rr(ctx, bx - nw / 2 - 11, by + 14, nw + 22, 34, 17); ctx.stroke();
        ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 8;
        ctx.fillStyle = '#FFF6E2'; ctx.fillText(CHARS[i].name, bx, by + 28);
        ctx.shadowBlur = 0;
        ctx.fillStyle = rgba(CHARS[i].color, 0.95);
        rr(ctx, bx - nw / 2, by + 41, nw, 2.4, 1.2); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
    var fg = ctx.createLinearGradient(0, 440, 0, 540);
    fg.addColorStop(0, 'rgba(3,6,13,0)'); fg.addColorStop(0.55, 'rgba(3,6,13,.5)'); fg.addColorStop(1, 'rgba(3,6,13,.82)');
    ctx.fillStyle = fg; ctx.fillRect(0, 440, W, 100);
    var cp = sat((t - (T.cast + 3.15)) / 0.8), ce = ease.outCubic(cp);
    if (cp > 0) spacedText(ctx, '每位跃迁者都有专属待机 · 奔跑 · 跳跃动作', 480, 508, '500 14.5px ' + FONT, '#D6DEFF', 2.5, 'center', ce * 0.86);
    drawVignette(1);
    var fo = sat((t - (T.modes - 0.32)) / 0.32);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }


  // 2D 叠加层（3D 七角色舞台之上）：顶部小标题、地面光带、星屑、跟随 3D 投影的角色名牌、说明
  function drawCast(t, p) {
    if (!glOK) { drawCast2D(t, p); return; }
    // 顶部小标题（衬线 + 英文字幕 + 发丝线）
    var hp = sat((t - (T.cast + 0.15)) / 0.7), he = ease.outCubic(hp);
    if (hp > 0) {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 10;
      spacedText(ctx, '七 位 跃 迁 者', 480, 48 + (1 - he) * 8, '600 23px ' + SERIF_TEXT, '#FFE9BC', 4, 'center', he);
      ctx.shadowBlur = 0;
      spacedText(ctx, 'THE SEVEN LEAPERS', 480, 74 + (1 - he) * 8, '600 10px ' + FONT, 'rgba(255,224,160,.86)', 5, 'center', he * 0.85);
      ctx.restore();
      drawRule(480, 48, 164, 116 * he, he * 0.9);
    }
    // 底部注脚底衬（暗角渐变，压住舞台下缘）
    var fg = ctx.createLinearGradient(0, 440, 0, 540);
    fg.addColorStop(0, 'rgba(3,6,13,0)'); fg.addColorStop(0.55, 'rgba(3,6,13,.5)'); fg.addColorStop(1, 'rgba(3,6,13,.82)');
    ctx.fillStyle = fg; ctx.fillRect(0, 440, W, 100);
    // 星屑上飘
    for (var si = 0; si < SPARKS.length; si++) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp * 0.7) % 470 + 470) % 470 + 90;
      var xx = s.x + Math.sin(t * 0.6 + s.ph) * s.drift;
      ctx.globalAlpha = sat((t - T.cast) / 0.8) * (0.18 + 0.5 * (0.5 + 0.5 * Math.sin(s.ph + t * 1.9)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, xx, yy, s.r * 1.6, t * 0.32 + s.ph); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 贴图不可用（file:// 等）：2D 立绘按 3D 投影补位
    drawCastOverlay2D(t, false);
    // 角色名牌：跟随 3D 角色脚下投影位置（半透明底衬 + 衬线字 + 色条）
    for (var di = 0; di < CAST_DRAW.length; di++) {
      var i = CAST_DRAW[di], C = G3.chars && G3.chars[i];
      if (!C || !C.on) continue;
      var delayIdx = CAST_DELAY.indexOf(i);
      var start = T.cast + 0.2 + delayIdx * 0.42;
      var np = sat((t - (start + 0.42)) / 0.42);
      if (np <= 0) continue;
      var pr = projectGL(C.feet.x, C.feet.y, C.feet.z);
      if (!pr) continue;
      ctx.save(); ctx.globalAlpha = np;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '600 17px ' + SERIF_TEXT;
      var nw = ctx.measureText(CHARS[i].name).width;
      ctx.fillStyle = 'rgba(4,7,18,.38)';
      rr(ctx, pr.x - nw / 2 - 12, pr.y + 13, nw + 24, 35, 17.5); ctx.fill();
      ctx.strokeStyle = rgba(CHARS[i].color, 0.26); ctx.lineWidth = 1;
      rr(ctx, pr.x - nw / 2 - 12, pr.y + 13, nw + 24, 35, 17.5); ctx.stroke();
      ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 8;
      ctx.fillStyle = '#FFF6E2'; ctx.fillText(CHARS[i].name, pr.x, pr.y + 29);
      ctx.shadowBlur = 0;
      ctx.fillStyle = rgba(CHARS[i].color, 0.95);
      rr(ctx, pr.x - nw / 2, pr.y + 41.5, nw, 2.2, 1.1); ctx.fill();
      ctx.restore();
    }
    // 第二拍说明
    var cp = sat((t - (T.cast + 3.15)) / 0.8), ce = ease.outCubic(cp);
    if (cp > 0) {
      spacedText(ctx, '每位跃迁者都有专属待机 · 奔跑 · 跳跃动作', 480, 508, '500 15px ' + SERIF_TEXT, '#D6DEFF', 2.5, 'center', ce * 0.86);
    }
    drawVignette(1);
    var fo = sat((t - (T.modes - 0.32)) / 0.32);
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
    var inE = ease.outCubic(sat(local / 0.22));
    var inA = sat(local / 0.16);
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
    // 顶部小标（衬线 + 发丝线）
    spacedText(ctx, '6 大玩法 · 轮番上阵', 480, 52, '600 18px ' + SERIF_TEXT, '#EDF1FF', 6, 'center', 0.86);
    drawRule(480, 52, 124, 76, 0.5);
    // 切镜白闪（每段开头 0.1s）
    var fl = sat(1 - local / 0.16);
    if (fl > 0) { ctx.fillStyle = rgba(col, 0.2 * fl); ctx.fillRect(0, 0, W, H); }
    // 暗角
    drawVignette(1);
    // 进入/离开黑场
    var cin = 1 - sat(local / 0.2);
    var cout = sat((t - (T.finale - 0.22)) / 0.22);
    var blk = Math.max(cin * 0.9, cout);
    if (blk > 0) { ctx.fillStyle = 'rgba(3,6,13,' + blk + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------------- 11. S4 定版 ----------------
  function drawFinale2D(t, p) {
    // 纯 2D 回退（WebGL 不可用）
    drawSpace(t, { isleAlpha: 0 });
    var lt = t - T.finale;
    if (lt < 0.4) { ctx.fillStyle = 'rgba(3,6,13,' + (1 - lt / 0.4) + ')'; ctx.fillRect(0, 0, W, H); }
    var inA = sat(lt / 0.7);
    drawPlanet(374, inA * 0.92, t);
    drawRays(480, 146, t, inA * 0.85);
    fillRadial(480, 146, 360, [[0, 'rgba(255,198,88,' + (0.17 * inA) + ')'], [1, 'rgba(0,0,0,0)']], 480, 146, 40);
    // 群像（先画，标题压在上面）
    for (var i = 0; i < 7; i++) {
      var img = IMG[i], ap = sat((t - (T.finale + 0.5 + i * 0.07)) / 0.5), ae = ease.outCubic(ap);
      if (ap <= 0) continue;
      var ih = 94, iw = 75.2, cx = 480 + (i - 3) * 76, cy = 498 - (1 - ae) * 26;
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.globalAlpha = ap * 0.97; ctx.drawImage(img, cx - iw / 2, cy - ih, iw, ih); ctx.globalAlpha = 1;
      }
    }
    var tw = drawLogo('拾星跃迁', 480, 146, 98, T.finale + 0.15, 0.11, 0.6, t, 1, 1.25);
    if (lt > 0.4) drawLogoGlints(480, 146, tw / 2 + 4, 98, t, sat((lt - 0.4) / 0.5));
    var p2 = sat((t - (T.finale + 0.85)) / 0.65), e2 = ease.outCubic(p2);
    if (p2 > 0) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.78)'; ctx.shadowBlur = 8;
      spacedText(ctx, '星海无垠 · 一跃千里', 480, 224 + (1 - e2) * 6, '600 22px ' + SERIF_TEXT, '#FFE9BC', 7, 'center', e2);
      ctx.restore();
      drawRule(480, 224 + (1 - e2) * 6, 160, 72 * e2, e2 * 0.8);
    }
    var p3 = sat((t - (T.finale + 1.15)) / 0.55), e3 = ease.outBack(p3, 1.3);
    if (p3 > 0) {
      var bw = 312, bh = 50, bx = 480 - bw / 2, by = 262 + (1 - e3) * 10;
      var breath = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3.2));
      ctx.save(); ctx.globalAlpha = sat(p3 * 2);
      ctx.shadowColor = 'rgba(255,200,90,' + (0.72 * breath) + ')'; ctx.shadowBlur = 24;
      var bg = ctx.createLinearGradient(0, by, 0, by + bh);
      bg.addColorStop(0, 'rgba(92,64,20,.94)'); bg.addColorStop(0.5, 'rgba(60,40,14,.94)'); bg.addColorStop(1, 'rgba(38,26,10,.94)');
      ctx.fillStyle = bg; rr(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,214,96,' + (0.62 + 0.38 * breath) + ')'; ctx.lineWidth = 1.8;
      rr(ctx, bx, by, bw, bh, bh / 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,246,214,.22)'; ctx.lineWidth = 1;
      rr(ctx, bx + 3.5, by + 3.5, bw - 7, bh - 7, (bh - 7) / 2); ctx.stroke();
      spacedText(ctx, '点击任意处 · 开始拾星', 480, by + bh / 2 + 1, '600 19px ' + SERIF_TEXT, 'rgba(255,242,206,' + (0.82 + 0.18 * breath) + ')', 4, 'center', 1);
      ctx.restore();
    }
    var p4 = sat((t - (T.finale + 1.55)) / 0.6);
    if (p4 > 0) {
      var infoTxt = '46 关  ·  6 大玩法  ·  7 位跃迁者  ·  星刃冲刺 / 护盾 / 连击';
      ctx.save(); ctx.globalAlpha = p4;
      ctx.font = '500 14.5px ' + FONT;
      var ich = Array.from(infoTxt), itw = -1.5;
      for (var ci = 0; ci < ich.length; ci++) itw += ctx.measureText(ich[ci]).width + 1.5;
      ctx.fillStyle = 'rgba(5,8,20,.58)';
      rr(ctx, 480 - itw / 2 - 18, 343 - 15, itw + 36, 30, 15); ctx.fill();
      ctx.strokeStyle = 'rgba(184,200,255,.24)'; ctx.lineWidth = 1;
      rr(ctx, 480 - itw / 2 - 18, 343 - 15, itw + 36, 30, 15); ctx.stroke();
      ctx.restore();
      ctx.save(); ctx.globalAlpha = p4 * 0.96;
      spacedText(ctx, infoTxt, 480, 343, '500 14.5px ' + FONT, '#E6EDFF', 1.5, 'center', p4 * 0.96);
      ctx.restore();
    }
    for (var si = 0; si < SPARKS.length; si += 2) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp * 1.3) % 380 + 380) % 380 + 30;
      if (yy > 370) continue;
      ctx.globalAlpha = inA * (0.12 + 0.4 * (0.5 + 0.5 * Math.sin(s.ph + t * 2.4)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, s.x + Math.sin(t * 0.6 + s.ph) * s.drift, yy, s.r * 1.5, t * 0.4 + s.ph); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawVignette(1);
    var fo = sat((t - (T.end - 0.34)) / 0.34);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }


  // 2D 叠加层（3D 七人舞台/星环之上）：标题、标语、发光 CTA、信息条、星屑
  function drawFinale(t, p) {
    if (!glOK) { drawFinale2D(t, p); return; }
    var lt = t - T.finale;
    if (lt < 0.4) { ctx.fillStyle = 'rgba(3,6,13,' + (1 - lt / 0.4) + ')'; ctx.fillRect(0, 0, W, H); }
    var inA = sat(lt / 0.7);
    drawPlanet(374, inA * 0.92, t);
    fillRadial(480, 146, 380, [[0, 'rgba(255,198,88,' + (0.17 * inA) + ')'], [0.6, 'rgba(255,150,70,' + (0.04 * inA) + ')'], [1, 'rgba(0,0,0,0)']], 480, 146, 50);
    drawRays(480, 146, t, inA * 0.85);
    // 群像（file:// 等贴图不可用时按投影补画 2D 立绘）
    drawCastOverlay2D(t, true);
    // 主标题
    var tw = drawLogo('拾星跃迁', 480, 146, 98, T.finale + 0.15, 0.11, 0.6, t, 1, 1.25);
    if (lt > 0.4) drawLogoGlints(480, 146, tw / 2 + 4, 98, t, sat((lt - 0.4) / 0.5));
    // 标语
    var p2 = sat((t - (T.finale + 0.85)) / 0.65), e2 = ease.outCubic(p2);
    if (p2 > 0) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.78)'; ctx.shadowBlur = 8;
      spacedText(ctx, '星海无垠 · 一跃千里', 480, 222 + (1 - e2) * 6, '600 22px ' + SERIF_TEXT, '#FFE9BC', 7, 'center', e2);
      ctx.restore();
      drawRule(480, 222 + (1 - e2) * 6, 140, 76 * e2, e2 * 0.8);
    }
    // CTA 按钮（呼吸发光）
    var p3 = sat((t - (T.finale + 1.15)) / 0.55), e3 = ease.outBack(p3, 1.3);
    if (p3 > 0) {
      var bw = 312, bh = 50, bx = 480 - bw / 2, by = 262 + (1 - e3) * 10;
      var breath = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3.2));
      ctx.save(); ctx.globalAlpha = sat(p3 * 2);
      ctx.shadowColor = 'rgba(255,200,90,' + (0.72 * breath) + ')'; ctx.shadowBlur = 24;
      var bg = ctx.createLinearGradient(0, by, 0, by + bh);
      bg.addColorStop(0, 'rgba(92,64,20,.94)'); bg.addColorStop(0.5, 'rgba(60,40,14,.94)'); bg.addColorStop(1, 'rgba(38,26,10,.94)');
      ctx.fillStyle = bg; rr(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,214,96,' + (0.62 + 0.38 * breath) + ')'; ctx.lineWidth = 1.8;
      rr(ctx, bx, by, bw, bh, bh / 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,246,214,.22)'; ctx.lineWidth = 1;
      rr(ctx, bx + 3.5, by + 3.5, bw - 7, bh - 7, (bh - 7) / 2); ctx.stroke();
      spacedText(ctx, '点击任意处 · 开始拾星', 480, by + bh / 2 + 1, '600 19px ' + SERIF_TEXT, 'rgba(255,242,206,' + (0.8 + 0.2 * breath) + ')', 4, 'center', 1);
      ctx.restore();
    }
    // 信息条（半透明胶囊）
    var p4 = sat((t - (T.finale + 1.55)) / 0.6);
    if (p4 > 0) {
      var infoTxt = '46 关  ·  6 大玩法  ·  7 位跃迁者  ·  星刃冲刺 / 护盾 / 连击';
      ctx.save(); ctx.globalAlpha = p4;
      ctx.font = '500 14.5px ' + FONT;
      var ich = Array.from(infoTxt), itw = -1.5;
      for (var ci = 0; ci < ich.length; ci++) itw += ctx.measureText(ich[ci]).width + 1.5;
      ctx.fillStyle = 'rgba(5,8,20,.58)';
      rr(ctx, 480 - itw / 2 - 18, 343 - 15, itw + 36, 30, 15); ctx.fill();
      ctx.strokeStyle = 'rgba(184,200,255,.24)'; ctx.lineWidth = 1;
      rr(ctx, 480 - itw / 2 - 18, 343 - 15, itw + 36, 30, 15); ctx.stroke();
      ctx.restore();
      ctx.save(); ctx.globalAlpha = p4 * 0.96;
      spacedText(ctx, infoTxt, 480, 343, '500 14.5px ' + FONT, '#E6EDFF', 1.5, 'center', p4 * 0.96);
      ctx.restore();
    }
    for (var si = 0; si < SPARKS.length; si += 2) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp * 1.15) % 380 + 380) % 380 + 30;
      if (yy > 370) continue;
      ctx.globalAlpha = inA * (0.12 + 0.36 * (0.5 + 0.5 * Math.sin(s.ph + t * 2.1)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, s.x + Math.sin(t * 0.55 + s.ph) * s.drift, yy, s.r * 1.5, t * 0.36 + s.ph); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawVignette(1);
    var fo = sat((t - (T.end - 0.34)) / 0.34);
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
    renderGL(t);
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
    ctx.restore();
  }

  function loop(now) {
    if (state !== 'play') return;
    var raw = now - lastNow; lastNow = now;
    if (raw < 0) raw = 0;
    var dt = raw / 1000;
    if (dt > 0.2) dt = 0.2;               // 后台切回/极端卡顿不拖慢整条时间轴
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
    if (tt >= T.finale + 0.55) startBootOnce();
    try { renderFrame(tt); } catch (e) { /* 影片绘制异常不能卡死进程 */ console.error('[SkyIntro]', e); }
    try { audio.tick(tt); } catch (e) { }
    updateSoundUI();
    if (tt >= T.end) { finish(); return; }
    raf = requestAnimationFrame(loop);
  }

  function startPlay() {
    buildDom();
    initGL();
    layout();
    updateSoundUI();
    window.addEventListener('resize', function () { if (state === 'play') layout(); }, { passive: true });
    window.addEventListener('orientationchange', function () { setTimeout(function () { if (state === 'play') layout(); }, 160); });
    // 标题字体（内嵌 Noto Serif SC 子集，异步就绪；未就绪时回退系统宋体族）
    loadTitleFonts();
    // 预载 7 张角色立绘（约 150KB × 7，本地文件很快）
    var loaded = 0;
    CHARS.forEach(function (c, i) {
      var im = new Image();
      im.onload = function () {
        IMG[i] = im; loaded++;
        if (glOK && G3.chars && G3.chars[i] && !G3.chars[i].tex) {
          if (IS_FILE || glTexBroken) {
            // file:// 直接打开：浏览器禁止 WebGL 上传本地图片（texSubImage2D SecurityError），角色改由 2D 叠加层绘制
            G3.chars[i].use2D = true;
          } else {
            try {
              var tx = new THREE.Texture(im);
              if ('encoding' in tx && THREE.sRGBEncoding) tx.encoding = THREE.sRGBEncoding;
              tx.anisotropy = 4; tx.needsUpdate = true;
              G3.chars[i].mesh.material.map = tx; G3.chars[i].mesh.material.needsUpdate = true; G3.chars[i].tex = tx;
            } catch (e) { G3.chars[i].use2D = true; }
          }
        }
        if (loaded === CHARS.length) imgsOk = true;
      };
      im.onerror = function () { loaded++; };
      im.src = c.img;
      IMG[i] = im;
    });
    // 输入（window 捕获阶段）：播放期间吞掉点击/按键，避免手机端点击跳过时顺带触发全屏/按钮；
    // 并借首次手势解锁 WebAudio 上下文
    var onPointer = function (e) {
      if (state !== 'play') return;
      if (e.target && e.target.closest && e.target.closest('.si-sound')) { audio.unlock(); return; }
      audio.unlock();
      e.preventDefault(); e.stopPropagation();
      skip();
    };
    var onKey = function (e) {
      if (state !== 'play') return;
      audio.unlock();
      if (e.code === 'KeyM') { audio.press(); updateSoundUI(); return; }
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
    try { audio.stop(); } catch (e) { }
    disposeGL();                              // 释放影片 WebGL 上下文/显存，交给主游戏
    if (skipBtn) skipBtn.style.display = 'none';
    if (soundBtn) soundBtn.style.display = 'none';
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
    fontReady: function () { return titleFontReady; },
    // 诊断（验收/测试用）：3D 舞台状态、角色贴图/2D 补位数量、当前可见角色数
    diag: function () {
      var n2 = 0, n3 = 0, on = 0;
      if (G3.chars) for (var i = 0; i < G3.chars.length; i++) {
        var C = G3.chars[i];
        if (C.on) { on++; if (C.use2D) n2++; else if (C.tex) n3++; }
      }
      return { gl: glOK, texBroken: glTexBroken, isFile: IS_FILE, chars2D: n2, chars3D: n3, charsOn: on, font: titleFontReady };
    },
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
      disposeGL();
      if (root && root.parentNode) root.parentNode.removeChild(root);
      root = null;
    },
    duration: T.end,
    audio: function () { return audio.state(); },
    pressSound: function () { audio.press(); updateSoundUI(); },
    shot: function (t) { t = t === undefined ? tt : t; return t < T.title ? 'tunnel' : t < T.cast ? 'title' : t < T.modes ? 'cast' : t < T.finale ? 'modes' : 'finale'; },
    bindBoot: function (cb) {
      if (state === 'done' || state === 'idle' || bootStarted) { try { cb(); } catch (e) { console.error('[SkyIntro] boot cb', e); } return; }
      bootCb = cb;                             // 影片还在播：等定版/跳过时调用
    }
  };

  // 立刻开播（intro.js 紧跟在 #stage 之后执行，body 已存在）
  if (document.body) startPlay();
  else document.addEventListener('DOMContentLoaded', startPlay, { once: true });
})();
