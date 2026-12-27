// 为 46 关写入多玩法类型（mode + modeParams + 模式引导 hint），只写这三个字段，
// 其余平台/尖刺/星星/怪物/拾取物数据保持 v1.5 不变。
// 平台位置与机关以 CORE 运行时结果为准（augmentLevels 会重排平台 y 并挂接 mech）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'index.html');
const html = fs.readFileSync(file, 'utf8');
const a = html.indexOf('const LEVELS = [');
const b = html.indexOf('\n];', a);
if (a < 0 || b < 0) throw new Error('LEVELS not found');
const levels = JSON.parse('[' + html.slice(html.indexOf('[', a) + 1, b).trim().replace(/,$/, '') + ']');

const cm = html.match(/\/\/ === CORE START ===([\s\S]*?)\/\/ === CORE END ===/);
if (!cm) throw new Error('CORE not found');
const CORE = new Function(cm[1] + '\nreturn { LEVELS };')();
if (CORE.LEVELS.length !== levels.length) throw new Error('runtime levels mismatch');

// 主模式分配（最终定稿，1–6 教学 / 7–20 引入 / 21–46 混合；任意连续 3 关主模式不重复）
const MODE_PLAN = [
  /* 1-6  */ 'classic','race','purge','puzzle','escape','survival',
  /* 7-12 */ 'classic','race','classic','puzzle','escape','survival',
  /* 13-18*/ 'classic','race','puzzle','purge','escape','survival',
  /* 19-24*/ 'classic','race','race','classic','survival','classic',
  /* 25-30*/ 'escape','race','purge','puzzle','race','survival',
  /* 31-36*/ 'purge','purge','escape','survival','race','puzzle',
  /* 37-42*/ 'classic','purge','race','survival','escape','purge',
  /* 43-46*/ 'classic','survival','race','purge'
];
// 复合模式：后段关卡叠加第二重规则（由 modeParams 驱动，不额外增加操作键）
const OVERLAYS = {
  21: { tideSpeed: 182 }, 30: { tideSpeed: 188 }, 35: { tideSpeed: 196 },
  41: { timeLimit: 42 }, 44: { tideSpeed: 208 }, 46: { tideSpeed: 210 }
};
const INTRO = {
  classic:  '星轨闯关：冲向终点红旗',
  race:     '限时竞速：倒计时内冲线，别回头',
  purge:    '怪兽清剿：踩头/冲刺消灭怪兽开门',
  puzzle:   '符文解谜：点亮全部星核符文开门',
  escape:   '星蚀逃生：别停下，甩开身后星蚀潮',
  survival: '星核坚守：走进蓝色光环撑过兽潮'
};

const out = levels.map((raw, li) => {
  const lv = CORE.LEVELS[li];
  const no = li + 1;
  const mode = MODE_PLAN[li];
  const ps = lv.platforms || [];
  const spikes = lv.spikes || [];
  const width = lv.width || 960;
  const nearSpike = (x, y, pad = 50) => spikes.some(s =>
    x > s.x - pad && x < s.x + s.w + pad && y > s.y - 70 && y < s.y + s.h + 30);
  const hitsPlat = (cx, y) => ps.some(q =>
    cx > q.x - 24 && cx < q.x + q.w + 24 && y > q.y - 26 && y < q.y + q.h + 26);
  const badEdge = x => x < 56 || x > width - 110 ||
    Math.abs(x - lv.spawn.x) < 90 || Math.abs(x - lv.exit.x) < 110;
  const mp = {};

  if (mode === 'race') {
    const vEff = 170 + 40 * li / 45;
    mp.timeLimit = Math.ceil(width / vEff) + 4;
    mp.warnAt = 5;
  }
  if (mode === 'escape' || OVERLAYS[no]?.tideSpeed) {
    // 分段递增：L1–6 140→150、L7–20 150→170、L21–46 175→205；含移动/消失/翻转机关的关 ≤180
    let v = li < 6 ? 140 + 10 * li / 5
      : li < 20 ? 150 + 20 * (li - 6) / 13
      : 175 + 30 * (li - 20) / 25;
    if (lv.mechTags && lv.mechTags.some(t => /轨道移动|限时消失|踩踏翻转/.test(t))) v = Math.min(v, 180);
    mp.tideSpeed = Math.round(v);
    mp.escapeWarn = 160;
  }
  if (mode === 'purge') {
    const n = (lv.monsters || []).length + (lv.beasts || []).length;
    if (n < 1) throw new Error(`L${no} purge 无敌人可击杀`);
    mp.requiredKills = Math.max(1, Math.ceil(0.8 * n));
  }

  if (mode === 'puzzle') {
    const nRune = li < 16 ? 3 : (li < 30 ? 4 : 5);
    const cand = [];
    for (let i = 1; i < ps.length - 1; i++) {
      const p = ps[i];
      if (p.w < 86 || p.mech) continue;
      if (spikes.some(s => s.x >= p.x - 4 && s.x + s.w <= p.x + p.w + 4)) continue;
      cand.push(p);
    }
    const used = [];
    const runes = [];
    const fracs = nRune === 3 ? [0.22, 0.54, 0.82] :
      nRune === 4 ? [0.16, 0.40, 0.64, 0.86] : [0.12, 0.32, 0.52, 0.72, 0.90];
    for (let k = 0; k < nRune; k++) {
      let best = null;
      const target = fracs[k] * width;
      const ranked = cand.slice().sort((p, q) =>
        Math.abs(p.x + p.w / 2 - target) - Math.abs(q.x + q.w / 2 - target));
      for (const p of ranked) {
        const x = p.x + p.w / 2, y = p.y - 46;
        if (badEdge(x) || hitsPlat(x, y) || nearSpike(x, y, 48)) continue;
        if (used.some(r => Math.abs(r.x - x) < 150) ||
            (lv.goldStars || []).some(s => Math.abs(s.x - x) < 38 && Math.abs(s.y - y) < 38) ||
            (lv.shieldStars || []).some(s => Math.abs(s.x - x) < 38 && Math.abs(s.y - y) < 38)) continue;
        best = { x: Math.round(x), y: Math.round(y) };
        break;
      }
      if (!best) {
        // 宽松兜底：仍保证不在平台块内、不贴尖刺
        for (const p of ranked) {
          const x = p.x + p.w / 2, y = p.y - 62;
          if (badEdge(x) || hitsPlat(x, y) || nearSpike(x, y, 24)) continue;
          if (used.some(r => Math.abs(r.x - x) < 110)) continue;
          best = { x: Math.round(x), y: Math.round(y) };
          break;
        }
      }
      if (!best) throw new Error(`L${no} 符文不足 ${nRune} 个`);
      runes.push(best); used.push(best);
    }
    raw.runes = runes;
    mp.runeCount = runes.length;
  }

  if (mode === 'survival') {
    const arenaW = 480;
    const candidates = [];
    for (let i = 2; i < ps.length - 2; i++) {
      const p = ps[i];
      if (p.w < 96 || p.mech === 'crumble') continue;
      const x0 = Math.max(120, Math.min(width - arenaW - 140, p.x + p.w / 2 - arenaW / 2));
      const zone = ps.filter(q => q.x + q.w > x0 && q.x < x0 + arenaW && q.w >= 84 && !q.mech);
      if (zone.length >= 2) candidates.push({ x0, score: Math.abs(x0 - width * 0.40) });
    }
    candidates.sort((u, v) => u.score - v.score);
    mp.arenaX = Math.round(candidates.length ? candidates[0].x0 : Math.max(120, width * 0.35));
    mp.arenaW = arenaW;
    mp.holdTime = Math.round(18 + 14 * Math.min(1, Math.max(0, (li - 5) / 40)));
    mp.holdTriggerX = mp.arenaX;
    mp.waveSec = 6;
  }

  if (OVERLAYS[no] && OVERLAYS[no].timeLimit) Object.assign(mp, { timeLimit: OVERLAYS[no].timeLimit });
  raw.mode = mode;
  raw.modeParams = mp;
  const detail = mode === 'race' ? '限时 '+mp.timeLimit+'s'
    : mode === 'escape' ? '星蚀 '+Math.round(mp.tideSpeed)+'px/s'
    : mode === 'purge' ? '需消灭 '+mp.requiredKills+' 只'
    : mode === 'puzzle' ? '点亮 '+mp.runeCount+' 枚符文'
    : mode === 'survival' ? '坚守 '+mp.holdTime+'s'
    : '自由拾星';
  // 只写模式引导，不写 mechTags：augmentLevels() 会在运行时自动拼接机关提示，避免重复
  const extra = OVERLAYS[no] ? ' · 复合' : '';
  raw.hint = raw.name+'：'+INTRO[mode]+'（'+detail+extra+'）';
  return raw;
});

const txt = html.slice(0, a) + 'const LEVELS = [\n' + out.map(o => JSON.stringify(o)).join(',\n') + '\n' + html.slice(b);
fs.writeFileSync(file, txt, 'utf8');

// 校验：模式分布、敌人可达、符文位置、限时下界、星蚀速度、坚守时长
const dist = {};
out.forEach(l => { dist[l.mode] = (dist[l.mode] || 0) + 1; });
console.log('模式分布:', dist);
console.log('总关数:', out.length, '符文总数:', out.reduce((s, l) => s + (l.runes || []).length, 0));
console.log('race 限时范围:', Math.min(...out.filter(l => l.mode === 'race').map(l => l.modeParams.timeLimit)),
  '-', Math.max(...out.filter(l => l.mode === 'race').map(l => l.modeParams.timeLimit)));
console.log('escape 速度范围:', Math.min(...out.filter(l => l.modeParams.tideSpeed).map(l => l.modeParams.tideSpeed)),
  '-', Math.max(...out.filter(l => l.modeParams.tideSpeed).map(l => l.modeParams.tideSpeed)));
console.log('survival 坚守范围:', Math.min(...out.filter(l => l.modeParams.holdTime).map(l => l.modeParams.holdTime)),
  '-', Math.max(...out.filter(l => l.modeParams.holdTime).map(l => l.modeParams.holdTime)));
console.log('hint 唯一数:', new Set(out.map(l => l.hint)).size);
