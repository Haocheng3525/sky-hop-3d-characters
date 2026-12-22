// SH-13 自动试玩（带回溯）：用与游戏完全相同的 CORE.stepPhysics 跑通全部 46 关。
// 目的：证明长赛道不是"看得见走不完"——每关都存在合法输入序列抵达红旗。
// 决策只在落地帧发生；动作 = (走 k 帧，负数为向左微调) × (按住跳跃 hold 帧，短跳/中跳/全跳)。
// 用 visited 去重 + DFS 回溯，避免贪心落入"落点太靠右、下一跳必撞刺"的死路。
// 找到动作序列后再完整回放一次并断言 state.result === 'cleared'。
// 执行：node tests/playthrough46.mjs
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
const evDir = path.join(root, 'tests', 'evidence');
fs.mkdirSync(evDir, { recursive: true });

const IN = (left, right, jumpHeld) => ({ left, right, jumpHeld });
const WALKS = [0, 4, 8, 12, 16, 20, 24, 28, -4, -8, -12, -16, -20];
const HOLDS = [30, 20, 14, 8];   // 全跳 / 中跳 / 短跳（jumpCut 生效）

function simulate(st, k, hold, maxAir = 90) {
  const c = structuredClone(st);
  const left = k < 0, n = Math.abs(k);
  for (let i = 0; i < n; i++) {
    const ev = CORE.stepPhysics(c, IN(left, !left, false));
    if (ev.died) return null;
    if (ev.cleared) return { c, cleared: true };
    if (!c.player.onGround) break;
  }
  let h = hold;
  for (let i = 0; i < maxAir; i++) {
    const jh = h > 0; if (h > 0) h--;
    const ev = CORE.stepPhysics(c, IN(false, true, jh));
    if (ev.died) return null;
    if (ev.cleared) return { c, cleared: true };
    if (i > 5 && c.player.onGround) return { c, cleared: false };
  }
  return null;
}

function search(idx) {
  const init = CORE.createLevelState(idx);
  const visited = new Set();
  let probes = 0;
  function dfs(st, depth) {
    if (st.result === 'cleared') return [];
    if (st.result || depth > 70) return null;
    const key = st.ridingIndex + ':' + Math.round(st.player.x / 8);
    if (visited.has(key)) return null;
    visited.add(key);
    for (const hold of HOLDS) {
      for (const k of WALKS) {
        probes++;
        const r = simulate(st, k, hold);
        if (!r) continue;
        if (r.cleared) return [{ k, hold }];
        const rest = dfs(r.c, depth + 1);
        if (rest) return [{ k, hold }, ...rest];
      }
    }
    return null;
  }
  const actions = dfs(init, 0);
  return { actions, probes };
}

function replay(idx, actions) {
  const st = CORE.createLevelState(idx);
  let steps = 0, jumps = 0;
  for (const { k, hold } of actions) {
    const left = k < 0;
    for (let i = 0; i < Math.abs(k); i++) {
      CORE.stepPhysics(st, IN(left, !left, false)); steps++;
      if (st.result) break;
      if (!st.player.onGround) break;   // 与 simulate 保持完全一致，否则回放会漂移
    }
    if (st.result) break;
    let h = hold;
    for (let i = 0; i < 90; i++) {
      const jh = h > 0; if (h > 0) h--;
      CORE.stepPhysics(st, IN(false, true, jh)); steps++;
      if (st.result) break;
      if (i > 5 && st.player.onGround) break;
    }
    jumps++;
    if (st.result) break;
  }
  return { cleared: st.result === 'cleared', steps, jumps,
    stars: st.stars.filter(s => s.collected).length, totalStars: st.stars.length,
    time: Number(st.levelTime.toFixed(2)) };
}

const results = [];
for (let i = 0; i < CORE.LEVELS.length; i++) {
  const lv = CORE.LEVELS[i];
  const { actions, probes } = search(i);
  const r = actions ? replay(i, actions) : { cleared: false };
  results.push({ level: i + 1, name: lv.name, width: lv.width,
    platforms: lv.platforms.length, ok: r.cleared, jumps: r.jumps || 0,
    steps: r.steps || 0, stars: r.stars || 0, totalStars: r.totalStars || 0,
    time: r.time || 0, probes, why: actions ? '' : 'no_path_found' });
}
const failed = results.filter(r => !r.ok);
console.log('[INFO] 自动试玩 46 关：CORE.stepPhysics + 落地决策 DFS 回溯 + 完整回放');
console.log('[INFO] 样例:', JSON.stringify([results[0], results[22], results[45]]));
console.log('[INFO] 通关总跳跃次数:', results.filter(r => r.ok).reduce((a, r) => a + r.jumps, 0));
console.log('[INFO] 通关总耗时(模拟秒):', results.filter(r => r.ok).reduce((a, r) => a + r.time, 0).toFixed(1));
console.log('[INFO] 最短/最长关卡用时:', Math.min(...results.filter(r => r.ok).map(r => r.time)),
  '/', Math.max(...results.filter(r => r.ok).map(r => r.time)));
console.log('[PASS?] 46 关全部可通关:', failed.length === 0, failed);
fs.writeFileSync(path.join(evDir, 'SH13_playthrough46.json'),
  JSON.stringify({ ts: new Date().toISOString(), failed: failed.length, results }, null, 2), 'utf8');
process.exit(failed.length ? 1 : 0);
