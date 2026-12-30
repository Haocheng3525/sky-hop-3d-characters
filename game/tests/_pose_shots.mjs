// 奔跑/跳跃姿态视觉证据：tests/evidence/pose_run.png / pose_jump.png
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const evDir = join(root, 'tests', 'evidence');
const HTTP_PORT = 8793, PORT = 9553; const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(650);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-pose-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,800', `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`], { stdio: 'ignore' });
let targets = null; for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {} await sleep(200); }
const page = targets.find(t => t.type === 'page' && t.url.includes('index.html')); const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); };
const keyEv = (type, code, key, vk) => send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });
await send('Runtime.enable'); await send('Page.enable'); await sleep(700);
for (let i = 0; i < 120; i++) { if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`) === true) break; await sleep(250); }
await evalJs(`(function(){ loadLevel(0); screen='playing'; updateUI();
  window.__pin=140; (function pin(){ if(window.__pin){ try{ if(state.player.x>window.__pin) state.player.x=window.__pin; }catch(e){} requestAnimationFrame(pin); } })();
  return true; })()`);
await sleep(400);
await keyEv('keyDown', 'ArrowRight', 'ArrowRight', 39);
await sleep(500);
await shot('pose_run.png');
await keyEv('keyDown', 'Space', ' ', 32);
await sleep(230);
await shot('pose_jump.png');
await keyEv('keyUp', 'Space', ' ', 32);
await keyEv('keyUp', 'ArrowRight', 'ArrowRight', 39);
console.log('POSE', await evalJs(`JSON.stringify({screen, x:+state.player.x.toFixed(1), y:+state.player.y.toFixed(1), onGround:state.player.onGround})`));
ws.close(); edge.kill(); srv.kill(); await sleep(200); try { rmSync(profile, { recursive: true, force: true }); } catch {}
