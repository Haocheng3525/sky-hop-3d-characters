// 复现/回归：游戏内 3D 背景 & 地板 & 人物重影
// 用真实 Edge headless + CDP，经本地 HTTP 服务加载页面（GLTF 用 fetch 加载）
// 执行：node tests/bg_ghost_check.mjs [tag]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence');
mkdirSync(evDir, { recursive: true });
const tag = process.argv[2] || 'check';
const HTTP_PORT = 8771, PORT = 9531;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-bg-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1280,800', `http://127.0.0.1:${HTTP_PORT}/index.html`
], { stdio: ['ignore', 'pipe', 'pipe'] });
let errTail = '';
edge.stderr.on('data', d => { errTail = (errTail + d).slice(-800); });

let targets = null;
for (let i = 0; i < 80; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {}
  await sleep(200);
}
const page = targets?.find(t => t.type === 'page' && t.url.includes('index.html'));
if (!page) { console.error('NO PAGE', errTail); edge.kill(); srv.kill(); process.exit(2); }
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
async function keyDown(code, key, vk) { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: vk }); }
async function keyUp(code, key, vk) { await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk }); }
await send('Runtime.enable'); await send('Page.enable');
await sleep(1000);

// 等 3D 层与关卡模型全部就绪
let ready = null;
for (let i = 0; i < 120; i++) {
  ready = await evalJs(`(function(){ try{ return JSON.stringify({ready: !!(window.ThreeApp&&ThreeApp.ready), gameReady: !!(window.ThreeApp&&ThreeApp.gameReady), models: window.ThreeApp?Object.keys(ThreeApp.models||{}).length:-1, err: window.ThreeApp&&ThreeApp.error||null}); }catch(e){ return 'EXC '+e.message; } })()`);
  try { const o = JSON.parse(ready); if (o.ready && o.gameReady) break; } catch {}
  await sleep(250);
}
console.log('READY:', ready);

// 进入游戏（绕过开始界面）
await evalJs('startGame()');
await sleep(500);
console.log('STATE1:', await evalJs(`JSON.stringify({screen:screen, lvl:state.levelIndex, x:state.player.x, y:state.player.y, cam:camWorldX})`));
await shot(`${tag}_01_start.png`);

// 向右走 1.2s，截图中途与终点
await keyDown('ArrowRight', 'ArrowRight', 39);
await sleep(420);
await shot(`${tag}_02_walk_mid.png`);
await sleep(380);
await keyUp('ArrowRight', 'ArrowRight', 39);
await sleep(120);
await shot(`${tag}_03_walk_end.png`);
console.log('STATE2:', await evalJs(`JSON.stringify({screen:screen, x:state.player.x, y:state.player.y, onGround:state.player.onGround, cam:camWorldX, models:Object.keys(ThreeApp.models).length, gl3dW:document.getElementById('gl3d').width})`));

// 采样 3D 叠层画布：不透明像素占比（若累计不清理，会接近铺满整个屏幕）
const overlay = await evalJs(`(function(){
  const c=document.getElementById('gl3d'); if(!c||!c.width) return 'NO_CANVAS';
  const t=document.createElement('canvas'); t.width=160; t.height=90;
  const x=t.getContext('2d'); x.drawImage(c,0,0,160,90);
  const d=x.getImageData(0,0,160,90).data; let opaque=0, semi=0;
  for(let i=3;i<d.length;i+=4){ if(d[i]>250) opaque++; else if(d[i]>8) semi++; }
  return JSON.stringify({opaqueFrac:+(opaque/(160*90)).toFixed(3), semiFrac:+(semi/(160*90)).toFixed(3), css: c.style.display});
})()`);
console.log('OVERLAY:', overlay);
console.log('EXCEPTIONS:', JSON.stringify(exceptions.slice(0, 5)));

ws.close(); edge.kill(); srv.kill();
await sleep(400);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
