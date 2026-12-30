// 影棚大图姿态证据：tests/evidence/pose_close_idle|run|jump.png
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const evDir = join(root, 'tests', 'evidence');
const HTTP_PORT = 8794, PORT = 9554; const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(650);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-close-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,800', `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`], { stdio: 'ignore' });
let targets = null; for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {} await sleep(200); }
const page = targets.find(t => t.type === 'page' && t.url.includes('index.html')); const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable'); await sleep(700);
for (let i = 0; i < 120; i++) { if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready)`) === true) break; await sleep(250); }
await evalJs(`(function(){
  const rs=ThreeApp.renderStudio;
  ThreeApp.renderStudio=function(...args){
    const o=ThreeApp.renderer.render.bind(ThreeApp.renderer);
    let cam=null;
    ThreeApp.renderer.render=(sc,c)=>{ if(!cam) cam=c; return o(sc,c); };
    try{ rs.apply(null,args); } finally { ThreeApp.renderer.render=o; }
    const ch=ThreeApp.chars[ThreeApp._selected||0];
    if(ch&&cam&&window.__pose){
      ch.facing.rotation.y=Math.PI/2;
      ThreeApp.posePuppet(ch,window.__pose);
      ThreeApp.renderer.setScissorTest(false);
      ThreeApp.renderer.setClearColor(0x000000,0);
      ThreeApp.renderer.clear(true,true,true);
      o(ThreeApp.scene,cam);
      ch.facing.rotation.y=0;
    }
    return true;
  };
  openCharSelect(); return true; })()`);
await sleep(900);
const poses = {
  idle: { runK: 0, airK: 0, landK: 0, phase: 0, t: 1.2 },
  runA: { runK: 1, airK: 0, landK: 0, phase: 0.9, t: 1.2 },
  runB: { runK: 1, airK: 0, landK: 0, phase: 0.9 + Math.PI, t: 1.2 },
  jump: { runK: 0, airK: 1, landK: 0, phase: 0, t: 1.2, airT: 0.14, rising: true }
};
for (const [k, p] of Object.entries(poses)) { await evalJs(`window.__pose=${JSON.stringify(p)}`); await sleep(160); await shot(`pose_close_${k}.png`); }
console.log('CLOSEUP OK');
ws.close(); edge.kill(); srv.kill(); await sleep(200); try { rmSync(profile, { recursive: true, force: true }); } catch {}
