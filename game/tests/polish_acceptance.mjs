// SH-14 美化 + 二段跳实机验收：Edge headless + CDP，真实 WebGL 渲染 + 真实按键触发二段跳
// 执行：node tests/polish_acceptance.mjs [--disable-gpu]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence');
mkdirSync(evDir, { recursive: true });
const PORT = 9521;
const URL_ = 'file:///C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/index.html?intro=0';
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-polish-'));
const extra = process.argv.slice(2);
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1280,800', ...extra, URL_
], { stdio: ['ignore', 'pipe', 'pipe'] });
let errTail = '';
edge.stderr.on('data', d => { errTail = (errTail + d).slice(-1200); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; let failures = 0;
function check(name, ok, detail) {
  results.push({ name, pass: !!ok, detail });
  if (!ok) failures++;
  console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
}

async function getTargets() { return (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); }
let targets = null;
for (let i = 0; i < 80; i++) {
  try { targets = await getTargets(); if (targets.some(t => t.type === 'page' && t.url.startsWith('file://'))) break; } catch {}
  await sleep(200);
}
const page = targets?.find(t => t.type === 'page' && t.url.startsWith('file://'));
if (!page) { console.error('NO PAGE TARGET'); edge.kill(); process.exit(2); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
};
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
function send(method, params = {}) {
  const myId = ++id;
  return new Promise((res, rej) => { pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
}
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result.value;
}
async function key(type, code, keyName) {
  await send('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: code === 'Space' ? 32 : 0 });
}
async function screenshot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64'));
}
await send('Runtime.enable'); await send('Page.enable');
await sleep(1500);

// 1) 高细分圆润网格加载 + 无异常
const meshInfo = await evalJs(`JSON.stringify({
  glErr: gl.getError(),
  meshes: Object.fromEntries(Object.entries(meshes).map(([k,v])=>[k,v.count])),
  config: { maxAirJumps: CONFIG.physics.maxAirJumps, airJumpVelocity: CONFIG.physics.airJumpVelocity },
  levels: LEVELS.length, title: document.title, screen: screen
})`);
const M = JSON.parse(meshInfo);
check('P1 页面无异常 / WebGL glError=0', M.glErr === 0 && !M.__exc, M);
check('P2 圆润高细分网格已加载（box≥100 顶点、sphere≥500 顶点、island/cape/cone 存在）',
  M.meshes.box >= 100 && M.meshes.sphere >= 500 && M.meshes.island > 0 && M.meshes.cape > 0
  && M.meshes.cone > 0 && M.meshes.spikeCone > 0 && M.meshes.sphereLow > 0, M.meshes);
check('P3 二段跳参数已生效', M.config.maxAirJumps === 1 && M.config.airJumpVelocity === 620 && M.levels === 46, M.config);
await screenshot('SH14_polish_00_start.png');

// 2) 键盘开始游戏
await evalJs('startGame()');
await sleep(200);
const st0 = JSON.parse(await evalJs(`JSON.stringify({screen:screen,y:state.player.y,air:state.airJumpsUsed})`));
check('P4 开始进入 playing', st0.screen === 'playing' && st0.air === 0, st0);
await screenshot('SH14_polish_01_playing.png');

// 3) 真实键盘长按 -> 松开 -> 再按，触发二段跳；页面内逐帧记录最小 y 与 airJumpsUsed 峰值
await evalJs(`(() => {
  window.__rec = {minY: state.player.y, maxAir: 0, dbl: 0, frames: 0};
  function tick(){ const r=window.__rec; if(!r)return;
    r.frames++; r.minY=Math.min(r.minY,state.player.y);
    r.maxAir=Math.max(r.maxAir,state.airJumpsUsed);
    requestAnimationFrame(tick); }
  requestAnimationFrame(tick); return 'ok';
})()`);
const yBase = await evalJs('state.player.y');
const diag = () => evalJs(`JSON.stringify({held:keys.has('jump'),prev:state.prevJumpHeld,
  onGround:state.player.onGround,vy:Math.round(state.player.vy),air:state.airJumpsUsed})`).then(JSON.parse);
// 状态反馈驱动 + 落地重试：headless 软件渲染帧率低，第一跳一起飞即松键再按，避免拖到顶点后已落地
let rec = null, p5ok = false, tries = 0;
const poll = async (fn, max) => { for (let i = 0; i < max; i++) { await sleep(10); const d = await diag(); if (fn(d)) return d; } return null; };
for (let attempt = 0; attempt < 5 && !p5ok; attempt++) {
  tries++;
  await evalJs('clearInput();restartLevel();window.__rec={minY:state.player.y,maxAir:0,dbl:0,frames:0};');
  await key('keyDown', 'Space', ' ');
  // 第一跳确认已离地并处于上升段，立刻进入松键-再按窗口（滞空余量最大）
  const up = await poll(d => !d.onGround && d.vy < -120, 40);
  if (!up) continue;
  await key('keyUp', 'Space', ' ');
  // 确认松开已被物理帧读到（prevJumpHeld 归零），且仍未落地
  const released = await poll(d => !d.held && !d.prev && !d.onGround, 20);
  if (!released) { await key('keyUp', 'Space', ' '); continue; }
  await key('keyDown', 'Space', ' ');
  // 等待二段跳真正触发（airJumpsUsed >= 1），而非固定 sleep
  const dbl = await poll(d => d.air >= 1, 30);
  await sleep(90);
  await screenshot('SH14_polish_02_doublejump.png');
  await key('keyUp', 'Space', ' ');
  await sleep(60);
  rec = JSON.parse(await evalJs('JSON.stringify(window.__rec)'));
  p5ok = rec.maxAir >= 1 && (yBase - rec.minY) > 140;
}
const gain = yBase - rec.minY;
check('P5 真实键盘二段跳生效（maxAir=1 且爬升 >140px，显著高于单跳 120px）',
  p5ok, { tries, yBase, minY: Number(rec.minY.toFixed(1)), gain: Number(gain.toFixed(1)), rec });

// 4) 逐关渲染 46 关无 glError（高细分网格下的性能与稳定性）
const loop = await evalJs(`(function(){
  let err=0,bad=[];
  for(let i=0;i<LEVELS.length;i++){
    loadLevel(i); screen='playing'; updateUI(); render();
    const e=gl.getError(); if(e!==gl.NO_ERROR){err++;bad.push([i+1,e]);}
  }
  loadLevel(0);
  return JSON.stringify({err,bad,levels:LEVELS.length});
})()`);
const LP = JSON.parse(loop);
check('P6 高细分几何下 46 关逐关渲染 glError=0', LP.err === 0 && LP.levels === 46, LP);
await evalJs('loadLevel(0); screen="playing"; camWorldX=480; updateUI(); render();');
await sleep(120);
await screenshot('SH14_polish_03_landscape.png');

check('P7 Runtime.exceptionThrown = 0', exceptions.length === 0, exceptions);
console.log('\nEDGE_STDERR_TAIL:', errTail.replace(/\r?\n/g, ' | ').slice(-300));
console.log('美化与二段跳实机验收合计失败项:', failures, '/ 共', results.length, '项');
writeFileSync(join(evDir, 'SH14_polish_results.json'),
  JSON.stringify({ ts: new Date().toISOString(), extra, failures, total: results.length, results, exceptions, meshes: M.meshes }, null, 2), 'utf8');
ws.close(); edge.kill();
await sleep(600);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(failures ? 1 : 0);
