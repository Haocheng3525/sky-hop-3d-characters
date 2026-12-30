// 开机影片逐镜头截图（freezeAt 精确冻结每一时刻，人工验收用）
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence'); mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8822, PORT = 9582;
const W = +(process.env.IW || 1280), H = +(process.env.IH || 800);
const MOBILE = !!process.env.IMOB;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop-intro-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page')) break; } catch { } await sleep(200); }
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push('console:' + (m.params.args || []).map(a => a.value || a.description).join(' ')); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: MOBILE });
if (MOBILE) await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36', platform: 'Linux armv8l' });
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/index.html?intro=1` });
for (let i = 0; i < 150; i++) { if (await evalJs(`!!(window.SkyIntro&&SkyIntro.freezeAt)`) === true) break; await sleep(30); }
const targetsT = (process.env.IONLY ? process.env.IONLY.split(',').map(s => +s) : null);
const list = [
  [0.35, 'intro_0a_tunnel'], [0.95, 'intro_0_tunnel'], [1.42, 'intro_0b_white'],
  [1.7, 'intro_1a_title'], [2.35, 'intro_1_title'], [2.95, 'intro_1b_title'],
  [3.3, 'intro_2a_cast'], [3.7, 'intro_2_cast'], [4.45, 'intro_2b_cast'], [4.95, 'intro_2c_cast'],
  [5.42, 'intro_3a_classic'], [5.7, 'intro_3_classic'],
  [5.95, 'intro_3b_race'], [6.18, 'intro_3_race'],
  [6.42, 'intro_3c_escape'], [6.66, 'intro_3_escape'],
  [6.86, 'intro_3d_purge'], [7.15, 'intro_3_purge'],
  [7.38, 'intro_3e_puzzle'], [7.62, 'intro_3_puzzle'],
  [7.72, 'intro_3f_survival'], [8.08, 'intro_3_survival'],
  [8.25, 'intro_4a_finale'], [8.75, 'intro_4_finale'], [9.35, 'intro_4b_finale']
].filter(x => !targetsT || targetsT.includes(x[0]));
const prefix = MOBILE ? 'm_' : '';
for (const [tt, name] of list) {
  const ok = await evalJs(`SkyIntro.freezeAt(${tt})`);
  if (ok !== true) { console.log('freeze failed', tt, ok); break; }
  await sleep(120);
  await shot(prefix + name + '.png');
  console.log('shot', prefix + name);
}
// 恢复播放并自然落幕
await evalJs(`SkyIntro.resume()`);
for (let i = 0; i < 200; i++) {
  const s = await evalJs(`JSON.stringify({ov:!!document.getElementById('skyIntro'),booted:!!window.__gameBooted,ready:!!(window.ThreeApp&&ThreeApp.ready),gr:!!(window.ThreeApp&&ThreeApp.gameReady)})`);
  try { const o = JSON.parse(s); if (!o.ov && o.ready) break; } catch { }
  await sleep(200);
}
await sleep(900);
await shot(prefix + 'intro_5_start.png');
console.log('final', await evalJs(`JSON.stringify({ov:!!document.getElementById('skyIntro'),booted:window.__gameBooted,ready:ThreeApp.ready,gr:ThreeApp.gameReady,screen:typeof screen!=='undefined'?screen:'?',loaded:ThreeApp.loadedCount?ThreeApp.loadedCount():-1})`));
console.log('exceptions', JSON.stringify(exceptions.slice(0, 6)));
ws.close(); edge.kill(); srv.kill(); process.exit(0);
