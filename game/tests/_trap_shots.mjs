// 危险物/地板可见性截图：按 tag 输出 tests/evidence/vis_<tag>_N.png
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)); const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence'); mkdirSync(evDir, { recursive: true });
const tag = process.argv[2] || 'cur';
const HTTP_PORT = 8782, PORT = 9542; const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-vis-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,800', `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`], { stdio: 'ignore' });
let targets = null; for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {} await sleep(200); }
const page = targets.find(t => t.type === 'page' && t.url.includes('index.html')); const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); };
await send('Runtime.enable'); await sleep(800);
for (let i = 0; i < 120; i++) { if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`) === true) break; await sleep(250); }
const sum = JSON.parse(await evalJs(`JSON.stringify(LEVELS.map((l,i)=>({i, spikes:(l.spikes||[]).length, fall:(l.falling||[]).length, swing:(l.swingLogs||[]).length, mons:(l.monsters||[]).length, beast:(l.beasts||[]).length, w:l.width, firstSpike:(l.spikes&&l.spikes[0])?Math.round(l.spikes[0].x):null, firstMon:(l.monsters&&l.monsters[0])?Math.round(l.monsters[0].x):null})))`));
console.log('levels with spikes:', sum.filter(s => s.spikes > 0).slice(0, 8).map(s => `L${s.i + 1}(sp${s.spikes},f${s.fall},sw${s.swing},m${s.mons},b${s.beast},x=${s.firstSpike},w=${s.w})`).join(' '));
console.log('levels with monsters:', sum.filter(s => s.mons > 0).slice(0, 6).map(s => `L${s.i + 1}(m${s.mons},mx=${s.firstMon},sp${s.spikes})`).join(' '));
// 取一个同时有尖刺/怪兽/摆动/天降的关卡：取 spike 最多且带 monsters 的
const pick = sum.filter(s => s.spikes > 0 && s.mons > 0).sort((a, b) => (b.spikes + b.mons) - (a.spikes + a.mons))[0] || sum.find(s => s.spikes > 0) || sum[0];
const pick2 = sum.filter(s => s.fall > 0 && s.w_ok !== false && s.swing > 0)[0] || sum.filter(s => s.fall > 0)[0] || sum[0];
async function viewLevel(idx, targetX, name) {
  await evalJs(`(function(){ loadLevel(${idx}); screen='playing'; updateUI();
    const tx=${targetX};
    state.player.x = Math.max(40, Math.min((state.level.width||2800)-520, tx-170));
    state.player.y = 100; state.player.vy = 0; state.player.vx = 0;
    camWorldX = Math.max(480, Math.min(state.player.x+14, (state.level.width||3000)-480));
    return true; })()`);
  await sleep(700); await shot(name);
}
await viewLevel(pick.i, pick.firstSpike, `vis_${tag}_spikes.png`);
await viewLevel(pick.i, pick.firstMon, `vis_${tag}_monster.png`);
await viewLevel(pick2.i, (pick2.firstSpike || 600), `vis_${tag}_hazards.png`);
console.log('pick', pick.i + 1, 'pick2', pick2.i + 1, 'EXC', JSON.stringify(exceptions.slice(0, 3)));
ws.close(); edge.kill(); srv.kill(); await sleep(300); try { rmSync(profile, { recursive: true, force: true }); } catch {}
