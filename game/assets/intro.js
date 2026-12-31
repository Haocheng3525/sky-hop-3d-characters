/* 拾星跃迁 · 开机影片 v2.5（v1.9 新增；v2.0 升级 3D+2D 混合 + 原创配乐 + 19.8s；v2.2 保留开场隧道，其余镜头全部重做；v2.5 七位沿大圈单向轮转，换人上一任向左移一格到后方）
 * 镜头：S0 星跃隧道（保留）→ S1 跃迁抵达（冲出星门 / 行星地平线升起，不再有大标题镜头）→
 *       S2 七位跃迁者·追光点名（7 位沿大圈 7 等分席位单向轮转，每 0.70s 转 1 格，前一位向左移一格到后方；台前聚光、正后方无席位留空档；全员 100% 不透明，底部大字衬线名牌）→
 *       S3 六大玩法·全息卡牌轮播（3D 圆环卡牌，卡面 Canvas 绘制，主题图标 + 序号 + 徽章 + 动词）→
 *       S4 定版（V 形七人群像站在行星晨昏线 + 星雨 + 烫金落款 / CTA）。
 * 字体：内嵌 Noto Serif SC 子集（OFL，assets/intro-fonts.js）：SkyTitle（900 标题四字）/ SkyDisplay（900 大字号）/ SkySerif（600 正文）。
 * 兼容：角色立绘一律不走 WebGL 贴图，统一由 2D 叠加层按 3D 投影位置绘制（file:// 本地打开、移动端 GPU 贴图上传失败、
 *       慢网图片晚到等环境下人物仍 100% 显示，且不透明）。
 * 音乐：WebAudio 实时合成的 D 大调原创主题曲（80BPM 前段 → 100BPM 卡牌段 → 定版全奏），含铺底 pad、拨弦/钟琴旋律、
 *       贝斯、鼓组、混响与压缩；右下角「♪」按钮可开/关（也支持 M 键）。
 * 节奏（秒）：S0 隧道 0–3.0 / S1 抵达 3.0–6.0 / S2 追光点名 6.0–12.0 / S3 卡牌轮播 12.0–16.8 / S4 定版 16.8–19.8。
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
  var SERIF_DISPLAY = '"SkyDisplay","Noto Serif SC","Noto Serif CJK SC","Source Han Serif SC","Songti SC","STZhongsong","STSong","SimSun",serif';
  var SERIF_TEXT = '"SkySerif","Noto Serif SC","Noto Serif CJK SC","Source Han Serif SC","Songti SC","STZhongsong","STSong","SimSun",serif';
  var titleFontReady = false, displayFontReady = false, titleFontsAsked = false;
  var IS_FILE = (typeof location !== 'undefined' && location.protocol === 'file:');
  function loadTitleFonts() {
    if (titleFontsAsked) return; titleFontsAsked = true;
    try {
      if (!window.FontFace || !document.fonts || !window.__SKY_INTRO_FONTS) return;
      var d = window.__SKY_INTRO_FONTS;
      var f1 = new FontFace('SkyTitle', 'url(' + d.title + ') format("woff2")', { weight: '900', style: 'normal' });
      document.fonts.add(f1);
      f1.load().then(function () { titleFontReady = true; }).catch(function () { });
      if (d.display) {
        var f3 = new FontFace('SkyDisplay', 'url(' + d.display + ') format("woff2")', { weight: '900', style: 'normal' });
        document.fonts.add(f3);
        f3.load().then(function () { displayFontReady = true; }).catch(function () { });
      }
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

  // ---- v2.2 七位跃迁者舞台：弧线站位 + 追光点名（聚焦者迈向台前，其余压暗） ----
  function buildCastGL() {
    G3.cast = new THREE.Group(); scene3.add(G3.cast);
    G3.chars = [];
    var geo = new THREE.PlaneGeometry(1.56, 1.95);
    for (var i = 0; i < CHARS.length; i++) {
      var col = CHARS[i].color, ci = hex(col);
      var mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, alphaTest: 0.02, fog: false });
      var mesh = new THREE.Mesh(geo, mat); mesh.visible = false; G3.cast.add(mesh);
      var gs = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(rgba(col, 0.85), rgba(col, 0.22)), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      gs.scale.set(2.1, 1.2, 1); gs.visible = false; gs.renderOrder = -2; G3.cast.add(gs);
      // 落位光环（细圆环 + 中心柔光盘），替代实体圆台
      var ped = new THREE.Group(); ped.renderOrder = -4;
      var pring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.015, 6, 56), new THREE.MeshBasicMaterial({ color: ci, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      pring.rotation.x = Math.PI / 2; pring.renderOrder = -3;
      var pring2 = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.008, 6, 56), new THREE.MeshBasicMaterial({ color: ci, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
      pring2.rotation.x = Math.PI / 2; pring2.renderOrder = -3;
      var pdisk = new THREE.Mesh(new THREE.CircleGeometry(0.62, 40), new THREE.MeshBasicMaterial({ color: ci, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
      pdisk.rotation.x = -Math.PI / 2; pdisk.position.y = -0.01; pdisk.renderOrder = -4;
      ped.add(pdisk); ped.add(pring); ped.add(pring2); ped.visible = false; G3.cast.add(ped);
      // 追光柱（billboard 面片）
      var beam = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 8.2), new THREE.MeshBasicMaterial({ map: beamTexture(), color: ci, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      beam.visible = false; beam.renderOrder = -3; G3.cast.add(beam);
      G3.chars.push({ idx: i, mesh: mesh, glow: gs, ped: ped, pedRim: pring, pedOuter: pring2, beam: beam, tex: null, use2D: false, on: false, sc: 1, pop: 0, tilt: 0, alpha: 1, feet: { x: 0, y: -1, z: 0 } });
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

  // ---- v2.2 六大玩法：3D 全息卡牌轮播（六张卡围成圆环，逐张转到台前） ----
  function buildModesGL() {
    G3.modeRing = new THREE.Group(); scene3.add(G3.modeRing);
    G3.modeRing.position.set(1.78, -0.06, 0);
    G3.modeCards = [];
    var RR = 3.3, CW = 1.92, CH = 2.68;
    for (var i = 0; i < MODES.length; i++) {
      var ang = -i * Math.PI / 3;
      var mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false });
      var mesh = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), mat);
      mesh.position.set(Math.sin(ang) * RR, 0, Math.cos(ang) * RR);
      mesh.rotation.y = ang; mesh.visible = false; G3.modeRing.add(mesh);
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(rgba(MODES[i].color, 0.6), rgba(MODES[i].color, 0.16)), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      glow.position.set(mesh.position.x * 0.74, 0.02, mesh.position.z * 0.74); glow.scale.set(3.9, 4.7, 1); glow.visible = false; G3.modeRing.add(glow);
      G3.modeCards.push({ mesh: mesh, glow: glow, tex: null, fontK: -1 });
    }
    G3.modeBase = new THREE.Mesh(new THREE.TorusGeometry(RR + 0.15, 0.018, 6, 128), new THREE.MeshBasicMaterial({ color: 0xa9beff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    G3.modeBase.rotation.x = Math.PI / 2; G3.modeBase.position.y = -1.68; G3.modeBase.visible = false; G3.modeRing.add(G3.modeBase);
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
      buildStarsGL(); buildNebulaGL(); buildWarpGL(); buildTitleGL(); buildCastGL(); buildModesGL();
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

  // ---- v2.5 追光点名：7 位沿大圈单向轮转（每 0.70s 转一格），前一位自动向左移一格到后方，正后方留空档 ----
  var CAST_ORDER = [3, 2, 4, 1, 5, 0, 6];
  var CAST_DRAW = [0, 6, 1, 5, 2, 4, 3];    // 绘制顺序：远的先画，中间的压在上面
  var CAST_F0 = 0.32, CAST_FD = 0.70;
  var CAST_STEP_A = Math.PI * 2 / 7;
  function castFocusInfo(t) {
    var lt = t - T.cast;
    var fi = (lt - CAST_F0) / CAST_FD;
    var k = fi >= 0 ? Math.min(CAST_ORDER.length - 1, Math.floor(fi)) : -1;
    // 最后一位保持聚光直到 S2 结束（loc 钳在 0.82，避免末尾淡出留空屏）
    return { lt: lt, k: k, loc: k >= 0 ? Math.min(fi - k, 0.82) : 0, allOn: false };
  }
  function castFocusW(t, i) {
    var w = CAST_ORDER.indexOf(i);
    if (w < 0) return 0;
    var fw = t - (T.cast + CAST_F0 + w * CAST_FD);
    if (fw <= 0) return 0;
    return ease.outCubic(sat(fw / 0.16));
  }
  // 大圈连续转过的格数（0→6）：每 0.70s 的最后 0.18 段（≈0.13s）平滑转 1 格，恰好在下一位名牌亮起就位
  function carouselStep(t) {
    var fi = Math.max(0, (t - T.cast - CAST_F0) / CAST_FD);
    if (fi >= CAST_ORDER.length - 1) return CAST_ORDER.length - 1;
    var step = Math.floor(fi);
    return step + ease.inOutCubic(sat((fi - step - 0.82) / 0.18));
  }
  // 7 个等分席位：ang=(w-s)*2π/7；换人时 s+1，上一任 ang→-2π/7（向左移一格、落到新主角后方）
  // 奇数等分使 180° 正后方永远没有席位，自然留出空档
  function castSlot(i, t, s) {
    var w = CAST_ORDER.indexOf(i);
    var ang = (w - s) * CAST_STEP_A;
    var fk = ease.outCubic(sat((Math.cos(ang) - 0.62) / 0.38));
    return { x: Math.sin(ang) * 3.5, z: Math.cos(ang) * 2.35, ang: ang, fk: fk };
  }

  function updateCastGL(t, isFinale) {
    var baseY = isFinale ? -3.25 : -0.92;
    var camQ = camera3.quaternion;
    var s = isFinale ? 0 : carouselStep(t);
    // 舞台地面与星环
    G3.stageFloor.position.set(0, baseY - 0.02, 0);
    G3.stageFloor.visible = !isFinale;
    G3.stageFloor.material.opacity = 0.95;
    G3.castRing.position.y = baseY - 0.03;
    G3.castRing.rotation.y = t * 0.16;
    var rs = isFinale ? sat((t - T.finale) / 1.0) : sat((t - T.cast) / 1.0);
    G3.castRing.scale.setScalar(isFinale ? 0.74 : (0.62 + 0.34 * ease.outCubic(rs)));
    G3.castRing.children[0].material.opacity = (isFinale ? 0.24 : 0.36) * rs;
    G3.castRing.children[1].material.opacity = (isFinale ? 0.18 : 0.26) * rs;
    G3.castRing.children[2].material.opacity = (isFinale ? 0.13 : 0.2) * rs;
    for (var d = 0; d < CAST_DRAW.length; d++) {
      var i = CAST_DRAW[d], C = G3.chars[i], dd = Math.abs(i - 3);
      var slotX, slotZ, delay, dur, scK;
      if (isFinale) {
        // V 形站位：中间（i=3）最靠前，两翼逐级后退外展
        slotX = i === 3 ? 0 : (i < 3 ? -1 : 1) * (1.22 * dd + 0.2);
        slotZ = i === 3 ? 0.55 : -0.26 * dd - 0.05;
        delay = T.finale + 0.18 + dd * 0.12 + (i < 3 ? 0.04 : 0);
        dur = 0.72;
        scK = i === 3 ? 1.18 : 1.08;
      } else {
        // 大圈 7 等分席位：换人时整圈单向转 1 格，上一任自动向左移一格到新主角后方
        var O = castSlot(i, t, s);
        slotX = O.x; slotZ = O.z;
        delay = T.cast + 0.06 + CAST_ORDER.indexOf(i) * 0.07;
        dur = 0.5;
        scK = 0.70 + 0.05 * Math.cos(O.ang);
      }
      var m = C.mesh, gs = C.glow, ped = C.ped, bm = C.beam;
      // v2.2b：七位角色一律不上传 WebGL 贴图，由 2D 叠加层按 3D 投影位置绘制（相机朝向的平面在 3D/2D 下观感一致），
      // 彻底消除 file:// 本地打开、移动端 GPU 贴图上传失败、慢网图片晚到等情况下「人物不显示」的问题
      C.use2D = true;
      m.visible = false;
      var pi = sat((t - delay) / dur);
      if (pi <= 0) { C.on = false; C.pop = 0; gs.visible = false; ped.visible = false; bm.visible = false; continue; }
      var e = ease.outCubic(pi);
      var pop = sat(pi * 2.4);
      var fk = isFinale ? 0 : castSlot(i, t, s).fk;
      // 大圈轮转本身把主角带到正前方（ang≈0, x=0, z=+2.35）；不再单独走位
      var x = slotX, z = slotZ;
      var bob = Math.sin(t * 1.7 + i * 0.9) * 0.035;
      var sc = lerp(scK, 1.08, fk) * (0.66 + 0.34 * e);
      if (isFinale) sc *= 1 + 0.035 * Math.sin(sat((pi - 0.7) / 0.3) * Math.PI);
      var y = baseY + 0.03 + bob + (1 - e) * (isFinale ? 0.42 : 0.14) + 1.95 * sc / 2;
      m.position.set(x, y, z);
      m.quaternion.copy(camQ);
      C.tilt = (1 - e) * (i < 3 ? -0.08 : 0.08);
      m.rotateZ(C.tilt);
      m.scale.set(sc, sc, 1);
      // 七位一律 100% 不透明，靠台前位置 / 尺寸 / 追光柱区分主次（不再有半透明压暗）
      C.alpha = pop;
      m.material.opacity = C.alpha;
      C.on = true; C.sc = sc; C.pop = C.alpha; C.y = y; C.x = x; C.z = z;
      gs.position.set(x, baseY + 0.07, z + 0.04);
      gs.material.opacity = C.alpha * (0.12 + 0.5 * fk) * (1 + 0.08 * Math.sin(t * 2.2 + i));
      gs.scale.set((1.7 + 0.65 * fk) * sc, (0.95 + 0.35 * fk) * sc, 1);
      gs.visible = true;
      ped.visible = !isFinale;
      ped.position.set(x, baseY - 0.01, z);
      var ps = 0.78 + 0.22 * ease.outBack(sat((t - (delay - 0.1)) / 0.5), 1.4) + 0.18 * fk;
      ped.scale.set(ps, 1, ps);
      C.pedRim.material.opacity = 0.2 + 0.65 * fk + 0.08 * Math.sin(t * 2.4 + i * 1.3);
      C.pedOuter.material.opacity = 0.1 + 0.42 * fk;
      ped.children[0].material.opacity = (0.04 + 0.14 * fk) * C.alpha;
      bm.visible = !isFinale;
      bm.position.set(x, baseY + 0.03 + 4.1, z - 0.06);
      bm.quaternion.copy(camQ);
      bm.material.opacity = C.alpha * (0.02 + 0.42 * fk) * (1 + 0.06 * Math.sin(t * 1.6 + i));
      bm.scale.set(sc * (0.85 + 0.32 * fk), 1, 1);
      C.feet.x = x; C.feet.y = baseY + 0.03; C.feet.z = z + 0.1;
    }
    for (var k = 0; k < G3.crystals.length; k++) {
      var c = G3.crystals[k], u = c.userData;
      var a = u.ang + t * 0.12 * u.sp;
      c.position.set(Math.cos(a) * u.rad, (isFinale ? u.y0 - 1.5 : u.y0) + Math.sin(t * u.sp + u.ph) * 0.42, -1.4 - Math.sin(a) * 1.4);
      c.rotation.y = t * 0.6 * u.sp; c.rotation.x = t * 0.4;
      c.material.opacity = isFinale ? 0.2 : 0.26 + 0.26 * (0.5 + 0.5 * Math.sin(t * 1.7 + u.ph));
    }
  }

  // ---- v2.2 玩法卡牌：560×784 卡面（Canvas 绘制，同时给 3D 贴图与 2D 回退复用） ----
  var _cardCv = [], _cardFontK = -1;
  function cardFontKey() { return (titleFontReady ? 1 : 0) + (displayFontReady ? 2 : 0); }
  function modeCardCanvas(k) {
    if (_cardFontK !== cardFontKey()) { _cardCv = []; _cardFontK = cardFontKey(); }
    if (_cardCv[k]) return _cardCv[k];
    var CW = 560, CH = 784;
    var cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
    var c = cv.getContext('2d');
    var M = MODES[k], col = M.color;
    // 卡面底：深空渐变 + 主题色泛光
    c.save();
    rr(c, 10, 10, CW - 20, CH - 20, 40); c.clip();
    var bg = c.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, '#0d1634'); bg.addColorStop(0.45, '#070b1c'); bg.addColorStop(1, '#04060e');
    c.fillStyle = bg; c.fillRect(0, 0, CW, CH);
    var rg = c.createRadialGradient(CW / 2, 260, 16, CW / 2, 260, 430);
    rg.addColorStop(0, rgba(col, 0.26)); rg.addColorStop(0.5, rgba(col, 0.075)); rg.addColorStop(1, rgba(col, 0));
    c.fillStyle = rg; c.fillRect(0, 0, CW, CH);
    c.save(); c.globalAlpha = 0.055; c.fillStyle = col;
    c.beginPath(); c.moveTo(-70, 0); c.lineTo(110, 0); c.lineTo(-30, CH); c.lineTo(-210, CH); c.closePath(); c.fill(); c.restore();
    var rnd = mulberry32(7000 + k * 97);
    for (var i = 0; i < 48; i++) {
      c.globalAlpha = 0.12 + rnd() * 0.5; c.fillStyle = rnd() < 0.35 ? '#FFE2A0' : '#BFD0FF';
      c.beginPath(); c.arc(rnd() * CW, rnd() * CH, 0.8 + rnd() * 1.9, 0, 6.2832); c.fill();
    }
    c.globalAlpha = 1;
    // 全息细网格
    c.strokeStyle = 'rgba(160,190,255,.055)'; c.lineWidth = 1;
    for (var gy = 0; gy < CH; gy += 26) { c.beginPath(); c.moveTo(0, gy + 0.5); c.lineTo(CW, gy + 0.5); c.stroke(); }
    // 上下缘压暗，突出中部
    var vg = c.createLinearGradient(0, 0, 0, CH);
    vg.addColorStop(0, 'rgba(3,5,12,.5)'); vg.addColorStop(0.22, 'rgba(3,5,12,0)'); vg.addColorStop(0.8, 'rgba(3,5,12,0)'); vg.addColorStop(1, 'rgba(3,5,12,.58)');
    c.fillStyle = vg; c.fillRect(0, 0, CW, CH);
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1.5; rr(c, 30, 30, CW - 60, CH - 60, 28); c.stroke();
    c.restore();
    // 外描边 + 内金线
    c.save(); c.shadowColor = rgba(col, 0.85); c.shadowBlur = 26;
    c.strokeStyle = rgba(col, 0.88); c.lineWidth = 4; rr(c, 10, 10, CW - 20, CH - 20, 40); c.stroke(); c.restore();
    c.strokeStyle = 'rgba(255,226,170,.3)'; c.lineWidth = 1.4; rr(c, 19, 19, CW - 38, CH - 38, 33); c.stroke();
    // 四角金色角标
    c.strokeStyle = 'rgba(255,228,170,.85)'; c.lineWidth = 3; c.lineCap = 'round';
    var cn = [[36, 36, 1, 1], [CW - 36, 36, -1, 1], [36, CH - 36, 1, -1], [CW - 36, CH - 36, -1, -1]];
    for (i = 0; i < 4; i++) {
      var q = cn[i];
      c.beginPath(); c.moveTo(q[0] + 24 * q[2], q[1]); c.lineTo(q[0], q[1]); c.lineTo(q[0], q[1] + 24 * q[3]); c.stroke();
    }
    // 顶部暗衬（承托序号与徽章）
    var hb = c.createLinearGradient(0, 12, 0, 262);
    hb.addColorStop(0, 'rgba(3,5,12,.52)'); hb.addColorStop(0.7, 'rgba(3,5,12,.2)'); hb.addColorStop(1, 'rgba(3,5,12,0)');
    c.fillStyle = hb; c.fillRect(12, 12, CW - 24, 250);
    // 序号 01..06（左上）
    c.save(); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.font = '900 112px ' + SERIF_DISPLAY;
    c.fillStyle = rgba(col, 0.16); c.fillText('0' + (k + 1), 46, 152);
    c.strokeStyle = rgba(col, 0.95); c.lineWidth = 3.2; c.strokeText('0' + (k + 1), 46, 152);
    c.restore();
    // 徽章胶囊（右上）
    c.save(); c.font = '900 30px ' + SERIF_DISPLAY; c.textAlign = 'center'; c.textBaseline = 'middle';
    var bw = c.measureText(M.badge).width + 48, bx = CW - 50 - bw, by = 62;
    c.shadowColor = rgba(col, 0.7); c.shadowBlur = 16;
    c.fillStyle = col; rr(c, bx, by, bw, 50, 25); c.fill(); c.shadowBlur = 0;
    var hg = c.createLinearGradient(0, by, 0, by + 50);
    hg.addColorStop(0, 'rgba(255,255,255,.35)'); hg.addColorStop(0.5, 'rgba(255,255,255,0)');
    c.fillStyle = hg; rr(c, bx + 2, by + 2, bw - 4, 46, 23); c.fill();
    c.fillStyle = '#0a0d1c'; c.fillText(M.badge, bx + bw / 2, by + 26);
    c.restore();
    // 主题图标
    modeIcon(c, k, CW / 2, 334, 150, col);
    // 文字区底衬：自中段向下渐深的暗渐变，保证玩法名/动词在亮雾上仍清晰
    var tb = c.createLinearGradient(0, 430, 0, 704);
    tb.addColorStop(0, 'rgba(3,5,12,0)'); tb.addColorStop(0.32, 'rgba(3,5,12,.46)'); tb.addColorStop(1, 'rgba(3,5,12,.62)');
    c.fillStyle = tb; c.fillRect(12, 430, CW - 24, 276);
    // 玩法名
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 92px ' + SERIF_DISPLAY;
    c.shadowColor = rgba(col, 0.85); c.shadowBlur = 26;
    var ng = c.createLinearGradient(0, 512, 0, 606);
    ng.addColorStop(0, '#FFFFFF'); ng.addColorStop(0.55, '#FFF3D8'); ng.addColorStop(1, '#EBCB90');
    c.lineWidth = 7; c.strokeStyle = 'rgba(4,7,18,.6)'; c.lineJoin = 'round';
    c.strokeText(M.name, CW / 2, 560);
    c.fillStyle = ng;
    c.fillText(M.name, CW / 2, 560);
    c.shadowBlur = 0;
    // 角色色下划线
    var ug = c.createLinearGradient(CW / 2 - 130, 0, CW / 2 + 130, 0);
    ug.addColorStop(0, rgba(col, 0)); ug.addColorStop(0.5, rgba(col, 0.95)); ug.addColorStop(1, rgba(col, 0));
    c.fillStyle = ug; c.fillRect(CW / 2 - 130, 612, 260, 3.4);
    // 玩法动词
    c.font = '600 27px ' + SERIF_TEXT;
    c.fillStyle = '#DCE5FF';
    c.fillText(M.verb, CW / 2, 660);
    // 卡内进度条（6 格）
    for (i = 0; i < 6; i++) {
      var on = i === k, tw2 = on ? 44 : 22, tx = CW / 2 + (i - 2.5) * 54 - tw2 / 2, ty = 734;
      c.fillStyle = on ? col : 'rgba(205,216,255,.26)';
      rr(c, tx, ty, tw2, 6, 3); c.fill();
    }
    c.restore();
    _cardCv[k] = cv;
    return cv;
  }

  // 六枚主题图标（纯矢量路径，随卡面缩放）
  function modeIcon(c, k, cx, cy, s, col) {
    c.save(); c.translate(cx, cy); c.scale(s / 100, s / 100);
    c.lineCap = 'round'; c.lineJoin = 'round';
    // 底盘：旋转 45° 的菱形徽章 + 糖色描边
    c.save(); c.rotate(Math.PI / 4);
    var g0 = c.createLinearGradient(-64, -64, 64, 64);
    g0.addColorStop(0, rgba(col, 0.34)); g0.addColorStop(1, rgba(col, 0.06));
    c.fillStyle = g0; rr(c, -64, -64, 128, 128, 24); c.fill();
    c.strokeStyle = rgba(col, 0.92); c.lineWidth = 5;
    c.shadowColor = rgba(col, 0.9); c.shadowBlur = 20;
    rr(c, -64, -64, 128, 128, 24); c.stroke(); c.shadowBlur = 0;
    c.restore();
    c.strokeStyle = '#FFF7E6'; c.fillStyle = '#FFF7E6'; c.lineWidth = 6.5;
    if (k === 0) {
      // 星轨闯关：星旗 + 弧形星轨
      c.beginPath(); c.moveTo(8, 42); c.lineTo(8, -42); c.stroke();
      c.fillStyle = col;
      c.beginPath(); c.moveTo(8, -40); c.lineTo(48, -26); c.lineTo(8, -10); c.closePath(); c.fill();
      c.lineWidth = 4; c.strokeStyle = '#FFF7E6'; c.stroke();
      c.fillStyle = '#FFF7E6'; starPath(c, -30, -2, 15, 6.4, 5, -Math.PI / 2); c.fill();
      c.lineWidth = 4.5; c.setLineDash([8, 9]);
      c.beginPath(); c.moveTo(-46, 44); c.quadraticCurveTo(-44, 20, -30, 16); c.quadraticCurveTo(-8, 14, 4, 42); c.stroke();
      c.setLineDash([]);
    } else if (k === 1) {
      // 限时竞速：秒表 + 速度线
      c.beginPath(); c.arc(6, 6, 35, 0, 6.2832); c.lineWidth = 7; c.stroke();
      c.beginPath(); c.moveTo(-8, -40); c.lineTo(20, -40); c.lineWidth = 10; c.stroke();
      c.beginPath(); c.moveTo(6, -40); c.lineTo(6, -30); c.lineWidth = 7; c.stroke();
      c.save(); c.translate(32, -26); c.rotate(Math.PI / 4); c.fillStyle = col; rr(c, -9, -9, 18, 18, 5); c.fill(); c.restore();
      c.beginPath(); c.moveTo(6, 6); c.lineTo(6, -18); c.lineWidth = 7; c.stroke();
      c.beginPath(); c.moveTo(6, 6); c.lineTo(25, 16); c.lineWidth = 7; c.stroke();
      c.fillStyle = '#FFF7E6'; c.beginPath(); c.arc(6, 6, 6, 0, 6.2832); c.fill();
      c.globalAlpha = 0.8; c.lineWidth = 5.5;
      c.beginPath(); c.moveTo(-54, -18); c.lineTo(-38, -18); c.moveTo(-60, 4); c.lineTo(-40, 4); c.moveTo(-52, 26); c.lineTo(-36, 26); c.stroke();
      c.globalAlpha = 1;
    } else if (k === 2) {
      // 星蚀逃生：吞噬日食 + 逃逸箭矢
      c.beginPath(); c.arc(-14, -8, 28, 0, 6.2832); c.fillStyle = '#0a0d1c'; c.fill(); c.strokeStyle = col; c.lineWidth = 7; c.stroke();
      c.beginPath(); c.arc(-14, -8, 40, 0.62, 3.9); c.strokeStyle = '#FFF7E6'; c.lineWidth = 5; c.stroke();
      c.lineWidth = 7; c.strokeStyle = '#FFF7E6';
      c.beginPath(); c.moveTo(-14, 40); c.lineTo(40, 18); c.stroke();
      c.beginPath(); c.moveTo(44, 17); c.lineTo(26, 10); c.moveTo(44, 17); c.lineTo(31, 32); c.stroke();
      c.fillStyle = col; starPath(c, 32, -30, 12, 5.2, 5, 0.4); c.fill();
    } else if (k === 3) {
      // 怪兽清剿：尖角怪头 + 劈砍弧
      c.beginPath();
      c.moveTo(-38, -8); c.lineTo(-30, -44); c.lineTo(-12, -20);
      c.lineTo(12, -20); c.lineTo(30, -46); c.lineTo(40, -8);
      c.quadraticCurveTo(46, 28, 2, 42); c.quadraticCurveTo(-42, 28, -38, -8); c.closePath();
      c.fillStyle = col; c.fill(); c.lineWidth = 6; c.strokeStyle = '#FFF7E6'; c.stroke();
      c.fillStyle = '#0a0d1c';
      c.beginPath(); c.moveTo(-26, -2); c.lineTo(-6, 8); c.lineTo(-24, 15); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(28, -2); c.lineTo(8, 8); c.lineTo(26, 15); c.closePath(); c.fill();
      c.fillStyle = '#FFF7E6';
      c.beginPath(); c.moveTo(-12, 24); c.lineTo(-4, 24); c.lineTo(-6, 34); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(10, 24); c.lineTo(4, 24); c.lineTo(6, 34); c.closePath(); c.fill();
      c.strokeStyle = '#FFF7E6'; c.lineWidth = 5; c.setLineDash([11, 10]);
      c.beginPath(); c.arc(0, 2, 60, -1.95, -0.5); c.stroke(); c.setLineDash([]);
    } else if (k === 4) {
      // 符文解谜：三枚符文菱形（上方点亮）
      function rune(x, y, lit) {
        c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
        if (lit) { c.shadowColor = col; c.shadowBlur = 24; c.fillStyle = col; } else { c.fillStyle = rgba(col, 0.16); }
        rr(c, -16, -16, 32, 32, 6); c.fill(); c.shadowBlur = 0;
        c.strokeStyle = '#FFF7E6'; c.lineWidth = 5; rr(c, -16, -16, 32, 32, 6); c.stroke();
        c.rotate(-Math.PI / 4);
        c.strokeStyle = lit ? '#0a0d1c' : '#FFF7E6'; c.lineWidth = 4.5;
        c.beginPath(); c.moveTo(-5, -7); c.lineTo(5, 0); c.lineTo(-5, 7); c.stroke();
        c.restore();
      }
      c.strokeStyle = 'rgba(255,247,230,.45)'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, -22); c.lineTo(-32, 28); c.moveTo(0, -22); c.lineTo(32, 28); c.moveTo(-32, 28); c.lineTo(32, 28); c.stroke();
      rune(0, -30, true); rune(-34, 28, false); rune(34, 28, false);
      c.strokeStyle = col; c.lineWidth = 4;
      for (var mi = 0; mi < 8; mi++) {
        var ra = mi * Math.PI / 4 + 0.2;
        c.beginPath(); c.moveTo(Math.cos(ra) * 25, -30 + Math.sin(ra) * 25); c.lineTo(Math.cos(ra) * 36, -30 + Math.sin(ra) * 36); c.stroke();
      }
    } else {
      // 星核坚守：核心 + 双层护环 + 被弹开的来袭箭矢
      c.save(); c.shadowColor = col; c.shadowBlur = 28; c.fillStyle = col;
      c.beginPath(); c.arc(0, 0, 17, 0, 6.2832); c.fill(); c.restore();
      c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(0, 0, 7, 0, 6.2832); c.fill();
      c.strokeStyle = rgba(col, 0.95); c.lineWidth = 6.5; c.beginPath(); c.arc(0, 0, 35, 0, 6.2832); c.stroke();
      c.strokeStyle = 'rgba(255,247,230,.7)'; c.lineWidth = 4; c.setLineDash([13, 10]);
      c.beginPath(); c.arc(0, 0, 51, 0, 6.2832); c.stroke(); c.setLineDash([]);
      c.strokeStyle = '#FFF7E6'; c.lineWidth = 4.5;
      var angs = [-0.72, 0.42, 2.42];
      for (var ai = 0; ai < angs.length; ai++) {
        var a2 = angs[ai], r1 = 66, r2 = 47;
        c.beginPath(); c.moveTo(Math.cos(a2) * r1, Math.sin(a2) * r1); c.lineTo(Math.cos(a2) * r2, Math.sin(a2) * r2); c.stroke();
        c.beginPath();
        c.moveTo(Math.cos(a2) * r2, Math.sin(a2) * r2); c.lineTo(Math.cos(a2 + 0.24) * (r2 + 11), Math.sin(a2 + 0.24) * (r2 + 11));
        c.moveTo(Math.cos(a2) * r2, Math.sin(a2) * r2); c.lineTo(Math.cos(a2 - 0.24) * (r2 + 11), Math.sin(a2 - 0.24) * (r2 + 11));
        c.stroke();
      }
    }
    c.restore();
  }

  function ensureModeTexGL() {
    if (!G3.modeCards) return;
    var fk = cardFontKey();
    for (var i = 0; i < G3.modeCards.length; i++) {
      var cd = G3.modeCards[i];
      if (cd.tex && cd.fontK === fk) continue;
      try {
        var cv = modeCardCanvas(i);
        if (!cd.tex) {
          cd.tex = new THREE.CanvasTexture(cv);
          cd.mesh.material.map = cd.tex; cd.mesh.material.needsUpdate = true;
        } else {
          cd.tex.image = cv; cd.tex.needsUpdate = true;
        }
        cd.fontK = fk;
      } catch (e) { }
    }
  }

  function updateModesGL(t) {
    if (!G3.modeRing || !G3.modeCards) return;
    ensureModeTexGL();
    var lt = t - T.modes;
    var fi = clamp(Math.floor(lt / T.modeLen), 0, 5);
    var loc = sat((lt - fi * T.modeLen) / T.modeLen);
    var prev = Math.max(0, fi - 1);
    var sw = fi === 0 ? 1 : ease.outCubic(sat(loc / 0.55));
    var rot = (prev + (fi - prev) * sw) * (Math.PI / 3) + Math.sin(lt * 0.9) * 0.014;
    G3.modeRing.rotation.y = rot;
    G3.modeRing.position.y = -0.06 + Math.sin(t * 0.8) * 0.04;
    for (var j = 0; j < G3.modeCards.length; j++) {
      var cd = G3.modeCards[j];
      var rel = rot - j * (Math.PI / 3);
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      var cs = Math.cos(rel);
      var vis = cs > 0.16;
      var dk = Math.pow(sat((cs - 0.12) / 0.88), 2.4);
      cd.mesh.visible = vis;
      if (vis) {
        cd.mesh.material.opacity = 0.06 + 0.94 * dk;
        var sc = 0.9 + 0.16 * dk;
        cd.mesh.scale.set(sc, sc, 1);
        cd.mesh.position.y = (j === fi ? 0.07 : 0) + 0.045 * Math.sin(t * 1.3 + j * 1.7);
      }
      cd.glow.visible = vis;
      if (vis) cd.glow.material.opacity = 0.3 * dk;
    }
    G3.modeBase.material.opacity = 0.32 + 0.1 * Math.sin(t * 2.2);
  }

  function renderGL(t) {
    if (!glOK || !renderer || !scene3) return;
    var shot = t < T.title ? 0 : t < T.cast ? 1 : t < T.modes ? 2 : t < T.finale ? 3 : 4;
    var i, p, lt;
    G3.stars.rotation.y = t * 0.012; G3.stars.rotation.z = t * 0.004;
    G3.dust.position.y = Math.sin(t * 0.18) * 0.3;
    for (i = 0; i < G3.nodes.children.length; i++) {
      var n = G3.nodes.children[i]; n.position.x = n.userData.bx + Math.sin(t * 0.08 + n.userData.ph) * 0.8;
    }
    G3.warp.visible = false; G3.core.visible = false;
    G3.titleRing.visible = false; G3.titleGlow.visible = false;
    G3.cast.visible = false; G3.castRing.visible = false; G3.stageFloor.visible = false;
    G3.modeRing.visible = false; G3.modeBase.visible = false;
    G3.titleRing.position.y = 0.92; G3.titleGlow.position.y = 0.92;

    if (shot === 0) {
      G3.warp.visible = true; G3.core.visible = true;
      p = sat(t / T.title);
      updateWarpGL(t, p);
      var k0 = ease.inOutCubic(sat(t / 2.6));
      camera3.position.set(Math.sin(t * 0.5) * 0.22, Math.cos(t * 0.4) * 0.16, 3.8 - 1.5 * k0);
      camera3.lookAt(0, 0, -12);
    } else if (shot === 1) {
      // S1 跃迁抵达：隧道减速 → 冲出星门 → 行星地平线升起（不再有标题镜头）
      lt = t - T.title; p = sat(lt / (T.cast - T.title));
      if (lt < 2.2) {
        var u = sat(lt / 2.1);
        var wt = T.title + 1.55 * (1 - (1 - u) * (1 - u));    // 虚拟时间减速
        G3.warp.visible = true; G3.core.visible = true;
        updateWarpGL(wt, 1);
        var wf = 1 - sat((lt - 1.3) / 0.85);
        G3.warp.material.opacity = 0.92 * wf;
        G3.core.material.opacity = wf;
        var ck = 1 + 0.22 * sat(lt / 0.9) - 0.25 * sat((lt - 0.9) / 1.2);
        G3.core.scale.set(16 * ck, 16 * ck, 1);
      }
      // 星门环扩张掠过镜头
      var rp = sat(lt / 0.95);
      if (rp < 1) {
        G3.titleRing.visible = true;
        G3.titleRing.position.y = 0.3;
        G3.titleRing.rotation.z = -0.12 + lt * 0.3;
        G3.titleRing.scale.setScalar(0.5 + 2.8 * ease.outCubic(rp));
        for (var ri = 0; ri < 3; ri++) G3.titleRing.children[ri].material.opacity = (1 - rp) * [0.8, 0.5, 0.32][ri];
      }
      camera3.position.set(Math.sin(lt * 0.35) * 0.32, 0.52 + Math.sin(lt * 0.5) * 0.04, 2.2 + 6.1 * ease.outCubic(p));
      camera3.lookAt(0, 0.32, -1.2);
    } else if (shot === 2) {
      lt = t - T.cast;
      G3.cast.visible = true; G3.castRing.visible = true;
      var allOn = castFocusInfo(t).allOn;
      var push = ease.inOutCubic(sat(lt / 5.2));
      var pull = ease.outCubic(sat((lt - 5.0) / 0.9));
      camera3.position.set(Math.sin(lt * 0.42) * 0.55 * (1 - 0.6 * pull), 0.46 + Math.sin(lt * 0.52) * 0.05, 8.5 - 0.85 * push + 1.05 * pull);
      camera3.lookAt(0, 0.3, 0.1);
      camera3.updateMatrixWorld();
      updateCastGL(t, false);
    } else if (shot === 3) {
      lt = t - T.modes; p = sat(lt / (T.finale - T.modes));
      G3.modeRing.visible = true; G3.modeBase.visible = true;
      updateModesGL(t);
      camera3.position.set(0.28 + Math.sin(lt * 0.55) * 0.26, 0.56 + Math.sin(lt * 0.7) * 0.04, 7.95 - 0.4 * p);
      camera3.lookAt(0.8, -0.04, 0.2);
      camera3.updateMatrixWorld();
    } else {
      lt = t - T.finale; p = sat(lt / (T.end - T.finale));
      G3.cast.visible = true; G3.castRing.visible = true; G3.titleRing.visible = true; G3.titleGlow.visible = true;
      G3.titleRing.position.y = 1.9; G3.titleGlow.position.y = 1.9;
      var rk2 = ease.outCubic(sat(lt / 1.3));
      G3.titleRing.rotation.z = -0.16 + lt * 0.13;
      G3.titleRing.scale.setScalar(0.62 + 0.38 * rk2);
      for (var ri2 = 0; ri2 < 3; ri2++) G3.titleRing.children[ri2].material.opacity = [0.82, 0.5, 0.34][ri2] * rk2;
      G3.titleGlow.material.opacity = 0.46 * sat(lt / 1.0);
      camera3.position.set(Math.sin(lt * 0.3) * 0.3, 1.02 + Math.sin(lt * 0.5) * 0.035, 10.6 - 0.5 * p);
      camera3.lookAt(0, 0.56, 0);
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
      if (G3.modeCards) for (var mc = 0; mc < G3.modeCards.length; mc++) {
        var MD = G3.modeCards[mc];
        if (MD.mesh) MD.mesh.visible = false;
        if (MD.glow) MD.glow.visible = false;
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
    // 按 z 从远到近排序绘制：台前聚光者压在巡游者之上
    var order = [];
    for (var di = 0; di < CAST_DRAW.length; di++) {
      var C0 = G3.chars[CAST_DRAW[di]];
      if (C0 && C0.on && C0.use2D) order.push(C0);
    }
    order.sort(function (a, b) { return a.z - b.z; });
    for (var dj = 0; dj < order.length; dj++) {
      var C = order[dj], i = C.idx, img = IMG[i];
      if (!img || !img.complete || img.naturalWidth === 0) continue;
      var pF = projectGL(C.x, C.feet.y, C.z), pT = projectGL(C.x, C.y + 1.95 * C.sc / 2, C.z);
      if (!pF || !pT) continue;
      var h = pF.y - pT.y, w = h * 0.8;
      if (h < 4) continue;
      ctx.save();
      ctx.globalAlpha = C.pop;
      ctx.translate(pF.x, pF.y); ctx.rotate(C.tilt || 0);
      // 深色投影衬底：浅色/白色立绘在深空舞台上也能读成实心，不发虚
      ctx.shadowColor = 'rgba(0,0,0,.78)'; ctx.shadowBlur = 13; ctx.shadowOffsetY = 2;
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

  // ---------------- 8. S1 跃迁抵达（冲出隧道 → 行星地平线升起；v2.2 起不再有大标题镜头） ----------------
  function drawArriveCaption(t) {
    var c1 = sat((t - (T.title + 0.95)) / 0.6), c1e = ease.outCubic(c1);
    if (c1 > 0) {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 10;
      spacedText(ctx, '跃 迁 完 成', 480, 186 + (1 - c1e) * 10, '600 15px ' + SERIF_TEXT, 'rgba(255,226,170,.94)', 8, 'center', c1e);
      ctx.restore();
      drawRule(480, 209, 8, 132 * c1e, c1e * 0.85);
    }
    var c2 = sat((t - (T.title + 1.2)) / 0.72), c2e = ease.outCubic(c2);
    if (c2 > 0) {
      spacedText(ctx, '星海就在脚下', 480, 258 + (1 - c2e) * 12, '900 56px ' + SERIF_DISPLAY, '#FFF6DE', 7, 'center', c2e);
    }
  }
  function drawArrive2D(t, p) {
    // 纯 2D 回退（WebGL 不可用）
    var lt = t - T.title;
    drawSpace(t, { isleAlpha: 0 });
    if (lt < 1.7) {
      var fade = 1 - sat(lt / 1.7);
      for (var i = 0; i < 52; i++) {
        var q = WARP[(i * 5) % WARP.length];
        var r0 = 70 + q.rad * 320 + lt * 130 * q.sp, a0 = q.a + lt * 0.4;
        var x1 = 480 + Math.cos(a0) * r0, y1 = 270 + Math.sin(a0) * r0 * 0.58;
        var len = (22 + 70 * q.sp) * fade;
        ctx.globalAlpha = fade * (0.25 + 0.55 * q.sp);
        ctx.strokeStyle = q.warm ? '#FFE2A0' : '#B9CCFF'; ctx.lineWidth = q.big ? 2.6 : 1.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(480 + Math.cos(a0) * (r0 - len), 270 + Math.sin(a0) * (r0 - len) * 0.58); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    var ex = 1 - sat(lt / 0.75);
    if (ex > 0) {
      fillRadial(480, 270, 470, [[0, 'rgba(255,250,232,' + (0.95 * ex * ex) + ')'], [0.5, 'rgba(255,228,170,' + (0.45 * ex * ex) + ')'], [1, 'rgba(255,200,120,0)']]);
    }
    var py = lerp(450, 318, ease.outCubic(sat((lt - 0.45) / 1.9)));
    var pa = sat((lt - 0.45) / 0.85);
    drawPlanet(py, pa * 0.96, t);
    drawRays(480, 258, t, pa * 0.9);
    fillRadial(480, 258, 380, [[0, 'rgba(255,198,88,' + (0.15 * pa) + ')'], [1, 'rgba(0,0,0,0)']], 480, 258, 40);
    drawArriveCaption(t);
    drawVignette(1);
    var fo = sat((t - (T.cast - 0.32)) / 0.32);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }
  // 2D 叠加层（3D 隧道余晖 / 星门 / 星野之上）：出隧道白光、速度残影、行星地平线、字幕
  function drawArrive(t, p) {
    if (!glOK) { drawArrive2D(t, p); return; }
    var lt = t - T.title;
    // 出隧道白金闪光
    var fl = Math.pow(1 - sat(lt / 0.62), 1.5);
    if (fl > 0) {
      fillRadial(480, 270, 640, [[0, 'rgba(255,252,238,' + (0.98 * fl) + ')'], [0.32, 'rgba(255,238,194,' + (0.72 * fl) + ')'], [0.66, 'rgba(255,204,124,' + (0.26 * fl) + ')'], [1, 'rgba(255,180,90,0)']]);
    }
    // 冲出残影：由中心向外的速度线
    if (lt < 1.35) {
      var f2 = 1 - sat(lt / 1.35);
      var r2 = mulberry32(Math.floor(t * 20) + 11);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (var i = 0; i < 26; i++) {
        var ang = r2() * 6.2832, r0 = 150 + r2() * 320 + lt * 170, len = 40 + r2() * 120;
        var ca = Math.cos(ang), sa = Math.sin(ang);
        ctx.globalAlpha = f2 * (0.1 + 0.4 * r2());
        ctx.strokeStyle = r2() < 0.32 ? '#FFE2A0' : '#C9D8FF'; ctx.lineWidth = 1 + r2() * 1.6;
        ctx.beginPath(); ctx.moveTo(480 + ca * r0, 270 + sa * r0 * 0.62); ctx.lineTo(480 + ca * (r0 + len), 270 + sa * (r0 + len) * 0.62); ctx.stroke();
      }
      ctx.restore();
    }
    // 行星地平线自下升起 + 背光光束
    var py = lerp(444, 318, ease.outCubic(sat((lt - 0.42) / 1.9)));
    var pa = sat((lt - 0.42) / 0.85);
    drawPlanet(py, pa * 0.96, t);
    drawRays(480, 258, t, pa * 0.9);
    fillRadial(480, 258, 390, [[0, 'rgba(255,198,88,' + (0.16 * pa) + ')'], [0.55, 'rgba(255,150,60,' + (0.05 * pa) + ')'], [1, 'rgba(0,0,0,0)']], 480, 258, 50);
    drawArriveCaption(t);
    drawVignette(1);
    var fo = sat((t - (T.cast - 0.32)) / 0.32);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------------- 9. S2 七位跃迁者 · 追光点名（v2.2 重做：3D 弧线站位 + 追光逐个聚焦） ----------------
  function drawCastHeader(t) {
    var hp = sat((t - (T.cast + 0.05)) / 0.6), he = ease.outCubic(hp);
    if (hp <= 0) return;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 10;
    spacedText(ctx, '七 位 跃 迁 者', 480, 40 + (1 - he) * 8, '900 26px ' + SERIF_DISPLAY, '#FFEBC2', 4, 'center', he);
    ctx.shadowBlur = 0;
    spacedText(ctx, 'THE SEVEN LEAPERS', 480, 65 + (1 - he) * 8, '600 9.5px ' + FONT, 'rgba(255,224,160,.84)', 5.5, 'center', he * 0.9);
    ctx.restore();
    drawRule(480, 40, 170, 112 * he, he * 0.85);
  }
  function drawCastPips(t, k, alpha) {
    var n = 7, pw = 30, gap = 8, total = n * pw + (n - 1) * gap, x0 = 480 - total / 2, y = 514;
    for (var i = 0; i < n; i++) {
      var on = i === k, col = CHARS[CAST_ORDER[i]].color;
      ctx.save(); ctx.globalAlpha = (alpha === undefined ? 1 : alpha) * (on ? 1 : 0.3);
      ctx.fillStyle = on ? col : '#CDD8FF';
      if (on) { ctx.shadowColor = col; ctx.shadowBlur = 12; }
      rr(ctx, x0 + i * (pw + gap), y - 2, pw, 4, 2); ctx.fill();
      ctx.restore();
    }
  }
  // 底部大号角色名（跟随当前追光者切换；点名段全程只有一人，群像只在 S4 定版）
  function drawCastNameBlock(t) {
    var fi = castFocusInfo(t);
    var k = fi.k;
    if (k < 0) return;
    var hi = CAST_ORDER[k], M = CHARS[hi], col = M.color, loc = fi.loc;
    var aIn = ease.outCubic(sat(loc / 0.16)), aOut = 1 - ease.inCubic(sat((loc - 0.84) / 0.16));
    var a = aIn * aOut;
    if (a > 0.004) {
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var y0 = 442 - (1 - aIn) * 10, nm = M.name;
      ctx.font = '900 60px ' + SERIF_DISPLAY;
      var nw = ctx.measureText(nm).width;
      // 角色色辉光 + 暖白主名
      ctx.save();
      ctx.shadowColor = rgba(col, 0.95); ctx.shadowBlur = 28;
      ctx.fillStyle = '#FFF8EA'; ctx.fillText(nm, 480, y0);
      ctx.restore();
      // 左侧序号 + 右侧「LEAPER / 07」
      ctx.font = '900 32px ' + SERIF_DISPLAY; ctx.textAlign = 'right';
      ctx.fillStyle = col; ctx.shadowColor = rgba(col, 0.8); ctx.shadowBlur = 14;
      ctx.fillText('0' + (k + 1), 480 - nw / 2 - 26, y0 + 2);
      ctx.shadowBlur = 0;
      ctx.font = '600 12px ' + FONT; ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(214,222,255,.74)';
      ctx.fillText('LEAPER / 07', 480 + nw / 2 + 28, y0 + 5);
      // 角色色下划线
      var ug = ctx.createLinearGradient(480 - nw / 2, 0, 480 + nw / 2, 0);
      ug.addColorStop(0, rgba(col, 0)); ug.addColorStop(0.5, rgba(col, 1)); ug.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = ug; ctx.fillRect(480 - nw / 2 - 12, y0 + 41, nw + 24, 3);
      ctx.restore();
    }
    drawCastPips(t, k, aIn);
  }
  function drawCast2D(t, p) {
    // 纯 2D 回退（WebGL 不可用）：7 位沿大圈单向轮转，换人时整圈转一格，上一任向左移一格到后方
    drawSpace(t, { isleAlpha: 0 });
    fillRadial(480, 380, 470, [[0, 'rgba(120,130,255,.24)'], [0.55, 'rgba(90,80,220,.09)'], [1, 'rgba(0,0,0,0)']]);
    var gg = ctx.createLinearGradient(0, 400, 0, 500);
    gg.addColorStop(0, 'rgba(110,120,255,0)'); gg.addColorStop(0.5, 'rgba(120,130,255,.2)'); gg.addColorStop(1, 'rgba(10,14,40,0)');
    ctx.fillStyle = gg; ctx.fillRect(40, 400, 880, 100);
    var si;
    for (si = 0; si < SPARKS.length; si++) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp) % 470 + 470) % 470 + 90;
      var xx = s.x + Math.sin(t * 0.7 + s.ph) * s.drift;
      ctx.globalAlpha = sat((t - T.cast) / 0.6) * (0.18 + 0.5 * (0.5 + 0.5 * Math.sin(s.ph + t * 2.2)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, xx, yy, s.r * 1.6, t * 0.4 + s.ph); ctx.fill();
    }
    ctx.globalAlpha = 1;
    var cs = carouselStep(t);
    // 按 z 从远到近绘制，台前聚光者压在最上
    var ord = [];
    for (si = 0; si < CAST_DRAW.length; si++) {
      var idx = CAST_DRAW[si], O0 = castSlot(idx, t, cs);
      ord.push({ idx: idx, z: O0.z, fk: O0.fk, o: O0 });
    }
    ord.sort(function (A, B) { return A.z - B.z; });
    for (var d = 0; d < ord.length; d++) {
      var O = ord[d], idx2 = O.idx, fk2 = O.fk;
      var delay = T.cast + 0.06 + CAST_ORDER.indexOf(idx2) * 0.07;
      var pi = sat((t - delay) / 0.55);
      if (pi <= 0) continue;
      var e = ease.outCubic(pi), pop = sat(pi * 2.4);
      var cx = 480 + O.o.x * 86;
      var zNow = O.z;
      var by = 430 + (zNow - 2.35) * 7.5 + (1 - e) * 20;
      var sizeK = lerp(0.70 + 0.05 * Math.cos(O.o.ang), 1.14, fk2) * (0.72 + 0.28 * e);
      var ih = 200 * sizeK, iw = ih * 0.8;
      // 落位光环
      ctx.save(); ctx.globalAlpha = pop * (0.28 + 0.62 * fk2);
      var og = ctx.createRadialGradient(cx, by - 2, 0, cx, by - 2, 80 + 14 * fk2);
      og.addColorStop(0, rgba(CHARS[idx2].color, 0.34)); og.addColorStop(0.5, rgba(CHARS[idx2].color, 0.12)); og.addColorStop(1, rgba(CHARS[idx2].color, 0));
      ctx.fillStyle = og; ctx.beginPath(); ctx.ellipse(cx, by, 82 + 16 * fk2, 20 + 4 * fk2, 0, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = rgba(CHARS[idx2].color, 0.26 + 0.36 * fk2); ctx.lineWidth = 1.4 + 0.5 * fk2;
      ctx.beginPath(); ctx.ellipse(cx, by, 50 + 12 * fk2, 12 + 3 * fk2, 0, 0, 6.2832); ctx.stroke();
      ctx.restore();
      // 追光柱（只给台前聚光者）
      var beamA = pop * fk2 * 0.3;
      if (beamA > 0.01) {
        var bg = ctx.createLinearGradient(0, 0, 0, by);
        bg.addColorStop(0, rgba(CHARS[idx2].color, beamA)); bg.addColorStop(0.72, rgba(CHARS[idx2].color, beamA * 0.35)); bg.addColorStop(1, rgba(CHARS[idx2].color, 0));
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = bg;
        var bw0 = 76, bw1 = 124;
        ctx.beginPath(); ctx.moveTo(cx - bw1, 0); ctx.lineTo(cx + bw1, 0); ctx.lineTo(cx + bw0, by); ctx.lineTo(cx - bw0, by); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      // 立绘（100% 不透明 + 深色衬影）
      var img = IMG[idx2];
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.save(); ctx.globalAlpha = pop;
        ctx.translate(cx, by); ctx.rotate((1 - e) * (idx2 < 3 ? -0.06 : 0.06));
        ctx.shadowColor = 'rgba(0,0,0,.78)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 2;
        ctx.drawImage(img, -iw / 2, -ih, iw, ih); ctx.restore();
      } else {
        ctx.save(); ctx.globalAlpha = pop * 0.5; ctx.fillStyle = CHARS[idx2].color;
        rr(ctx, cx - iw * 0.3, by - ih * 0.86, iw * 0.6, ih * 0.86, 30); ctx.fill(); ctx.restore();
      }
    }
    drawVignette(0.9);
    drawCastHeader(t);
    drawCastNameBlock(t);
    var fo = sat((t - (T.modes - 0.32)) / 0.32);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }
  // 2D 叠加层（3D 追光舞台之上）：星屑、贴图降级补画、标题、追光名牌
  function drawCast(t, p) {
    if (!glOK) { drawCast2D(t, p); return; }
    // 底部压暗，保证名牌可读
    var fg = ctx.createLinearGradient(0, 366, 0, 540);
    fg.addColorStop(0, 'rgba(3,6,13,0)'); fg.addColorStop(0.5, 'rgba(3,6,13,.42)'); fg.addColorStop(1, 'rgba(3,6,13,.86)');
    ctx.fillStyle = fg; ctx.fillRect(0, 366, W, 174);
    for (var si = 0; si < SPARKS.length; si++) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp * 0.7) % 470 + 470) % 470 + 90;
      var xx = s.x + Math.sin(t * 0.6 + s.ph) * s.drift;
      ctx.globalAlpha = sat((t - T.cast) / 0.8) * (0.16 + 0.46 * (0.5 + 0.5 * Math.sin(s.ph + t * 1.9)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, xx, yy, s.r * 1.5, t * 0.32 + s.ph); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 贴图不可用（file:// 等）：2D 立绘按 3D 投影补位
    drawCastOverlay2D(t, false);
    drawVignette(0.9);
    drawCastHeader(t);
    drawCastNameBlock(t);
    var fo = sat((t - (T.modes - 0.32)) / 0.32);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------------- 10. S3 六大玩法 · 全息卡牌轮播（v2.2 重做：去掉卡通小人小剧场） ----------------
  function drawModesHeader(t) {
    spacedText(ctx, '6 大玩法 · 轮番上阵', 480, 42, '600 18px ' + SERIF_TEXT, '#EDF1FF', 6, 'center', 0.86);
    drawRule(480, 42, 124, 76, 0.5);
  }
  // 左侧文字栏：序号 / 徽章 / 玩法名 / 动词
  function drawModesText(t, k, local, col) {
    var inE = ease.outCubic(sat(local / 0.24));
    var inA = sat(local / 0.16);
    var lx = 66 + (1 - inE) * 26;
    // 竖向主题色发丝线 + 圆点
    ctx.save(); ctx.globalAlpha = inA * 0.85;
    var lg = ctx.createLinearGradient(0, 132, 0, 392);
    lg.addColorStop(0, rgba(col, 0)); lg.addColorStop(0.22, rgba(col, 0.8)); lg.addColorStop(0.82, rgba(col, 0.32)); lg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = lg; ctx.fillRect(lx - 20, 132, 1.8, 260);
    ctx.save(); ctx.shadowColor = rgba(col, 0.95); ctx.shadowBlur = 14; ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(lx - 19, 172, 3.6, 0, 6.2832); ctx.fill(); ctx.restore();
    ctx.restore();
    ctx.save(); ctx.globalAlpha = inA; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    // 序号
    ctx.font = '900 104px ' + SERIF_DISPLAY;
    ctx.fillStyle = rgba(col, 0.13); ctx.fillText('0' + (k + 1), lx, 172);
    ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2.2; ctx.strokeText('0' + (k + 1), lx, 172);
    // 徽章胶囊
    ctx.font = '900 25px ' + SERIF_DISPLAY;
    var bw = ctx.measureText(MODES[k].badge).width + 40;
    ctx.shadowColor = rgba(col, 0.75); ctx.shadowBlur = 14; ctx.fillStyle = col;
    rr(ctx, lx, 228, bw, 42, 21); ctx.fill(); ctx.shadowBlur = 0;
    var hg = ctx.createLinearGradient(0, 228, 0, 270);
    hg.addColorStop(0, 'rgba(255,255,255,.32)'); hg.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg; rr(ctx, lx + 2, 230, bw - 4, 38, 19); ctx.fill();
    ctx.fillStyle = '#0a0d1c'; ctx.fillText(MODES[k].badge, lx + 20, 250);
    // 玩法名
    ctx.fillStyle = '#FFF8EA'; ctx.font = '900 50px ' + SERIF_DISPLAY;
    ctx.shadowColor = rgba(col, 0.65); ctx.shadowBlur = 18;
    ctx.fillText(MODES[k].name, lx - 2, 314); ctx.shadowBlur = 0;
    // 动词
    ctx.fillStyle = 'rgba(226,234,255,.86)'; ctx.font = '600 19px ' + SERIF_TEXT;
    ctx.fillText(MODES[k].verb, lx, 356);
    // 装饰短线
    ctx.strokeStyle = rgba(col, 0.75); ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(lx, 388); ctx.lineTo(lx + 58, 388); ctx.stroke();
    ctx.restore();
  }
  function drawModes(t) {
    var k = clamp(Math.floor((t - T.modes) / T.modeLen), 0, 5);
    var local = t - (T.modes + k * T.modeLen);
    var M = MODES[k], col = M.color;
    var inA = sat(local / 0.14);
    var showCard2D = !glOK || glTexBroken;
    if (showCard2D) {
      // 2D 回退 / 贴图降级：自绘星空底
      var gg = ctx.createLinearGradient(0, 0, W, H);
      gg.addColorStop(0, '#0a1228'); gg.addColorStop(0.55, '#060a1a'); gg.addColorStop(1, '#03050c');
      ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H);
      var rg0 = ctx.createRadialGradient(620, 268, 20, 620, 268, 460);
      rg0.addColorStop(0, rgba(col, 0.3)); rg0.addColorStop(0.5, rgba(col, 0.1)); rg0.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = rg0; ctx.fillRect(0, 0, W, H);
    } else {
      // 3D 舞台之上：叠主题色氛围光（左侧弱、卡后强）
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      fillRadial(636, 268, 460, [[0, rgba(col, 0.10)], [0.55, rgba(col, 0.035)], [1, rgba(col, 0)]]);
      fillRadial(140, 250, 380, [[0, rgba(col, 0.07)], [1, rgba(col, 0)]]);
      ctx.restore();
    }
    // 斜向扫光
    ctx.save(); ctx.globalAlpha = 0.06; ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(360, 0); ctx.lineTo(470, 0); ctx.lineTo(210, H); ctx.lineTo(100, H); ctx.closePath(); ctx.fill();
    ctx.restore();
    if (showCard2D) {
      // 手绘卡牌（带轻微摆动）+ 右后相邻卡残影
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      fillRadial(620, 268, 330, [[0, rgba(col, 0.28)], [1, rgba(col, 0)]]);
      ctx.restore();
      var enter = ease.outCubic(sat(local / 0.26));
      var swing = Math.sin(local * 5.6) * 0.016;
      try {
        ctx.save(); ctx.translate(806 + 26 * (1 - enter), 276); ctx.rotate(0.11); ctx.scale(0.84, 0.84);
        ctx.globalAlpha = 0.2 * inA; ctx.drawImage(modeCardCanvas((k + 1) % 6), -139, -195, 278, 390); ctx.restore();
      } catch (e) { }
      try {
        var cv = modeCardCanvas(k);
        ctx.save();
        ctx.translate(620 + 34 * (1 - enter), 268 + (1 - enter) * 8); ctx.rotate(-0.014 + swing);
        var ck = 0.9 + 0.1 * enter; ctx.scale(ck, ck);
        ctx.globalAlpha = inA;
        ctx.shadowColor = rgba(col, 0.85); ctx.shadowBlur = 36;
        ctx.drawImage(cv, -139, -195, 278, 390);
        ctx.restore();
      } catch (e) { }
    }
    drawModesText(t, k, local, col);
    // 底部进度点
    for (var i = 0; i < 6; i++) {
      var on = i === k, dx = 480 + (i - 2.5) * 34;
      ctx.globalAlpha = on ? 1 : 0.32;
      ctx.fillStyle = on ? MODES[i].color : '#CDD8FF';
      rr(ctx, dx - (on ? 11 : 4), 502, on ? 22 : 8, 8, 4); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawModesHeader(t);
    // 切镜白闪
    var fl = sat(1 - local / 0.16);
    if (fl > 0) { ctx.fillStyle = rgba(col, 0.2 * fl); ctx.fillRect(0, 0, W, H); }
    drawVignette(1);
    // 进入/离开黑场
    var cin = 1 - sat(local / 0.2);
    var cout = sat((t - (T.finale - 0.22)) / 0.22);
    var blk = Math.max(cin * 0.9, cout);
    if (blk > 0) { ctx.fillStyle = 'rgba(3,6,13,' + blk + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------------- 11. S4 定版（v2.2 重做：V 形群像 + 星雨 + 烫金落款） ----------------
  var RAIN = [];
  (function () {
    var r = mulberry32(88231);
    for (var i = 0; i < 36; i++) {
      RAIN.push({ x: r() * (W + 420) - 80, y: r() * 300, len: 50 + r() * 130, sp: 250 + r() * 320, w: 1.1 + r() * 1.8, ph: r(), warm: r() < 0.64, a: 0.3 + r() * 0.6 });
    }
  })();
  // 斜向星雨（流星）：头亮尾淡，循环下落
  function drawStarRain(t, alpha) {
    if (alpha <= 0.01) return;
    var DX = -0.42, DY = 0.907;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (var i = 0; i < RAIN.length; i++) {
      var s = RAIN[i];
      var travel = ((t * s.sp + s.ph * 760) % 760 + 760) % 760;
      var hx = s.x + DX * travel, hy = -120 + s.y + DY * travel;
      if (hx < -120 || hx > W + 100 || hy < -40 || hy > H + 50) continue;
      var k = sat(travel / 60) * sat((760 - travel) / 110);
      if (k <= 0.01) continue;
      var tw = 0.55 + 0.45 * Math.sin(s.ph * 6.28 + t * 2.1);
      var a = alpha * s.a * tw * k;
      var tx = hx - DX * s.len, ty = hy - DY * s.len;
      var rgb = s.warm ? '255,222,150' : '176,204,255';
      var g = ctx.createLinearGradient(hx, hy, tx, ty);
      g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
      g.addColorStop(0.3, 'rgba(' + rgb + ',' + (a * 0.4) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.strokeStyle = g; ctx.lineWidth = s.w; ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.globalAlpha = a; ctx.fillStyle = s.warm ? '#FFF4D6' : '#E6EEFF';
      sparklePath(ctx, hx, hy, 2.0 + s.w * 1.7, t * 0.8 + i); ctx.fill();
    }
    ctx.restore();
  }
  // 落款文案块（烫金标题 + 标语 + CTA + 信息行）
  function finaleTextBlock(t) {
    var lt = t - T.finale;
    var tw = drawLogo('拾星跃迁', 480, 142, 90, T.finale + 0.15, 0.11, 0.6, t, 1, 1.2);
    if (lt > 0.4) drawLogoGlints(480, 142, tw / 2 + 4, 90, t, sat((lt - 0.4) / 0.5));
    // 标语
    var p2 = sat((t - (T.finale + 0.85)) / 0.65), e2 = ease.outCubic(p2);
    if (p2 > 0) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 8;
      spacedText(ctx, '星海无垠 · 一跃千里', 480, 228 + (1 - e2) * 6, '900 25px ' + SERIF_DISPLAY, '#FFE9BC', 7, 'center', e2);
      ctx.restore();
      drawRule(480, 228 + (1 - e2) * 6, 148, 74 * e2, e2 * 0.8);
    }
    // CTA 按钮（呼吸发光）
    var p3 = sat((t - (T.finale + 1.15)) / 0.55), e3 = ease.outBack(p3, 1.3);
    if (p3 > 0) {
      var bw = 304, bh = 46, bx = 480 - bw / 2, by = 260 + (1 - e3) * 10;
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
      spacedText(ctx, '点击任意处 · 开始拾星', 480, by + bh / 2 + 1, '600 18.5px ' + SERIF_TEXT, 'rgba(255,242,206,' + (0.8 + 0.2 * breath) + ')', 4, 'center', 1);
      ctx.restore();
    }
    // 信息行（细字，无底框，压在群像头顶上方）
    var p4 = sat((t - (T.finale + 1.55)) / 0.6);
    if (p4 > 0) {
      ctx.save(); ctx.globalAlpha = p4 * 0.9;
      ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 8;
      spacedText(ctx, '46 关  ·  6 大玩法  ·  7 位跃迁者  ·  星刃冲刺 / 护盾 / 连击', 480, 334, '600 13.5px ' + SERIF_TEXT, '#E6EDFF', 1.4, 'center', 1);
      ctx.restore();
    }
  }
  function drawFinale2D(t, p) {
    // 纯 2D 回退（WebGL 不可用）：V 形群像 + 星雨
    drawSpace(t, { isleAlpha: 0 });
    var lt = t - T.finale;
    if (lt < 0.4) { ctx.fillStyle = 'rgba(3,6,13,' + (1 - lt / 0.4) + ')'; ctx.fillRect(0, 0, W, H); }
    var inA = sat(lt / 0.7);
    drawPlanet(374, inA * 0.94, t);
    drawRays(480, 142, t, inA * 0.85);
    fillRadial(480, 142, 360, [[0, 'rgba(255,198,88,' + (0.17 * inA) + ')'], [1, 'rgba(0,0,0,0)']], 480, 142, 40);
    drawStarRain(t, inA * 0.9);
    // V 形群像：中心最前，两翼逐级外展后退
    for (var i = 0; i < 7; i++) {
      var dd = Math.abs(i - 3), img = IMG[i];
      var ap = sat((t - (T.finale + 0.2 + dd * 0.1 + (i < 3 ? 0.04 : 0))) / 0.62), ae = ease.outCubic(ap);
      if (ap <= 0) continue;
      var ih = (dd === 0 ? 172 : 156 - dd * 4) * (0.88 + 0.12 * ae), iw = ih * 0.8;
      var cx = 480 + (i === 3 ? 0 : (i < 3 ? -1 : 1) * (dd * 86 + 16));
      var cy = (dd === 0 ? 508 : 488 - dd * 9) - (1 - ae) * 22;
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.save(); ctx.globalAlpha = ap;
        ctx.translate(cx, cy); ctx.rotate((1 - ae) * (i < 3 ? -0.04 : 0.04));
        ctx.drawImage(img, -iw / 2, -ih, iw, ih); ctx.restore();
      }
    }
    finaleTextBlock(t);
    for (var si = 0; si < SPARKS.length; si += 2) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp * 1.15) % 380 + 380) % 380 + 30;
      if (yy > 330) continue;
      ctx.globalAlpha = inA * (0.1 + 0.34 * (0.5 + 0.5 * Math.sin(s.ph + t * 2.1)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, s.x + Math.sin(t * 0.55 + s.ph) * s.drift, yy, s.r * 1.4, t * 0.36 + s.ph); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawVignette(1);
    var fo = sat((t - (T.end - 0.34)) / 0.34);
    if (fo > 0) { ctx.fillStyle = 'rgba(3,6,13,' + fo + ')'; ctx.fillRect(0, 0, W, H); }
  }
  // 2D 叠加层（3D V 形群像 / 行星 / 星环之上）：星雨、贴图降级补画、落款文案、星屑
  function drawFinale(t, p) {
    if (!glOK) { drawFinale2D(t, p); return; }
    var lt = t - T.finale;
    if (lt < 0.4) { ctx.fillStyle = 'rgba(3,6,13,' + (1 - lt / 0.4) + ')'; ctx.fillRect(0, 0, W, H); }
    var inA = sat(lt / 0.7);
    drawPlanet(374, inA * 0.94, t);
    fillRadial(480, 142, 380, [[0, 'rgba(255,198,88,' + (0.17 * inA) + ')'], [0.6, 'rgba(255,150,70,' + (0.04 * inA) + ')'], [1, 'rgba(0,0,0,0)']], 480, 142, 50);
    drawRays(480, 142, t, inA * 0.85);
    drawStarRain(t, inA * 0.92);
    // 群像（file:// 等贴图不可用时按投影补画 2D 立绘）
    drawCastOverlay2D(t, true);
    finaleTextBlock(t);
    for (var si = 0; si < SPARKS.length; si += 2) {
      var s = SPARKS[si], yy = ((s.y - t * s.sp * 1.15) % 380 + 380) % 380 + 30;
      if (yy > 330) continue;
      ctx.globalAlpha = inA * (0.1 + 0.34 * (0.5 + 0.5 * Math.sin(s.ph + t * 2.1)));
      ctx.fillStyle = s.warm ? '#FFE3A0' : '#BFD0FF';
      sparklePath(ctx, s.x + Math.sin(t * 0.55 + s.ph) * s.drift, yy, s.r * 1.4, t * 0.36 + s.ph); ctx.fill();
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
    else if (t < T.cast) drawArrive(t, t - T.title);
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
        // 角色立绘不走 WebGL 贴图（file:// 安全策略 / 移动端 GPU 上传失败都会让贴图变空）：
        // 统一标记 use2D，由 2D 叠加层按 3D 投影位置绘制，任何环境都能显示
        if (G3.chars && G3.chars[i]) { G3.chars[i].use2D = true; G3.chars[i].tex = null; }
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
      var n2 = 0, n3 = 0, on = 0, backGap = 99, minAlpha = 1, hero = -1, heroZ = -99;
      if (G3.chars) for (var i = 0; i < G3.chars.length; i++) {
        var C = G3.chars[i];
        if (C.on) { on++; if (C.use2D) n2++; else if (C.tex) n3++; minAlpha = Math.min(minAlpha, C.pop); }
        // 聚光者正后方空档：后台角色 |x| 的最小值（越大越空）
        if (C.on && C.z < 0.5) backGap = Math.min(backGap, Math.abs(C.x));
        if (C.on && C.z > heroZ) { heroZ = C.z; hero = i; }
      }
      return { gl: glOK, texBroken: glTexBroken, isFile: IS_FILE, chars2D: n2, chars3D: n3, charsOn: on, font: titleFontReady, backGap: +backGap.toFixed(2), minAlpha: +minAlpha.toFixed(2), hero: hero, rot: +carouselStep(tt).toFixed(2) };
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
