// 为 46 关确定性注入「金冠星」(2–3 枚/关) 与「星之护盾」(1 枚/关)：只写 goldStars / shieldStars 两个字段，
// 不改动原有平台/尖刺/星星/怪物/出口。
// 关键：CORE 在运行时会按确定性哈希重排平台高度并挂接机关（弹跳板/消失平台/轨道/梯子…），
// 因此这里先用 CORE 同一套代码跑出「运行时平台位置」，再在其上方布置拾取物，
// 并确保拾取物不会嵌进任何平台块（含上方悬空平台），且单跳/二段跳可达。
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

// 跑一遍 CORE 得到运行时的平台/机关布局（确定性，无随机）
const cm = html.match(/\/\/ === CORE START ===([\s\S]*?)\/\/ === CORE END ===/);
if (!cm) throw new Error('CORE not found');
const CORE = new Function(cm[1] + '\nreturn { LEVELS };')();
if (CORE.LEVELS.length !== levels.length) throw new Error('runtime levels mismatch');

function hash(n, k) { const v = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }

const out = levels.map((raw, li) => {
  const lv = CORE.LEVELS[li];               // 运行时数据：平台 y 已重排、机关已挂接
  const plats = lv.platforms || [];
  const spikes = lv.spikes || [];
  const nearSpike = (x, pad = 58) => spikes.some(s => x > s.x - pad && x < s.x + s.w + pad);
  const badEdge = (x) => x < 46 || x > (lv.width || 960) - 90 ||
    Math.abs(x - (lv.spawn?.x ?? 0)) < 90 || Math.abs(x - (lv.exit?.x ?? 0)) < 100;
  // 拾取物不能落进任何平台块（含上方悬空平台），否则会被地形遮住/无法拾取
  const hitsPlat = (cx, y) => plats.some(q => cx > q.x - 24 && cx < q.x + q.w + 24 && y > q.y - 26 && y < q.y + q.h + 26);
  const liftOut = (pt) => { let g = 0; while (hitsPlat(pt.x, pt.y) && pt.y > 60 && g++ < 8) pt.y -= 36; return pt; };
  // 候选平台：避开出生/终点平台、机关平台（弹跳/消失/轨道/翻转）与过窄平台
  const cand = [];
  for (let pi = 1; pi < plats.length - 1; pi++) {
    const p = plats[pi];
    if ((p.w || 0) < 86) continue;
    if (p.mech) continue;
    cand.push(pi);
  }
  if (!cand.length) for (let pi = 1; pi < plats.length - 1; pi++) cand.push(pi);
  if (!cand.length) for (let pi = 0; pi < plats.length; pi++) cand.push(pi);

  const pickFrom = (frac, excl) => {
    const avail = cand.filter(i => !excl.includes(i));
    if (!avail.length) return cand[Math.min(cand.length - 1, Math.floor(frac * (cand.length - 1)))];
    return avail[Math.min(avail.length - 1, Math.max(0, Math.round(frac * (avail.length - 1))))];
  };

  const used = [];
  const gold = [];
  const nGold = li < 14 ? 2 : 3;
  const fracs = nGold === 2 ? [0.34, 0.72] : [0.24, 0.52, 0.8];
  for (let k = 0; k < nGold; k++) {
    let placed = null;
    const first = pickFrom(fracs[k], used);
    const start = cand.indexOf(first);
    for (let tries = 0; tries < cand.length && !placed; tries++) {
      const pi = cand[(start + tries) % cand.length];
      const p = plats[pi];
      const cx = p.x + p.w * (0.34 + 0.32 * hash(li * 13 + k, pi));
      const pt = { x: Math.round(cx), y: Math.round(p.y - 84 - (k % 2) * 10) };
      const clear = !nearSpike(cx) && !badEdge(cx) && gold.every(g => Math.abs(g.x - cx) > 160) &&
        cx > p.x + 12 && cx < p.x + p.w - 12 && !hitsPlat(pt.x, pt.y) && pt.y > 90;
      if (clear) { placed = pt; used.push(pi); }
    }
    if (!placed) {
      // 兜底：遍历所有候选平台并尝试多个横向位置，仍避开尖刺与平台块；逐级放宽与已有金冠星的间距
      for (const gap of [160, 100, 48]) {
        for (let q = 0; q < cand.length && !placed; q++) {
          const p = plats[cand[q]];
          for (const f of [0.5, 0.32, 0.68, 0.22, 0.78, 0.42, 0.58]) {
            const cx = p.x + p.w * f;
            const pt = { x: Math.round(cx), y: Math.round(p.y - 84 - (k % 2) * 10) };
            if (cx < p.x + 12 || cx > p.x + p.w - 12) continue;
            if (nearSpike(cx, 50) || badEdge(cx) || hitsPlat(pt.x, pt.y) || pt.y <= 90) continue;
            if (!gold.every(g => Math.abs(g.x - pt.x) > gap)) continue;
            placed = pt; break;
          }
        }
        if (placed) break;
      }
    }
    if (!placed) {
      const p = plats[cand[cand.length - 1]];
      placed = liftOut({ x: Math.round(Math.min(lv.width - 100, Math.max(60, p.x + p.w / 2))), y: Math.round(p.y - 84) });
    }
    gold.push(placed);
  }

  // 星之护盾：中段某平台上方 66px（需要小跳一下，但路线不绕远），必须避开尖刺正上方
  let shield = null;
  const sFrac = [0.44, 0.5, 0.38, 0.56, 0.32];
  const okShield = (p, f, pad) => {
    const cx = Math.round(p.x + p.w * f), y = Math.round(p.y - 66);
    return (cx >= p.x + 14 && cx <= p.x + p.w - 14 && !nearSpike(cx, pad) && !badEdge(cx) &&
      !hitsPlat(cx, y) && y > 90) ? { x: cx, y } : null;
  };
  for (let q = 0; q < cand.length && !shield; q++) {
    const pi = cand[Math.min(cand.length - 1, Math.floor(sFrac[q % sFrac.length] * (cand.length - 1)))];
    const p = plats[pi];
    const res = okShield(p, 0.42 + 0.16 * hash(li + 71, pi), 58);
    if (res && gold.every(g => Math.abs(g.x - res.x) > 46)) shield = res;
  }
  if (!shield) {
    // 放宽：遍历所有候选平台并尝试多个横向位置，仍避开尖刺与平台块
    for (const pad of [48, 28, 10]) {
      for (let q = 0; q < cand.length && !shield; q++) {
        const p = plats[cand[q]];
        for (const f of [0.5, 0.3, 0.7, 0.4, 0.62, 0.22, 0.78]) {
          const res = okShield(p, f, pad);
          if (res) { shield = res; break; }
        }
      }
      if (shield) break;
    }
  }
  if (!shield) shield = { x: Math.round(plats[cand[0]].x + plats[cand[0]].w * 0.5), y: Math.round(plats[cand[0]].y - 66) };

  return { ...raw, goldStars: gold, shieldStars: [shield] };
});

const body = out.map(l => JSON.stringify(l)).join(',\n');
const replaced = html.slice(0, a) + 'const LEVELS = [\n' + body + html.slice(b);
fs.writeFileSync(file, replaced);
console.log('updated', out.length, 'levels; gold total', out.reduce((n, l) => n + l.goldStars.length, 0), 'shield total', out.reduce((n, l) => n + l.shieldStars.length, 0));
console.log('L1', JSON.stringify(out[0].goldStars), JSON.stringify(out[0].shieldStars));
console.log('L46', JSON.stringify(out[45].goldStars), JSON.stringify(out[45].shieldStars));
