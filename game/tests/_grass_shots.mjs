// 草地地形模块与隐藏式尖刺「游戏内实拍」：贴近尖刺时触发升起与尘土粒子
// 执行：node tests/_grass_shots.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)); const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence'); mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8784, PORT = 9544; const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-grass-'));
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
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description);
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
await send('Runtime.enable'); await sleep(800);
for (let i = 0; i < 120; i++) {
  if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`) === true) break;
  await sleep(250);
}
// 第 1 关首组尖刺（x≈637）：玩家静止站在其左侧 62px 处，距离 <135 触发升起
const info = JSON.parse(await evalJs(`(function(){
  loadLevel(0); screen='playing'; updateUI();
  const sp=state.level.spikes[0], tr=getSpikeTriangles(sp)[0];
  const cx=tr.x+tr.w/2, top=tr.y+tr.h;
  state.player.x=cx-62-14; state.player.y=top-34;
  state.player.vx=0; state.player.vy=0; state.player.onGround=true; state.player.facing=1;
  camWorldX=cx; camCurX=0; camCurY=0;
  return JSON.stringify({cx,top,px:state.player.x,py:state.player.y});
})()`));
console.log('TRIGGER', info);
await sleep(110); await shot('vis_grass_near_spike_dust.png');
await sleep(420); await shot('vis_grass_near_spike_up.png');
// 常规关卡视角（稍近但仍为游戏标准机位）：玩家贴近尖刺、茂密草丛、小雏菊与升起铁刺同框
await evalJs(`(function(){
  window._grassGame=function(){
    ThreeApp.renderGame(state,{eye:[${info.cx}+160,290,470],center:[${info.cx},190,0],
      t:state.levelTime,W:canvas.width,H:canvas.height,camWorldX:${info.cx},selectedChar:0,dt:.016});
    if(window._grassGame) requestAnimationFrame(window._grassGame);
  }; window._grassGame(); return true;
})()`);
await sleep(260); await shot('vis_grass_gameplay.png');
await evalJs(`cancelAnimationFrame(window._grassGame); window._grassGame=null;`);
// 远离尖刺 0.55s 后回落，查看隐藏态与平齐覆草铁板
await evalJs(`(function(){ state.player.x=state.player.x-320; state.player.vx=0; camWorldX=${info.cx}; return true; })()`);
await sleep(600); await shot('vis_grass_spike_hidden.png');
// 贴近观察：把玩家放回尖刺旁并用近景相机复渲，展示模块接缝/草丝/土坑/铁刺细节
await evalJs(`(function(){
  loadLevel(0); screen='playing'; updateUI();
  state.player.x=${info.cx}-62; state.player.y=${info.top}-34; state.player.vx=0; state.player.vy=0;
  state.player.onGround=true; camWorldX=${info.cx};
  window._grassZoom=function(){
    ThreeApp.renderGame(state,{eye:[${info.cx}+40,150,190],center:[${info.cx},75,0],
      t:state.levelTime,W:canvas.width,H:canvas.height,camWorldX:${info.cx},selectedChar:0,dt:.016});
    requestAnimationFrame(window._grassZoom);
  }; window._grassZoom(); return true;
})()`);
await sleep(450); await shot('vis_grass_closeup.png');
console.log('EXC', JSON.stringify(exceptions.slice(0, 3)));
ws.close(); edge.kill(); srv.kill(); await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
