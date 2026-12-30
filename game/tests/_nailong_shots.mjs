// 奶龙角色实拍 + 移动端档位切换冒烟
// 执行：node tests/_nailong_shots.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)); const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence'); mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8791, PORT = 9551; const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-nailong-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
   '--no-first-run', '--window-size=1280,800', `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 80; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {}
  await sleep(200);
}
const page = targets.find(t => t.type === 'page' && t.url.includes('index.html'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => { const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
};
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id;
  pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); };
const keyEv = (type, code, key, vk) => send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });
await send('Runtime.enable'); await send('Page.enable'); await sleep(800);
for (let i = 0; i < 120; i++) {
  if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`) === true) break;
  await sleep(250);
}
// 1) 角色选择界面：选中奶龙卡片
console.log('SELECT', JSON.stringify(await evalJs(`(function(){ openCharSelect(); setSelectedChar(2); return {sc:selectedChar, nm:CHAR_NAMES[2]}; })()`)));
await sleep(700); await shot('vis_nailong_select.png');
// 2) 进入游戏：奶龙奔跑 + 跳跃
await evalJs(`document.getElementById('selPlay').onclick()`); await sleep(600);
await keyEv('keyDown', 'ArrowRight', 'ArrowRight', 39); await sleep(650); await shot('vis_nailong_run.png');
await keyEv('keyDown', 'Space', ' ', 32); await sleep(120); await keyEv('keyUp', 'Space', ' ', 32);
await sleep(140); await shot('vis_nailong_jump.png');
await keyEv('keyUp', 'ArrowRight', 'ArrowRight', 39); await sleep(500);
// 3) 模拟移动端档位：草密度/阴影/天空缓存降档后仍正常运行
const mob = JSON.parse(await evalJs(`JSON.stringify(window.__qualityProfile(true))`));
await sleep(900); await shot('vis_mobile_profile.png');
const mob2 = JSON.parse(await evalJs(`JSON.stringify({perf:window.__perf(), tier:ThreeApp.qualityInfo(), blade:!!ThreeApp._tierApplied})`));
// 4) 切回桌面档
const desk = JSON.parse(await evalJs(`JSON.stringify(window.__qualityProfile(false))`));
console.log('MOBILE', JSON.stringify(mob), JSON.stringify(mob2));
console.log('DESKTOP', JSON.stringify(desk));
console.log('EXC', JSON.stringify(exceptions.slice(0, 4)));
ws.close(); edge.kill(); srv.kill(); await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
