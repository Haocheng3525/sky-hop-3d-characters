// SH-10 无头逻辑自检：从 index.html 抽取 CORE 段，用同一套核心物理函数验证
// 执行：node tests/selfcheck.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const m = html.match(/\/\/ === CORE START ===([\s\S]*?)\/\/ === CORE END ===/);
assert.ok(m, '未找到 CORE 段标记');
const CORE = new Function(m[1] + '\nreturn { CONFIG, LEVELS, createLevelState, stepPhysics, computePlatformRect, distPointToSweptAABB, getSpikeTriangles, getSpikeHitbox, getFinishTrigger, computeMonsterRect, computeFallingRect, insetRect };')();
console.log('[OK] CORE 段 new Function 语法校验通过');

// 1. CONFIG 终值
assert.equal(JSON.parse(JSON.stringify(CORE.CONFIG)).physics.moveSpeed, 240);
assert.equal(CORE.CONFIG.physics.gravity, 1500);
assert.equal(CORE.CONFIG.physics.jumpVelocity, 600);
assert.equal(CORE.CONFIG.physics.jumpCutFactor, 0.5);
assert.equal(CORE.CONFIG.physics.coyoteTime, 0.10);
assert.equal(CORE.CONFIG.physics.jumpBuffer, 0.12);
assert.equal(CORE.CONFIG.physics.maxFallSpeed, 900);
assert.equal(CORE.CONFIG.physics.fixedDt, 1 / 60);
assert.equal(CORE.CONFIG.physics.maxFrameDt, 0.05);
assert.equal(CORE.CONFIG.judgment.starPickupTolerance, 16);
assert.deepEqual(CORE.CONFIG.judgment.spikeHitboxInset, [3, 4, 3, 0]);
assert.equal(CORE.CONFIG.judgment.finishTriggerWidth, 40);
assert.equal(CORE.CONFIG.judgment.finishTriggerHeight, 82);
// SH-15：难度提升，时间目标 T_par = round(36 + width/68)，共 46 项
const src = JSON.parse(fs.readFileSync(path.join(root, 'docs', '01-levels-46-v2.json'), 'utf8'));
const PAR46 = src.meta.parSeconds;
assert.equal(PAR46.length, 46, '时间目标应为 46 项');
assert.equal(PAR46.reduce((a, b) => a + b, 0), 4012, '46 项时间目标合计 4012s');
assert.equal(Math.max(...PAR46), 114, '最大时间目标 114s');
assert.equal(Math.min(...PAR46), 67, '最小时间目标 67s');
assert.equal(CORE.CONFIG.scoring.timeBonusCap, 600, '长关卡时间奖励上限 600');
assert.equal(CORE.CONFIG.scoring.stompPoints, 150, '踩头怪兽得分 150');
assert.deepEqual(CORE.CONFIG.scoring.levelParSeconds, PAR46);
assert.ok(CORE.CONFIG.hazards && CORE.CONFIG.hazards.walker && CORE.CONFIG.hazards.flyer && CORE.CONFIG.hazards.falling,
  '应包含怪兽/天降陷阱数值契约');
console.log('[OK] CONFIG 终值与 SH-02 §2.1 + SH-14 二段跳 + SH-15 hazards 一致，levelParSeconds 46 项 / cap=600');

// 2. 内嵌关卡数据与源 JSON 完全一致（SH-15 每关玩法不同 + 怪兽 + 天降陷阱）
assert.equal(src.levels.length, 46, '源 JSON 应为 46 关');
assert.equal(CORE.LEVELS.length, 46, '内嵌应为 46 关');
assert.deepEqual(CORE.LEVELS, src.levels, '内嵌 LEVELS 必须与 01-levels-46-v2.json 的 levels 完全一致');
const starTotal = CORE.LEVELS.reduce((n, lv) => n + lv.stars.length, 0);
assert.equal(starTotal, 1585, '46 关总星数应为 1585');
assert.ok(new Set(CORE.LEVELS.map(l => l.hint)).size >= 25, '每关玩法不同：hint 应逐关差异化');
assert.ok(new Set(src.meta.perLevelLayout.map(l => l.mechanics.join(','))).size >= 20, '玩法配方应多样');
const walkers = CORE.LEVELS.reduce((n, lv) => n + lv.monsters.filter(m => m.kind === 'walker').length, 0);
const flyers = CORE.LEVELS.reduce((n, lv) => n + lv.monsters.filter(m => m.kind === 'flyer').length, 0);
const fallings = CORE.LEVELS.reduce((n, lv) => n + lv.falling.length, 0);
assert.equal(walkers, 54, '巡逻怪总数应为 54');
assert.equal(flyers, 45, '飞行怪总数应为 45');
assert.equal(fallings, 62, '天降陷阱总数应为 62');
assert.equal(CORE.LEVELS.some(lv => lv.platforms.some(p => p.type === 'moving' || p.moveX || p.moveY)),
  false, '不应有移动平台');
const widths = CORE.LEVELS.map(l => l.width);
assert.ok(Math.min(...widths) >= 2100 && Math.max(...widths) >= 5000,
  `关卡宽度须为长赛道，实测 ${Math.min(...widths)}~${Math.max(...widths)}`);
assert.equal(new Set(widths).size >= 40, true, '各关宽度应互不相同');
assert.equal(new Set(CORE.LEVELS.map(l => l.platforms.map(p => `${p.x},${p.y},${p.w}`).join('|'))).size,
  46, '每关平台序列必须互不相同');
for (const lv of CORE.LEVELS) {
  const last = lv.platforms[lv.platforms.length - 1];
  assert.equal(lv.width, last.x + last.w, `第 ${lv.id} 关 width 应等于末平台右端`);
  assert.ok(lv.exit.x <= lv.width, `第 ${lv.id} 关终点不能越界`);
}
console.log(`[OK] 内嵌 LEVELS === docs/01-levels-46-v2.json（46 关 / ${starTotal} 星 / 巡逻怪 ${walkers} / 飞行怪 ${flyers} / 天降 ${fallings} / 宽度 ${Math.min(...widths)}~${Math.max(...widths)}）`);

// 3. 46 关 spawn 脚底落在实心平台顶面
for (let i = 0; i < CORE.LEVELS.length; i++) {
  const lv = CORE.LEVELS[i];
  const foot = lv.spawn.y + CORE.CONFIG.player.height;
  const p0 = lv.platforms[0];
  assert.equal(foot, p0.y, `第 ${i + 1} 关脚底 ${foot} 应等于 P0 顶面 ${p0.y}`);
  assert.ok(lv.spawn.x >= p0.x && lv.spawn.x + CORE.CONFIG.player.width <= p0.x + p0.w,
    `第 ${i + 1} 关出生水平须落在 P0 内`);
  assert.ok(p0.h >= 16, `第 ${i + 1} 关 P0 厚度须 ≥16px 防隧穿`);
}
console.log('[OK] 46 关 spawn 脚底均落在 P0 实心顶面，平台厚度≥16px');

// 追加纯平测试跑道（仍使用同一套核心函数）
CORE.LEVELS.push({
  id: 99, name: '测试平面', spawn: { x: 50, y: 426 },
  platforms: [{ x: 0, y: 460, w: 960, h: 80, type: 'ground' }],
  spikes: [], stars: [], exit: { x: 9999, y: 460 }
});
function settle(st) { for (let i = 0; i < 4; i++) CORE.stepPhysics(st, { left: false, right: false, jumpHeld: false }); }

// 4. 起跳最大高度 ≈120px
const stH = CORE.createLevelState(CORE.LEVELS.length - 1);
settle(stH);
assert.equal(stH.player.onGround, true);
const y0 = stH.player.y;
let minY = y0;
CORE.stepPhysics(stH, { left: false, right: false, jumpHeld: true });
for (let i = 0; i < 60; i++) {
  CORE.stepPhysics(stH, { left: false, right: false, jumpHeld: true });
  minY = Math.min(minY, stH.player.y);
}
const height = y0 - minY;
assert.ok(Math.abs(height - 120) <= 1.0, `最大跳高应≈120px，实测 ${height}`);
console.log('[OK] 起跳最大高度 =', height.toFixed(3), 'px（预期 ≈120px）');

// 5. 完整跳跃跨度 ≈192px
const stS = CORE.createLevelState(CORE.LEVELS.length - 1);
settle(stS);
const x0 = stS.player.x, baseY = stS.player.y;
CORE.stepPhysics(stS, { left: false, right: true, jumpHeld: true });
let steps = 0;
while (steps < 120) {
  CORE.stepPhysics(stS, { left: false, right: true, jumpHeld: true });
  steps++;
  if (steps > 4 && stS.player.onGround && Math.abs(stS.player.y - baseY) < 0.5) break;
}
const span = stS.player.x - x0;
assert.ok(Math.abs(span - 192) <= 4.0, `完整跳跃跨度应≈192px，实测 ${span}`);
console.log('[OK] 完整跳跃跨度 =', span.toFixed(3), 'px（预期 ≈192px，飞行', steps, '步）');

// 6. 判定口径几何
assert.ok(CORE.distPointToSweptAABB(100, 430, 80, 440, 84, 440, 28, 34) <= 16);
const t = CORE.getSpikeTriangles({ x: 170, y: 440, w: 40, h: 20 });
assert.deepEqual(t.map(v => [v.x, v.y, v.w, v.h]), [[171, 438, 18, 22], [191, 438, 18, 22]]);
const hb = CORE.getSpikeHitbox(t[0]);
assert.deepEqual([hb.w, hb.h], [12, 18]);
const fin = CORE.getFinishTrigger({ x: 900, y: 460 });
assert.deepEqual([fin.x, fin.y, fin.w, fin.h], [880, 378, 40, 82]);
console.log('[OK] 扫掠拾取/尖刺 [3,4,3,0]=12×18/终点 40×82 口径一致');

// 7. SH-15 怪兽/天降陷阱纯函数自检
const wm = CORE.computeMonsterRect({ kind:'walker', minX:100, maxX:260, speed:80, phase:0, w:34, h:30, y:430 }, 0);
assert.ok(wm.x >= 100 && wm.x <= 260, 'walker 位置须在巡逻区间内');
const fm = CORE.computeMonsterRect({ kind:'flyer', minX:200, maxX:340, baseY:300, amp:30, speed:.6, phase:0, w:36, h:28, y:300 }, .5);
assert.ok(Math.abs(fm.y - 300) <= 30 + 1e-6, 'flyer 高度须在振幅内');
const fd = { x:400, y:428, w:32, h:32, kind:'rock', period:3.0, phase:0, warn:0.75, dropSpeed:620 };
const phases = [0.2, 0.9, 1.3, 2.0].map(tt => CORE.computeFallingRect(fd, tt).phase);
assert.deepEqual(phases, ['warn', 'drop', 'rest', 'idle'], '天降陷阱阶段顺序 warn→drop→rest→idle');
assert.equal(CORE.computeFallingRect(fd, 0.2).active, false, '预警阶段必须安全无碰撞');
console.log('[OK] SH-15 巡逻怪/飞行怪/天降陷阱阶段与命中盒口径一致');

console.log('\n自检合计失败项: 0');
