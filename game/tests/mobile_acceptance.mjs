// SH-11 手机适配实机验收：Edge headless + CDP，模拟真实手机横屏/竖屏 + 触屏指针
// 执行：node tests/mobile_acceptance.mjs [--disable-gpu]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(fileURLToPath(new URL('.', import.meta.url)));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence');
mkdirSync(evDir, { recursive: true });
const PORT = 9517;
const URL_ = 'file:///C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/index.html?intro=0';
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-mobile-'));
const extra = process.argv.slice(2);
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1280,800', ...extra, URL_
], { stdio: ['ignore', 'pipe', 'pipe'] });
let errTail = '';
edge.stderr.on('data', d => { errTail = (errTail + d).slice(-1200); });

const results = [];
let failures = 0;
function check(name, ok, detail) {
  results.push({ name, pass: !!ok, detail });
  if (!ok) failures++;
  console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
async function setViewport(w, h, dpr) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true, screenWidth: w, screenHeight: h });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(400);
}
async function tap(x, y, hold = 60) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
  await sleep(hold);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(120);
}
async function touchDown(x, y, pid = 2) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: pid, radiusX: 8, radiusY: 8, force: 1 }] });
}
async function touchUp() {
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function screenshot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64'));
}
function centerOf(rect) { return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }; }

await send('Runtime.enable');
await send('Page.enable');
await sleep(1500);

// ---------- A. 手机横屏 844x390 ----------
await setViewport(844, 390, 3);
const land = await evalJs(`JSON.stringify({
  vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio,
  screen: screen, levels: LEVELS.length, parLen: CONFIG.scoring.levelParSeconds.length,
  hLevel: document.getElementById('hLevel').textContent,
  hStars: document.getElementById('hStars').textContent,
  title: document.title,
  gl: !!gl, fallback: fallback.style.display,
  canvasW: document.querySelector('canvas').width, canvasH: document.querySelector('canvas').height,
  rotate: getComputedStyle(document.getElementById('rotate')).display,
  stage: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(stage.getBoundingClientRect()),
  hudL: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('hudL').getBoundingClientRect()),
  hudR: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('hudR').getBoundingClientRect()),
  panel: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('panel').getBoundingClientRect()),
  btnP: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('btnPrimary').getBoundingClientRect()),
  bL: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('btnLeft').getBoundingClientRect()),
  bR: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('btnRight').getBoundingClientRect()),
  bJ: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('btnJump').getBoundingClientRect()),
  touchAction: getComputedStyle(document.body).touchAction
})`);
const L = JSON.parse(land);
check('A1 横屏 viewport 844x390 / dpr=3 生效', L.vw === 844 && L.vh === 390 && L.dpr === 3, { vw: L.vw, vh: L.vh, dpr: L.dpr });
check('A2 46 关 + 46 项时间目标 + HUD 1/46', L.levels === 46 && L.parLen === 46 && L.hLevel === '1/46', { levels: L.levels, parLen: L.parLen, hLevel: L.hLevel });
check('A3 WebGL 上下文可用且无降级提示', L.gl === true && L.fallback !== 'flex', { gl: L.gl, fallback: L.fallback });
check('A4 横屏不显示竖屏提示', L.rotate === 'none', L.rotate);
check('A5 stage 等比缩放且不超出视口', L.stage.w <= 844.5 && L.stage.h <= 390.5 && Math.abs(L.stage.w / L.stage.h - 16 / 9) < 0.02, L.stage);
const inView = r => r.x >= -1 && r.y >= -1 && r.x + r.w <= 845 && r.y + r.h <= 391;
check('A6 HUD 左右、开始面板、开始按钮均在视口内', [L.hudL, L.hudR, L.panel, L.btnP].every(inView), { hudL: L.hudL, hudR: L.hudR, panel: L.panel, btnP: L.btnP });
check('A7 三个虚拟按键均在视口内且可点区域≥44px', [L.bL, L.bR, L.bJ].every(r => inView(r) && r.h >= 44 && r.w >= 44), { bL: L.bL, bR: L.bR, bJ: L.bJ });
check('A8 touch-action:none 已生效', L.touchAction === 'none', L.touchAction);
await screenshot('SH11_mobile_01_landscape_start.png');

// 触屏点击开始
const cp = centerOf(L.btnP);
await tap(cp.x, cp.y);
const afterStart = await evalJs(`JSON.stringify({screen:screen, x:state.player.x, y:state.player.y, level:state.levelIndex})`);
const S = JSON.parse(afterStart);
check('A9 触屏点「开始游戏」进入 playing', S.screen === 'playing', S);

// 页面内逐帧记录器：CDP 往返耗时不可控，外部定点采样会错过瞬时状态；
// 记录器挂在 rAF 上，抓住按住期间任一帧的真实状态，仍由真实 CDP 触屏输入驱动
await evalJs(`(() => {
  window.__resetRec = () => { window.__rec = {
    maxX: state.player.x, minX: state.player.x, minY: state.player.y,
    tsL: 0, tsR: 0, tsJ: 0, actL: 0, actR: 0, actJ: 0, air: 0, frames: 0, maxAir: 0 }; };
  window.__resetRec();
  function tick(){
    const r = window.__rec; if(!r) return;
    r.frames++;
    r.maxX = Math.max(r.maxX, state.player.x);
    r.minX = Math.min(r.minX, state.player.x);
    r.minY = Math.min(r.minY, state.player.y);
    if(touchState.left) r.tsL++;
    if(touchState.right) r.tsR++;
    if(touchState.jump) r.tsJ++;
    if(document.getElementById('btnLeft').classList.contains('active')) r.actL++;
    if(document.getElementById('btnRight').classList.contains('active')) r.actR++;
    if(document.getElementById('btnJump').classList.contains('active')) r.actJ++;
    if(!state.player.onGround) r.air++;
    r.maxAir = Math.max(r.maxAir, state.airJumpsUsed);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  return 'ok';
})()`);
const readRec = () => evalJs('JSON.stringify(window.__rec)').then(JSON.parse);

// 触屏按住右方向键
const cr = centerOf(L.bR);
await evalJs('restartLevel(); window.__resetRec();');
const startX = await evalJs('state.player.x');
await touchDown(cr.x, cr.y, 2);
await sleep(220);
const recR = await readRec();
await touchUp();
await sleep(100);
const R = JSON.parse(await evalJs(`JSON.stringify({ts:touchState.right,active:document.getElementById('btnRight').classList.contains('active')})`));
check('A10 触屏按住→右移生效且按键高亮', recR.maxX > startX + 20 && recR.tsR > 0 && recR.actR > 0,
  { startX, maxX: Number(recR.maxX.toFixed(1)), tsR: recR.tsR, actR: recR.actR, frames: recR.frames });
check('A11 触屏抬起→停止移动且高亮消失', R.ts === false && R.active === false, R);

// 触屏跳跃（独立 pointer id）
const cj = centerOf(L.bJ);
await evalJs('restartLevel(); window.__resetRec();');
const y0 = await evalJs('state.player.y');
await touchDown(cj.x, cj.y, 3);
await sleep(220);
const recJ = await readRec();
await touchUp();
check('A12 触屏跳跃键使角色离地上升', recJ.minY < y0 - 15 && recJ.air > 0 && recJ.tsJ > 0,
  { y0, minY: Number(recJ.minY.toFixed(1)), air: recJ.air, tsJ: recJ.tsJ, frames: recJ.frames });

// 触屏连点「跳」键两次触发二段跳（手机端核心手感，状态反馈驱动规避 CDP 往返抖动）
const tdiag = () => evalJs(`JSON.stringify({held:touchState.jump,prev:state.prevJumpHeld,
  onGround:state.player.onGround,vy:Math.round(state.player.vy),air:state.airJumpsUsed})`).then(JSON.parse);
const tpoll = async (fn, max) => { for (let i = 0; i < max; i++) { await sleep(10); const d = await tdiag(); if (fn(d)) return d; } return null; };
let recD = null, dblOk = false, dblTries = 0, yBaseD = y0;
for (let a = 0; a < 5 && !dblOk; a++) {
  dblTries++;
  await evalJs('clearInput();restartLevel();window.__resetRec();');
  yBaseD = await evalJs('state.player.y');
  await touchDown(cj.x, cj.y, 4);
  const up = await tpoll(d => !d.onGround && d.vy < -120, 40);
  if (!up) { await touchUp(); continue; }
  await touchUp();
  const rel = await tpoll(d => !d.held && !d.prev && !d.onGround, 20);
  if (!rel) { await touchUp(); continue; }
  await touchDown(cj.x, cj.y, 5);
  await tpoll(d => d.air >= 1, 30);
  await sleep(90);
  await touchUp();
  await sleep(60);
  recD = await readRec();
  dblOk = recD.maxAir >= 1 && (yBaseD - recD.minY) > 140;
}
check('A13 触屏连点「跳」键两次触发二段跳（maxAir=1 且爬升 >140px）', dblOk,
  { tries: dblTries, yBase: yBaseD, minY: recD ? Number(recD.minY.toFixed(1)) : null,
    gain: recD ? Number((yBaseD - recD.minY).toFixed(1)) : null, maxAir: recD?.maxAir, tsJ: recD?.tsJ });
await evalJs('restartLevel()');
await screenshot('SH11_mobile_02_landscape_playing.png');

// ---------- B. 手机竖屏 390x844 ----------
await setViewport(390, 844, 3);
const port = await evalJs(`JSON.stringify({
  vw: innerWidth, vh: innerHeight,
  rotate: getComputedStyle(document.getElementById('rotate')).display,
  rotateText: document.getElementById('rotate').textContent,
  stage: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(stage.getBoundingClientRect()),
  hudL: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('hudL').getBoundingClientRect()),
  hudR: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('hudR').getBoundingClientRect()),
  bL: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('btnLeft').getBoundingClientRect()),
  bR: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('btnRight').getBoundingClientRect()),
  bJ: (r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.getElementById('btnJump').getBoundingClientRect()),
  screen: screen, canvasW: document.querySelector('canvas').width
})`);
const P = JSON.parse(port);
check('B1 竖屏提示显示且文案正确', P.rotate === 'block' && P.rotateText.includes('横屏'), { rotate: P.rotate, text: P.rotateText });
const inViewP = r => r.x >= -1 && r.y >= -1 && r.x + r.w <= 391 && r.y + r.h <= 845;
check('B2 竖屏 stage/HUD 不溢出', P.stage.w <= 390.5 && inViewP(P.hudL) && inViewP(P.hudR), { stage: P.stage, hudL: P.hudL, hudR: P.hudR });
check('B3 竖屏三虚拟按键仍可点且≥44px', [P.bL, P.bR, P.bJ].every(r => inViewP(r) && r.h >= 44 && r.w >= 44), { bL: P.bL, bR: P.bR, bJ: P.bJ });
check('B4 竖屏 resize 后 canvas 重算且游戏状态未丢', P.canvasW > 0 && P.screen === 'playing', { canvasW: P.canvasW, screen: P.screen });
// 竖屏下再按左键验证仍可操作
const cl = centerOf(P.bL);
await evalJs('restartLevel(); window.__resetRec();');
const xb = await evalJs('state.player.x');
await touchDown(cl.x, cl.y);
await sleep(220);
const recL = await readRec();
await touchUp();
check('B5 竖屏下虚拟按键仍可操控角色', recL.minX < xb - 10 && recL.tsL > 0,
  { xb, minX: Number(recL.minX.toFixed(1)), tsL: recL.tsL, frames: recL.frames });
await screenshot('SH11_mobile_03_portrait.png');

// ---------- C. 异常与结论 ----------
check('C1 Runtime.exceptionThrown = 0', exceptions.length === 0, exceptions);
console.log('\nEXTRA_ARGS:', JSON.stringify(extra));
console.log('EDGE_STDERR_TAIL:', errTail.replace(/\r?\n/g, ' | ').slice(-400));
console.log('手机适配验收合计失败项:', failures, '/ 共', results.length, '项');
writeFileSync(join(evDir, 'SH11_mobile_results.json'), JSON.stringify({ ts: new Date().toISOString(), extra, failures, total: results.length, results, exceptions, landscape: L, portrait: P }, null, 2), 'utf8');
ws.close(); edge.kill();
await sleep(600);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(failures ? 1 : 0);
