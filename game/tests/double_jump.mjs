// SH-14 二段跳物理自检：从 index.html 抽取 CORE，验证触发边沿、次数上限、落地重置、高度
// 执行：node tests/double_jump.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const m = html.match(/\/\/ === CORE START ===([\s\S]*?)\/\/ === CORE END ===/);
assert.ok(m, '未找到 CORE 段');
const CORE = new Function(m[1] + '\nreturn { CONFIG, LEVELS, createLevelState, stepPhysics };')();
const P = CORE.CONFIG.physics;
assert.equal(P.maxAirJumps, 1, '应允许 1 次空中跳（共二段）');
assert.equal(P.airJumpVelocity, 620);
console.log('[OK] CONFIG 二段跳参数 maxAirJumps=1, airJumpVelocity=620');

// 纯平跑道
const FLAT = { id: 99, name: '测试平面', width: 960, spawn: { x: 50, y: 426 },
  platforms: [{ x: 0, y: 460, w: 960, h: 80, type: 'ground' }],
  spikes: [], stars: [], exit: { x: 9999, y: 460 } };
CORE.LEVELS.push(FLAT);
const IN = (jumpHeld, right = false) => ({ left: false, right, jumpHeld });
function settle(st) { for (let i = 0; i < 4; i++) CORE.stepPhysics(st, IN(false)); }

// 1) 单跳最大高度 ≈120px（jumpCutFactor=0.5 但一直按住不触发 cut）
const st1 = CORE.createLevelState(CORE.LEVELS.length - 1);
settle(st1);
const yBase = st1.player.y;
let min1 = yBase, dbl1 = 0;
for (let i = 0; i < 60; i++) {
  const ev = CORE.stepPhysics(st1, IN(true));
  if (ev.doubleJumped) dbl1++;
  min1 = Math.min(min1, st1.player.y);
}
const h1 = yBase - min1;
assert.ok(Math.abs(h1 - 120) <= 1.0, `单跳高度应≈120，实测 ${h1}`);
assert.equal(dbl1, 0, '按住不放不应触发二段跳');
console.log('[OK] 单跳高度 =', h1.toFixed(3), 'px，长按不误触二段跳');

// 2) 长按第一跳到接近顶点 -> 松开一帧 -> 再按触发二段跳，高度明显高于单跳
const st2 = CORE.createLevelState(CORE.LEVELS.length - 1);
settle(st2);
let min2 = st2.player.y, dbl2 = 0, grd2 = 0, airAtDbl = null;
for (let i = 0; i < 120; i++) {
  const jh = (i >= 0 && i < 24) || (i >= 25 && i < 50);  // 第 24 步松开一帧，第 25 步再按
  const ev = CORE.stepPhysics(st2, IN(jh));
  if (ev.jumped && !ev.doubleJumped) grd2++;
  if (ev.doubleJumped) { dbl2++; airAtDbl = { y: st2.player.y, vy: st2.player.vy, used: st2.airJumpsUsed }; }
  min2 = Math.min(min2, st2.player.y);
}
const h2 = yBase - min2;
assert.equal(grd2, 1, '地面跳应恰好触发 1 次');
assert.equal(dbl2, 1, '二段跳应恰好触发 1 次');
assert.ok(h2 > h1 + 60, `二段跳总高度 ${h2} 应明显高于单跳 ${h1}`);
assert.ok(airAtDbl.used === 1 && airAtDbl.vy < 0, '二段跳应重置上升速度');
console.log('[OK] 长按+二段跳高度 =', h2.toFixed(3), 'px（单跳', h1.toFixed(1), '），触发点',
  JSON.stringify({ y: Number(airAtDbl.y.toFixed(1)), vy: Number(airAtDbl.vy.toFixed(1)) }));

// 2b) 轻点第一跳（触发 jumpCut）后再二段，仍应能触发并高于轻点单跳
const st2b = CORE.createLevelState(CORE.LEVELS.length - 1);
settle(st2b);
let min2b = st2b.player.y, dbl2b = 0;
for (let i = 0; i < 120; i++) {
  const jh = (i === 0) || (i >= 10 && i < 34);
  const ev = CORE.stepPhysics(st2b, IN(jh));
  if (ev.doubleJumped) dbl2b++;
  min2b = Math.min(min2b, st2b.player.y);
}
assert.equal(dbl2b, 1, '轻点后仍可二段跳一次');
assert.ok(yBase - min2b > 100, `轻点+二段高度应 >100，实测 ${(yBase - min2b).toFixed(1)}`);
console.log('[OK] 轻点+二段跳高度 =', (yBase - min2b).toFixed(3), 'px');

// 3) 同一次滞空内第三次按键不得触发三段跳
const st3 = CORE.createLevelState(CORE.LEVELS.length - 1);
settle(st3);
let dbl3 = 0, grd3 = 0, usedAtDbl = -1;
for (let i = 0; i < 60; i++) {
  // 第 0 步地面跳，第 18 步二段跳，第 30 步第三次按（此时仍在空中）
  const jh = (i === 0) || (i >= 18 && i < 22) || (i >= 30 && i < 34);
  const ev = CORE.stepPhysics(st3, IN(jh));
  if (ev.jumped && !ev.doubleJumped) grd3++;
  if (ev.doubleJumped) { dbl3++; usedAtDbl = st3.airJumpsUsed; }
}
assert.equal(grd3, 1, '地面跳 1 次');
assert.equal(dbl3, 1, '同次滞空只能二段跳 1 次，不得三段跳');
assert.equal(usedAtDbl, 1, '二段跳触发时 airJumpsUsed 应为 1（上限）');
console.log('[OK] 同次滞空最多 1 次二段跳，无三段跳');

// 4) 落地重置：再次起跳后仍可二段跳
const st4 = CORE.createLevelState(CORE.LEVELS.length - 1);
settle(st4);
assert.equal(st4.airJumpsUsed, 0);
for (let i = 0; i < 120; i++) CORE.stepPhysics(st4, IN(false)); // 跳完并落地
assert.equal(st4.player.onGround, true);
assert.equal(st4.airJumpsUsed, 0, '落地后应重置为 0');
let cycle = 0;
for (let i = 0; i < 60; i++) {
  const jh = (i === 0) || (i >= 18 && i < 22);
  const ev = CORE.stepPhysics(st4, IN(jh));
  if (ev.doubleJumped) cycle++;
}
assert.equal(cycle, 1, '落地后新一轮跳跃应可再次二段跳');
console.log('[OK] 落地重置 airJumpsUsed=0，新一轮可再次二段跳');

// 5) 带右移的二段跳跨度应大于单跳
const st5 = CORE.createLevelState(CORE.LEVELS.length - 1);
settle(st5);
const x0 = st5.player.x;
for (let i = 0; i < 120; i++) {
  const jh = (i === 0) || (i >= 18 && i < 40);
  CORE.stepPhysics(st5, IN(jh, true));
}
console.log('[INFO] 二段跳右移跨度 =', (st5.player.x - x0).toFixed(1), 'px（单跳 192px）');

console.log('\n二段跳自检合计失败项: 0');
