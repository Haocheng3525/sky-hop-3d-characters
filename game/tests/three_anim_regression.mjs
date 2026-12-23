// SH-18 回归：角色待机/奔跑/跳跃必须有可见动作（姿态随状态变化，不再是直挺挺站着）
// 执行：node tests/three_anim_regression.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence');
mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8774, PORT = 9534;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-anim-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1280,800',
  `http://127.0.0.1:${HTTP_PORT}/index.html`
], { stdio: ['ignore', 'pipe', 'pipe'] });
let targets = null;
for (let i = 0; i < 80; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {}
  await sleep(200);
}
const page = targets?.find(t => t.type === 'page' && t.url.includes('index.html'));
if (!page) { console.error('NO PAGE'); edge.kill(); srv.kill(); process.exit(2); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
};
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value;
}
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); }
const keyEv = (type, code, key, vk) => send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); };
const r3 = v => +v.toFixed(3);
// 采当前选中角色的姿态（影棚 or 关卡都适用）
const samplePose = async () => JSON.parse(await evalJs(`(function(){
  const ch=ThreeApp.chars[ThreeApp._selected||0]; if(!ch) return '{}';
  const h=ch.holder;
  const inGame = typeof screen!=='undefined' && screen!=='select';
  let dy=0;
  if(inGame){ const pl=state.player; dy=h.position.y-(540-(pl.y+pl.h)); }
  return JSON.stringify({ rz:h.rotation.z, ry:h.rotation.y, sy:h.scale.y, sx:h.scale.x, y:h.position.y, dy,
    onGround: inGame?state.player.onGround:true, x: inGame?state.player.x:0, vx: inGame?state.player.vx:0, vy: inGame?state.player.vy:0,
    footY: inGame?state.player.y:0, cur:ch.current, err: window.__renderErr?String(window.__renderErr):null });
})()`));
async function sampleSeries(n, gap) { const out = []; for (let i = 0; i < n; i++) { out.push(await samplePose()); await sleep(gap); } return out; }
const rng = (arr, f) => +(Math.max(...arr.map(f)) - Math.min(...arr.map(f))).toFixed(3);

await send('Runtime.enable'); await send('Page.enable');
await sleep(900);
for (let i = 0; i < 120; i++) { const ok = await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`); if (ok === true) break; await sleep(250); }

// A. 影棚待机：持续呼吸 + 轻摇（数值随时间变化，不是冻结）
await evalJs('openCharSelect()');
await sleep(500);
const stA = await sampleSeries(14, 70);
await shot('SH18_01_studio_idle_a.png');
check('A1 影棚待机姿态在动（scale.y 呼吸变化）', rng(stA, p => p.sy) > 0.5, { syMin: r3(Math.min(...stA.map(p => p.sy))), syMax: r3(Math.max(...stA.map(p => p.sy))) });
check('A2 影棚待机左右轻摇（rotation.z 变化）', rng(stA, p => p.rz) > 0.02, { rzMin: r3(Math.min(...stA.map(p => p.rz))), rzMax: r3(Math.max(...stA.map(p => p.rz))) });
check('A3 影棚无渲染异常', stA.every(p => p.err === null), stA.find(p => p.err) || null);

// B. 影棚跳跃预览：腾空 + 拉伸 + 落地压缩
await evalJs(`document.getElementById('selJump').click()`);
const stB = await sampleSeries(18, 55);
await shot('SH18_02_studio_jump.png');
check('B1 点击跳跃预览后明显腾空（y 峰值 > 2.5）', Math.max(...stB.map(p => p.y)) > 2.5, { yMax: r3(Math.max(...stB.map(p => p.y))) });
check('B2 跳跃中有挤压拉伸（scale.y 幅度 > 1.5）', rng(stB, p => p.sy) > 1.5, { syMin: r3(Math.min(...stB.map(p => p.sy))), syMax: r3(Math.max(...stB.map(p => p.sy))) });
await sleep(900);

// C. 进入关卡，原地跳：离地拉伸 → 落地压缩
await evalJs(`document.getElementById('selPlay').onclick()`);
await sleep(500);
await keyEv('keyDown', 'Space', ' ', 32); await sleep(60); await keyEv('keyUp', 'Space', ' ', 32);
const stC = await sampleSeries(22, 45);
await shot('SH18_03_game_jump.png');
const airC = stC.filter(p => !p.onGround);
check('C1 关卡内跳跃成功离地', airC.length >= 3, { airFrames: airC.length });
check('C2 起跳时身体拉伸（scale.y/64 > 1.05）', airC.length > 0 && Math.max(...airC.map(p => p.sy)) / 64 > 1.05, { syMax: r3(Math.max(...airC.map(p => p.sy)) / 64) });
await sleep(700);
const stC2 = await sampleSeries(10, 45);
const minSyAfter = Math.min(...stC2.map(p => p.sy)) / 64;
check('C3 落地后姿态回到常态（无卡死变形）', stC2.every(p => p.onGround) && minSyAfter > 0.9 && minSyAfter <= 1.06, { syMin: r3(minSyAfter) });

// D. 奔跑：前倾 + 弹跳 + 扭身（重启本关回到平台起点再跑）
await evalJs('restartLevel()');
await sleep(400);
const startX = await evalJs('+state.player.x.toFixed(1)');
await keyEv('keyDown', 'ArrowRight', 'ArrowRight', 39);
const stD = [];
for (let i = 0; i < 16; i++) {
  const p = await samplePose(); stD.push(p);
  if ((p.x - startX) >= 90 || !p.onGround) break;
  await sleep(22);
}
await keyEv('keyUp', 'ArrowRight', 'ArrowRight', 39);
await shot('SH18_04_game_run.png');
const groundD = stD.filter(p => p.onGround);
check('D1 奔跑时朝行进方向前倾（rotation.z < -0.12）', groundD.some(p => p.rz < -0.12), { rzMin: r3(Math.min(...stD.map(p => p.rz))) });
check('D2 奔跑时有弹跳起伏（dy 峰值 > 4）', Math.max(...stD.map(p => p.dy)) > 4, { dyMax: r3(Math.max(...stD.map(p => p.dy))) });
check('D3 奔跑时躯干左右扭动（|rotation.y| 峰值 > 0.08）', Math.max(...stD.map(p => Math.abs(p.ry))) > 0.08, { ryAbsMax: r3(Math.max(...stD.map(p => Math.abs(p.ry)))) });
check('D4 奔跑全程留在平台上且仍在游戏中（测试有效）', stD.every(p => p.onGround) && (await evalJs('screen')) === 'playing', { xs: stD.map(p => Math.round(p.x)), x: await evalJs('+state.player.x.toFixed(1)'), screen: await evalJs('screen') });

// E. 待机时也有呼吸/微动，不是完全静止
await evalJs('restartLevel()');
await sleep(500);
const stE = await sampleSeries(12, 60);
check('E1 关卡内待机仍有呼吸微动', rng(stE, p => p.sy) / 64 > 0.004 || rng(stE, p => p.dy) > 0.3, { syRange: r3(rng(stE, p => p.sy) / 64), dyRange: r3(rng(stE, p => p.dy)) });
check('E2 全流程无页面异常', exceptions.length === 0, exceptions.slice(0, 3));
await shot('SH18_05_game_idle.png');

console.log(fails === 0 ? 'RESULT: ALL PASS' : `RESULT: ${fails} FAILED`);
ws.close(); edge.kill(); srv.kill(); await sleep(400);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(fails === 0 ? 0 : 1);
