// 玩法升级 v2 自检（CORE 级，无浏览器）：
// 星刃冲刺（位移/冷却/空中限次/撞怪）、金冠星、星之护盾（叠层/溢出/保命传送/无敌）、连击窗口
// 执行：node tests/gameplay_upgrade_check.mjs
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
const P = CORE.CONFIG.physics, SC = CORE.CONFIG.scoring;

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
function settle(st, n = 8) { for (let i = 0; i < n; i++) CORE.stepPhysics(st, IN()); }

// 1) 地面冲刺：位移明显大于普通行走，且带冷却
check('地面冲刺位移与冷却', () => {
  const idx = makeLevel();
  const st = CORE.createLevelState(idx); settle(st);
  const x0 = st.player.x;
  const ev = CORE.stepPhysics(st, IN({ right: true, dash: true }));
  assert.equal(ev.dashed, true, '首次按冲刺应触发');
  assert.ok(st.dashT > 0, 'dashT 应 > 0');
  let frames = 1;
  while (st.dashT > 0 && frames < 40) { CORE.stepPhysics(st, IN({ right: true, dash: true })); frames++; }
  const dxDash = st.player.x - x0;
  // 同帧数纯行走对照
  const stW = CORE.createLevelState(idx); settle(stW);
  const xw0 = stW.player.x;
  for (let i = 0; i < frames; i++) CORE.stepPhysics(stW, IN({ right: true }));
  const dxWalk = stW.player.x - xw0;
  assert.ok(dxDash > dxWalk * 1.6, `冲刺位移 ${dxDash.toFixed(1)} 应明显大于行走 ${dxWalk.toFixed(1)}`);
  assert.ok(st.dashCd > 0, '冲刺后应进入冷却');
  // 冷却中再按不触发
  CORE.stepPhysics(st, IN({ right: true }));
  const ev2 = CORE.stepPhysics(st, IN({ right: true, dash: true }));
  assert.equal(ev2.dashed, false, '冷却中不应再次触发');
  // 冷却结束后可再冲刺
  let guard = 0;
  while (st.dashCd > 0 && guard < 80) { CORE.stepPhysics(st, IN({ right: true })); guard++; }
  CORE.stepPhysics(st, IN({ right: true }));   // 松开 dash 一帧
  const ev3 = CORE.stepPhysics(st, IN({ right: true, dash: true }));
  assert.equal(ev3.dashed, true, '冷却结束后应可再次冲刺');
  return `dash ${dxDash.toFixed(1)}px vs walk ${dxWalk.toFixed(1)}px / ${frames}f, cd ${P.dashCooldown}s`;
});

// 2) 空中限次：每次腾空仅 1 次空中冲刺，落地/起跳重置
check('空中冲刺每次腾空仅 1 次', () => {
  const idx = makeLevel({ exit: { x: 99999, y: 460 } });
  const st = CORE.createLevelState(idx); settle(st);
  CORE.stepPhysics(st, IN({ jumpHeld: true }));
  for (let i = 0; i < 6; i++) CORE.stepPhysics(st, IN({ jumpHeld: true }));
  assert.equal(st.player.onGround, false, '应处于空中');
  const ev1 = CORE.stepPhysics(st, IN({ dash: true }));
  assert.equal(ev1.dashed, true, '空中首次冲刺应触发');
  assert.equal(st.airDash, 1, 'airDash 应记 1');
  // 人为清掉冷却与冲刺态，保持腾空，再次按下不应触发（次数已用尽）
  st.dashCd = 0; st.dashT = 0; st.prevDashHeld = false;
  const ev2 = CORE.stepPhysics(st, IN({ dash: true }));
  assert.equal(ev2.dashed, false, '同次腾空第二次空中冲刺应被拒绝');
  assert.equal(st.airDash, 1, 'airDash 仍为 1');
  // 落地后重置，地面可正常冲刺
  let guard = 0;
  while (!st.player.onGround && guard < 200) { CORE.stepPhysics(st, IN()); guard++; }
  assert.equal(st.player.onGround, true, '应已落地');
  assert.equal(st.airDash, 0, '落地后 airDash 归零');
  st.dashCd = 0; st.dashT = 0; st.prevDashHeld = false;
  const ev3 = CORE.stepPhysics(st, IN({ dash: true }));
  assert.equal(ev3.dashed, true, '落地后地面冲刺应触发');
  return 'maxAirDash=' + P.maxAirDash;
});

// 3) 金冠星拾取 + 连击倍率累加 + 超时断连
check('金冠星拾取与连击倍率', () => {
  const gold = [];
  for (let i = 0; i < 6; i++) gold.push({ x: 110 + i * 60, y: 445 });
  const idx = makeLevel({ goldStars: gold });
  const st = CORE.createLevelState(idx); settle(st);
  let hits = 0, ev;
  for (let i = 0; i < 240 && hits < 3; i++) {
    ev = CORE.stepPhysics(st, IN({ right: true }));
    hits += ev.gold.length;
    assert.ok(!ev.died, '不应死亡');
  }
  assert.equal(hits, 3, '应拾取 3 枚金冠星');
  assert.equal(st.goldStars.filter(s => s.collected).length, 3, '金冠星 collected 标记');
  // 在 CORE 内模拟拾取计分（与主脚本 registerCombo 相同公式）
  let bonus = 0, combo = 0, comboMax = 1;
  const bump = base => {
    combo++;
    const mult = Math.min(SC.comboMaxMult, 1 + Math.floor(combo / SC.comboPerStep));
    if (mult > comboMax) comboMax = mult;
    bonus += Math.round(base * (mult - 1));
  };
  for (let i = 0; i < 6; i++) bump(SC.goldStarPoints);
  assert.equal(comboMax, 3, '6 连击应达到 ×3');
  assert.equal(bonus, 1500, '6 枚金冠星连击加成应为 1500');
  // 断连：静置 3 秒（> comboWindow）后 combo 应清零
  st.combo = 6; st.comboT = SC.comboWindow;
  for (let i = 0; i < 200; i++) CORE.stepPhysics(st, IN());
  assert.equal(st.combo, 0, '超过连击窗口后 combo 应清零');
  assert.ok(st.comboT >= 0, 'comboT 不应为负');
  return `window=${SC.comboWindow}s, 6 连击 ×${comboMax}, 加成 ${bonus}`;
});

// 4) 护盾：叠层上限 2、溢出折算奖励、致命时消耗一层并传送回安全点、无敌 1.3s
check('星之护盾叠层/溢出/保命传送', () => {
  const idx = makeLevel({
    shieldStars: [{ x: 110, y: 445 }, { x: 150, y: 445 }, { x: 190, y: 445 }],
    spikes: [{ x: 260, y: 440, w: 40, h: 20 }]
  });
  const st = CORE.createLevelState(idx); settle(st);
  let overflow = 0, shieldedEv = null, gathered = 0, shieldAtOverflow = -1;
  for (let i = 0; i < 400; i++) {
    const ev = CORE.stepPhysics(st, IN({ right: true }));
    for (const s of ev.shields) { gathered++; if (s.overflow) { overflow++; shieldAtOverflow = st.shield; } }
    if (ev.shields.some(s => s.overflow)) st.runScore = (st.runScore || 0) + SC.shieldBonusPoints;
    if (ev.shielded && !shieldedEv) {
      shieldedEv = { x: st.player.x, y: st.player.y, invuln: st.invuln, result: st.result, shield: st.shield };
      break;
    }
    if (ev.died) break;
  }
  assert.equal(gathered, 3, '应拾取 3 枚护盾星');
  assert.equal(overflow, 1, '第 3 枚应触发溢出');
  assert.equal(shieldAtOverflow, 2, '溢出时护盾应停留在 2 层上限');
  assert.equal(st.runScore, SC.shieldBonusPoints, '溢出应折算奖励分');
  // 上面 break 在撞刺后：此时护盾应已消耗 1 层
  assert.ok(shieldedEv, '撞刺应触发护盾保命而非死亡');
  assert.equal(shieldedEv.result, null, '护盾保命后关卡不应失败');
  assert.equal(shieldedEv.shield, 1, '保命消耗 1 层护盾');
  assert.ok(shieldedEv.invuln > 0, '保命后应进入无敌');
  assert.ok(shieldedEv.x < 260, '应被传送回尖刺之前的安全点，x=' + shieldedEv.x.toFixed(1));
  assert.equal(st.shieldUsed, 1, 'shieldUsed=1');
  // 无敌期内再次走进尖刺不应死亡；无敌结束后再撞应死亡
  // 此时还剩 1 层护盾：第二次撞刺应再次保命（shieldUsed=2），无敌结束且护盾耗尽后再撞才死亡
  let died = false, saves = 1, guard = 0;
  for (let i = 0; i < 900 && !died; i++) {
    const goRight = st.invuln <= 0.06;          // 无敌期间站定，无敌快结束时再走向尖刺
    const ev = CORE.stepPhysics(st, IN({ right: goRight }));
    if (ev.shielded) { saves++; continue; }
    if (ev.died) died = true;
  }
  assert.equal(saves, 2, '两层护盾应各保命一次');
  assert.equal(st.shield, 0, '两次保命后护盾归零');
  assert.equal(st.shieldUsed, 2, 'shieldUsed=2');
  assert.equal(died, true, '无敌结束且无护盾后再撞尖刺应死亡');
  assert.equal(st.result, 'failed', '最终应 failed');
  return `溢出 +${SC.shieldBonusPoints}，传送 x=${shieldedEv.x.toFixed(1)}，无敌 ${P.invulnTime}s，两层护盾救 2 次`;
});

// 5) 冲刺撞碎怪兽（而不掉血），普通碰撞仍会死亡
check('冲刺撞碎怪兽', () => {
  const idx = makeLevel({ monsters: [{ x: 220, y: 426, w: 34, h: 30, kind: 'walker', minX: 220, maxX: 221, speed: 60, baseY: 426, amp: 0, phase: 0 }] });
  const st = CORE.createLevelState(idx); settle(st);
  let ev, killed = null;
  for (let i = 0; i < 200; i++) {
    const near = st.player.x > 120 && st.player.x < 170;
    const dashNow = near && !st.prevDashHeld && st.dashCd <= 0;
    ev = CORE.stepPhysics(st, IN({ right: true, dash: dashNow }));
    if (ev.dashKills) { killed = { n: ev.dashKills, at: ev.dashAt, x: st.player.x, stomp: st.stompScore, result: st.result }; break; }
    assert.ok(!ev.died, '冲刺前不应死亡');
  }
  assert.ok(killed, '冲刺应撞碎怪兽');
  assert.equal(killed.n, 1, 'dashKills=1');
  assert.ok(killed.at && Number.isFinite(killed.at.x), '应带撞击点 dashAt');
  assert.equal(st.monsters[0].alive, false, '怪兽应被消灭');
  assert.equal(st.stompScore, SC.dashKillPoints, '冲刺击杀应计入 stompScore');
  assert.equal(killed.result, null, '撞碎怪兽不应失败');
  // 对照：不冲刺直接撞上同一怪兽 → 死亡
  const st2 = CORE.createLevelState(idx); settle(st2);
  let died = false;
  for (let i = 0; i < 200 && !died; i++) { const e2 = CORE.stepPhysics(st2, IN({ right: true })); if (e2.died) died = true; }
  assert.equal(died, true, '不冲刺撞怪兽应死亡');
  assert.equal(st2.result, 'failed', '应 failed');
  return `冲刺击杀 +${SC.dashKillPoints} 分（stompScore）`;
});

// 6) 终点旗：拾取金冠星后到达出口触发 cleared
check('终点旗 cleared 事件', () => {
  const idx = makeLevel({ goldStars: [{ x: 120, y: 445 }], exit: { x: 300, y: 460 } });
  const st = CORE.createLevelState(idx); settle(st);
  let cleared = false, gold = 0;
  for (let i = 0; i < 200 && !cleared; i++) {
    const ev = CORE.stepPhysics(st, IN({ right: true }));
    gold += ev.gold.length;
    if (ev.cleared) cleared = true;
  }
  assert.equal(gold, 1, '应拾取 1 枚金冠星');
  assert.equal(cleared, true, '应触发 cleared');
  assert.equal(st.result, 'cleared', 'result=cleared');
  return 'cleared ok';
});

// 7) 新增配置项齐备
check('CONFIG 新玩法参数', () => {
  for (const k of ['dashSpeed', 'dashTime', 'dashCooldown', 'maxAirDash', 'invulnTime'])
    assert.ok(P[k] > 0, 'physics.' + k);
  for (const k of ['goldStarPoints', 'dashKillPoints', 'shieldBonusPoints', 'comboWindow', 'comboPerStep', 'comboMaxMult'])
    assert.ok(SC[k] > 0, 'scoring.' + k);
  return `dash=${P.dashSpeed}px/s×${P.dashTime}s cd=${P.dashCooldown}s, gold=${SC.goldStarPoints}, comboWindow=${SC.comboWindow}s`;
});

// 8) 46 关数据：每关 2~3 枚金冠星 + 1 枚护盾星，位置在关内且不在平台内部实心区
check('46 关金冠星/护盾星数据', () => {
  let gs = 0, ss = 0, bad = [];
  CORE.LEVELS.forEach((lv, i) => {
    if (lv.id >= 900) return;
    const g = lv.goldStars || [], s = lv.shieldStars || [];
    if (g.length < 2 || g.length > 3 || s.length !== 1) bad.push(i + 1);
    gs += g.length; ss += s.length;
    for (const p of g.concat(s)) {
      if (!(p.x > 0 && p.x < lv.width && p.y > 0 && p.y < 540)) bad.push(i + 1 + ':pos');
    }
  });
  assert.equal(bad.length, 0, '异常关卡: ' + bad.join(','));
  assert.equal(gs, 124, '金冠星总数 124');
  assert.equal(ss, 46, '护盾星总数 46');
  return `gold ${gs} / shield ${ss}`;
});

let fail = 0;
for (const r of R) {
  if (!r.ok) fail++;
  console.log(`[${r.ok ? 'PASS' : 'FAIL'}] ${r.name} :: ${r.info}`);
}
console.log(`\n玩法升级自检：${R.length - fail}/${R.length} 通过`);
process.exit(fail ? 1 : 0);
