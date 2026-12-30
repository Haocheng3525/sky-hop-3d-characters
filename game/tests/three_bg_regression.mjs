// SH-17 回归：3D 关卡背景/地板齐全、无残影累积、影棚→关卡切换不残留不透明底
// 执行：node tests/three_bg_regression.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence');
mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8772, PORT = 9532;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-reg-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1280,800',
  `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`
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
  if (r.exceptionDetails) return { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result.value;
}
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); }
const keyEv = (type, code, key, vk) => send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); };
// 3D 层关闭 preserveDrawingBuffer（性能），像素只能在「本帧绘制完成后、合成前」的 rAF 回调里读取
const overlayStats = () => evalJs(`new Promise(res=>{ requestAnimationFrame(()=>{
  const c=document.getElementById('gl3d'); if(!c||!c.width){ res(JSON.stringify({err:'NO_CANVAS'})); return; }
  const t=document.createElement('canvas'); t.width=160; t.height=90;
  const x=t.getContext('2d'); x.clearRect(0,0,160,90); x.drawImage(c,0,0,160,90);
  const d=x.getImageData(0,0,160,90).data; let opaque=0, semi=0;
  for(let i=3;i<d.length;i+=4){ if(d[i]>250) opaque++; else if(d[i]>8) semi++; }
  res(JSON.stringify({opaque:+(opaque/14400).toFixed(3), semi:+(semi/14400).toFixed(3)}));
}); })`);

await send('Runtime.enable'); await send('Page.enable');
await sleep(900);
let ready = null;
for (let i = 0; i < 120; i++) {
  const s = await evalJs(`(function(){ try{ return JSON.stringify({ready:!!(window.ThreeApp&&ThreeApp.ready), gameReady:!!(window.ThreeApp&&ThreeApp.gameReady), models: window.ThreeApp&&ThreeApp.models?Object.keys(ThreeApp.models).length:0, missing: window.ThreeApp&&ThreeApp.gameReady?['plat','grass','cloudA','cloudB','cloudC','star','flag','tree','rock','enemy'].filter(k=>!ThreeApp.models[k]):null, err: window.ThreeApp&&ThreeApp.error||null}); }catch(e){ return 'EXC '+e.message; } })()`);
  try { ready = JSON.parse(s); if (ready.ready && ready.gameReady) break; } catch {}
  await sleep(250);
}
check('R1 3D 层与关卡模型全部载入（含云/平台/树/星/旗/怪兽）', ready && ready.ready && ready.gameReady && ready.models >= 28 && ready.missing && ready.missing.length === 0, ready);

// R2 从开始界面点「角色选择」走真实影棚路径
await evalJs(`openCharSelect()`);
await sleep(900);
const stSel = JSON.parse(await evalJs(`JSON.stringify({screen:screen, c3:document.getElementById('gl3d').style.display})`));
check('R2 进入影棚（screen=select 且 3D 叠层显示）', stSel.screen === 'select' && stSel.c3 === 'block', stSel);
await shot('SH17_01_studio.png');

// R3 影棚 → 开始游戏：叠层必须清为透明，露出 2D 天空与 3D 云/平台，不得残留影棚不透明底
await evalJs(`document.getElementById('selPlay').onclick()`);
await sleep(600);
const stPlay = JSON.parse(await evalJs(`JSON.stringify({screen:screen, lvl:state.levelIndex, x:+state.player.x.toFixed(1), y:+state.player.y.toFixed(1)})`));
check('R3 点击「用此角色开始游戏」进入 playing', stPlay.screen === 'playing', stPlay);
const ov1 = JSON.parse(await overlayStats());
check('R4 3D 叠层为局部透明（能透出底层天空/背景，未残留影棚底）', ov1.opaque > 0.08 && ov1.opaque < 0.42 && ov1.semi >= 0, ov1);
await shot('SH17_02_game_start.png');

// R5 站立 0.9s 叠层不累积（无残影膨胀）
await sleep(900);
const ov2 = JSON.parse(await overlayStats());
check('R5 静止期间叠层透明占比稳定（无逐帧残影累积）', Math.abs(ov2.opaque - ov1.opaque) < 0.02, { before: ov1, after: ov2 });

// R6 向右移动：途中与停下都不出现鬼影，叠层占比仍稳定（先松键再截图，避免阻塞期间跑出平台）
await keyEv('keyDown', 'ArrowRight', 'ArrowRight', 39);
await sleep(300);
await keyEv('keyUp', 'ArrowRight', 'ArrowRight', 39);
await sleep(60);
const ov3 = JSON.parse(await overlayStats());
check('R6 移动后叠层不累积（人物不拖影）', Math.abs(ov3.opaque - ov2.opaque) < 0.04, { idle: ov2, moved: ov3 });
await shot('SH17_03_walk_mid.png');
await shot('SH17_04_walk_end.png');

// R7 暂停（含 UI 遮罩）再继续，仍无异常
await keyEv('keyDown', 'KeyP', 'p', 80); await keyEv('keyUp', 'KeyP', 'p', 80);
await sleep(300);
const stPause = JSON.parse(await evalJs(`JSON.stringify({screen:screen})`));
await shot('SH17_05_paused.png');
await evalJs(`resumeGame()`);
await sleep(300);
const stResume = JSON.parse(await evalJs(`JSON.stringify({screen:screen})`));
const ov4 = JSON.parse(await overlayStats());
check('R7 暂停/继续流程正常且叠层仍透明稳定', stPause.screen === 'paused' && stResume.screen === 'playing' && Math.abs(ov4.opaque - ov3.opaque) < 0.05, { stPause, stResume, ov3, ov4 });
check('R8 全流程无页面异常', exceptions.length === 0, exceptions.slice(0, 3));

console.log(fails === 0 ? 'RESULT: ALL PASS' : `RESULT: ${fails} FAILED`);
ws.close(); edge.kill(); srv.kill();
await sleep(400);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(fails === 0 ? 0 : 1);
