// 快速冒烟：检查页面无异常、天空着色器/FBO 缓存可用，并截图开始页与游戏画面
// 执行：node tests/_smoke.mjs [tag]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)); const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence'); mkdirSync(evDir, { recursive: true });
const tag = process.argv[2] || 'smoke';
const HTTP_PORT = 8790, PORT = 9550; const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-smoke-'));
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
await send('Runtime.enable'); await send('Page.enable'); await sleep(800);
let ready = false;
for (let i = 0; i < 120; i++) {
  if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`) === true) { ready = true; break; }
  await sleep(250);
}
console.log('READY', ready);
await shot(`smoke_${tag}_select.png`);
const enter = await evalJs(`(function(){ try{ if(typeof selPlay!=='undefined'&&selPlay&&selPlay.onclick) selPlay.onclick(); else document.getElementById('selPlay').onclick(); return screen; }catch(e){ return 'ERR '+e.message; } })()`);
await sleep(1200);
await shot(`smoke_${tag}_play.png`);
const perf = await evalJs(`JSON.stringify({perf:window.__perf?window.__perf():null, screen:typeof screen!=='undefined'?screen:null, tier:window.ThreeApp&&ThreeApp.qualityInfo?ThreeApp.qualityInfo():null, skyOff:typeof skyOff!=='undefined'?skyOff:null, skyFw:typeof skyFw!=='undefined'?skyFw:null, threeErr:window.ThreeApp?ThreeApp.error:null, renderErr:window.__renderErr?String(window.__renderErr):null})`);
console.log('ENTER', JSON.stringify(enter));
console.log('STATE', perf);
console.log('EXC', JSON.stringify(exceptions.slice(0, 5)));
ws.close(); edge.kill(); srv.kill(); await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
