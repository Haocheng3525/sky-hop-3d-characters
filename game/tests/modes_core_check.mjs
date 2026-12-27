// 多玩法类型 CORE 自检（无浏览器）：6 种模式胜负条件、锁门/解锁、复合模式、46 关数据
// 执行：node tests/modes_core_check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const m = html.match(/\/\/ === CORE START ===([\s\S]*?)\/\/ === CORE END ===/);
assert.ok(m, '未找到 CORE 段');
const CORE = new Function(m[1] + '\nreturn { CONFIG, MODES, LEVELS, createLevelState, stepPhysics };')();
const R = [];
function check(name, fn) {
  try { const info = fn(); R.push({ name, ok: true, info: info || '' }); }
  catch (e) { R.push({ name, ok: false, info: e.message }); }
}
const IN = (o = {}) => Object.assign({ left: false, right: false, jumpHeld: false, dash: false }, o);
function makeLevel(over = {}) {
  const lv = Object.assign({
    id: 900, name: '测试关卡', hint: '测试', width: 3000, spawn: { x: 40, y: 426 },
    platforms: [{ x: 0, y: 460, w: 3000, h: 80, type: 'ground' }],
    spikes: [], stars: [], monsters: [], falling: [], exit: { x: 2990, y: 460 }
  }, over);
  CORE.LEVELS.push(lv);
  return CORE.LEVELS.length - 1;
}
function step(st, n, input = IN()) { let ev; for (let i = 0; i < n; i++) { ev = CORE.stepPhysics(st, input); if (st.result) break; } return ev; }
function teleport(st, x, y) { st.player.x = x; st.player.y = y === undefined ? st.player.y : y; st.player.vx = 0; st.player.vy = 0; st.prevPlayerPos = { x, y: st.player.y }; }

// 1) 46 关模式与参数分布
check('46 关六模式分布与参数合法', () => {
  const ls = CORE.LEVELS.slice(0, 46);
  assert.equal(ls.length, 46);
  const dist = {};
  ls.forEach(l => { dist[l.mode] = (dist[l.mode] || 0) + 1; assert.ok(CORE.MODES[l.mode]); assert.ok(l.modeParams); });
  assert.deepEqual(dist, { classic: 9, race: 10, escape: 6, purge: 8, puzzle: 5, survival: 8 });
  let maxRun = 1, run = 1;
  for (let i = 1; i < ls.length; i++) {
    run = ls[i].mode === ls[i - 1].mode ? run + 1 : 1;
    maxRun = Math.max(maxRun, run);
  }
  assert.ok(maxRun <= 2, `连续同模式最长 ${maxRun} 应 <=2`);
  assert.equal(new Set(ls.map(l => l.hint)).size, 46, 'hint 应逐关唯一');
  const races = ls.filter(l => l.mode === 'race').map(l => l.modeParams.timeLimit);
  assert.ok(Math.min(...races) >= 18 && Math.max(...races) <= 32);
  const esc = ls.filter(l => l.modeParams.tideSpeed).map(l => l.modeParams.tideSpeed);
  assert.ok(Math.max(...esc) <= 180, '含机关关的星蚀速度应 <=180');
  const holds = ls.filter(l => l.modeParams.holdTime).map(l => l.modeParams.holdTime);
  assert.ok(Math.min(...holds) >= 18 && Math.max(...holds) <= 32);
  const runes = ls.filter(l => l.mode === 'puzzle');
  assert.ok(runes.every(l => l.runes.length >= 3 && l.runes.length <= 5));
  const purges = ls.filter(l => l.mode === 'purge');
  assert.ok(purges.every(l => l.modeParams.requiredKills >= 1));
  return JSON.stringify(dist);
});

// 2) 限时竞速：倒计时递减，超时 diedBy='timeout'
check('限时竞速：倒计时与超时失败', () => {
  const idx = makeLevel({ mode: 'race', modeParams: { timeLimit: 0.4, warnAt: 5 } });
  const st = CORE.createLevelState(idx);
  assert.equal(st.timeLimit, 0.4);
  step(st, 10);
  assert.ok(st.timeLeft < 0.4 && st.timeLeft > 0);
  const ev = step(st, 30);
  assert.equal(ev.died, 'timeout');
  assert.equal(ev.diedBy, 'timeout');
  assert.equal(st.result, 'failed');
  return `timeLeft=${st.timeLeft.toFixed(2)}s diedBy=${ev.diedBy}`;
});

// 3) 星蚀逃生：星蚀潮推进并追上失败；护盾保命把潮压回安全距离
check('星蚀逃生：星蚀潮推进、追上判负与护盾回退', () => {
  const idx = makeLevel({ mode: 'escape', modeParams: { tideSpeed: 150 } });
  const st = CORE.createLevelState(idx);
  const x0 = st.tideX;
  step(st, 60);   // 含 1s 起步宽限
  assert.ok(st.tideX > x0, '星蚀潮应推进');
  teleport(st, 40, 426);
  st.tideX = st.player.x - 20;
  const ev = step(st, 30);
  assert.equal(ev.diedBy, 'eclipse_tide', '停下应被追上');
  // 护盾保命时星蚀潮应回退到新安全点之后
  const st2 = CORE.createLevelState(idx);
  st2.shield = 1; st2.safeX = 600; st2.safeY = 426;
  st2.tideX = 680;
  const ev2 = CORE.stepPhysics(st2, IN());
  assert.equal(ev2.shielded, true);
  assert.ok(st2.tideX <= 600 - 340 + 1, `潮水应回退，实际 ${st2.tideX}`);
  assert.equal(st2.result, null);
  return `tideSpeed=150, 护盾回退 tideX=${st2.tideX.toFixed(0)}`;
});

// 4) 怪兽清剿：未达标锁终点，达标解锁后可通关
check('怪兽清剿：击杀达标解锁终点', () => {
  const idx = makeLevel({
    mode: 'purge', modeParams: { requiredKills: 1 },
    monsters: [{ x: 200, y: 430, w: 34, h: 30, kind: 'walker', minX: 190, maxX: 210, speed: 0, baseY: 430, amp: 0, phase: 0 }]
  });
  const st = CORE.createLevelState(idx);
  assert.equal(st.exitLocked, true);
  teleport(st, 2990, 426);
  step(st, 3);
  assert.equal(st.result, null, '未清怪时不能通关');
  // 回到怪兽位置冲刺撞碎
  teleport(st, 150, 426);
  let ev;
  for (let i = 0; i < 12; i++) { ev = CORE.stepPhysics(st, IN({ right: true, dash: true })); if (ev.exitOpen) break; }
  assert.equal(ev.exitOpen, true);
  assert.equal(st.exitLocked, false);
  assert.ok(st.kills >= 1);
  teleport(st, 2990, 426);
  const ev2 = CORE.stepPhysics(st, IN());
  assert.equal(ev2.cleared, true);
  return `kills=${st.kills} exitOpen->cleared`;
});

// 5) 符文解谜：全亮才解锁终点
check('符文解谜：逐枚点亮后解锁终点', () => {
  const idx = makeLevel({
    mode: 'puzzle', modeParams: { runeCount: 2 },
    runes: [{ x: 130, y: 430 }, { x: 900, y: 430 }]
  });
  const st = CORE.createLevelState(idx);
  assert.equal(st.exitLocked, true);
  let ev1;
  for (let i = 0; i < 20 && !(ev1 && ev1.rune); i++) ev1 = CORE.stepPhysics(st, IN({ right: true }));
  assert.equal(ev1.rune, 1);
  assert.equal(st.exitLocked, true, '只亮 1 枚仍应锁门');
  teleport(st, 890, 426);
  const ev2 = CORE.stepPhysics(st, IN({ right: true }));
  assert.equal(ev2.rune, 1);
  assert.equal(ev2.exitOpen, true);
  assert.equal(st.exitLocked, false);
  teleport(st, 2990, 426);
  assert.equal(CORE.stepPhysics(st, IN()).cleared, true);
  return `runes=2, exitOpen->cleared`;
});

// 6) 星核坚守：进入光环启动、刷怪、坚守结束直接通关
check('星核坚守：光环触发、兽潮刷怪与坚守通关', () => {
  const idx = makeLevel({
    mode: 'survival', modeParams: { holdTime: 3.0, arenaX: 300, arenaW: 480, waveSec: 6 }
  });
  const st = CORE.createLevelState(idx);
  assert.equal(st.holdArmed, false);
  assert.equal(st.exitLocked, true);
  teleport(st, 320, 426);
  let spawned = false;
  for (let i = 0; i < 210; i++) {
    const ev = CORE.stepPhysics(st, IN());
    if (ev.spawned) spawned = true;
    if (ev.cleared) break;
  }
  assert.equal(st.holdArmed, true);
  assert.ok(spawned, '坚守期间应刷出兽潮');
  assert.equal(st.result, 'cleared');
  assert.ok(st.beasts.length > 0);
  return `spawned=${st.spawned} beasts=${st.beasts.length} cleared`;
});

// 7) 复合模式：竞速 + 星蚀双压
check('复合模式：L21 同时受倒计时与星蚀约束', () => {
  const lv = CORE.LEVELS[20];
  assert.equal(lv.mode, 'race');
  assert.ok(lv.modeParams.timeLimit > 0 && lv.modeParams.tideSpeed > 0);
  const st = CORE.createLevelState(20);
  assert.equal(st.timeLimit, lv.modeParams.timeLimit);
  assert.equal(st.tideSpeed, lv.modeParams.tideSpeed);
  st.tideX = -5000;   // 隔离星蚀，单独验证倒计时上限
  const ev = step(st, 1800, IN()); // 静止至超时
  assert.equal(ev.diedBy, 'timeout');
  return `L21 timeLimit=${st.timeLimit}s tideSpeed=${st.tideSpeed}`;
});

// 8) 经典模式 L1 保持原有通关规则
check('经典模式 L1 到达终点旗正常通关', () => {
  const st = CORE.createLevelState(0);
  assert.equal(st.mode, 'classic');
  assert.equal(st.exitLocked, false);
  teleport(st, CORE.LEVELS[0].exit.x, 426);
  const ev = CORE.stepPhysics(st, IN());
  assert.equal(ev.cleared, true);
  return 'classic cleared';
});

// 9) 运行时状态不污染 LEVELS
check('模式运行时状态不污染 LEVELS 定义', () => {
  const before = CORE.LEVELS[5].beasts.length;
  const st = CORE.createLevelState(5);
  st.beasts.push({ alive: true });
  st.level.beasts.push({ kind: 'patrol', armDelay: 0 });
  assert.equal(CORE.LEVELS[5].beasts.length, before);
  assert.equal(CORE.LEVELS[5].runes, undefined);
  return 'LEVELS immutable';
});

let pass = 0;
for (const r of R) { console.log(`[${r.ok ? 'PASS' : 'FAIL'}] ${r.name} :: ${r.info}`); if (r.ok) pass++; }
console.log(`\n多玩法 CORE 自检：${pass}/${R.length} 通过`);
if (pass !== R.length) process.exitCode = 1;
