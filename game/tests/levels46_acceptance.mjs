// SH-11 46 关全量实机验收：Edge headless + CDP，逐关 loadLevel + 真实 WebGL render
// 执行：node tests/levels46_acceptance.mjs [--disable-gpu]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence');
mkdirSync(evDir, { recursive: true });
const PORT = 9518;
const URL_ = 'file:///C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/index.html?intro=0';
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-46-'));
const extra = process.argv.slice(2);
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1280,800', ...extra, URL_
], { stdio: ['ignore', 'pipe', 'pipe'] });
let errTail = '';
edge.stderr.on('data', d => { errTail = (errTail + d).slice(-1200); });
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
async function screenshot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64'));
}
await send('Runtime.enable'); await send('Page.enable');
await sleep(1500);

// 逐关真实渲染（调用页面内 render()，走完整 WebGL 管线），收集 glError / 异常 / 数据
const loop = await evalJs(`(function(){
  const out=[]; let glErr=0, thrown=0;
  for(let i=0;i<LEVELS.length;i++){
    try{
      loadLevel(i); screen='playing'; updateUI(); render();
      const e=gl.getError(); if(e!==gl.NO_ERROR){glErr++;}
      out.push({i:i+1, id:LEVELS[i].id, name:LEVELS[i].name,
        stars:LEVELS[i].stars.length, spikes:LEVELS[i].spikes.length,
        plats:LEVELS[i].platforms.length,
        moving:LEVELS[i].platforms.filter(p=>p.type==='moving'||p.moveX||p.moveY).length,
        hLevel:document.getElementById('hLevel').textContent,
        hStars:document.getElementById('hStars').textContent,
        hint:(LEVELS[i].hint||'').length, glErr:e});
    }catch(err){ thrown++; out.push({i:i+1, error:String(err)}); }
  }
  return JSON.stringify({out,glErr,thrown,
    totalStars:LEVELS.reduce((a,l)=>a+l.stars.length,0),
    totalMoving:LEVELS.reduce((a,l)=>a+l.platforms.filter(p=>p.type==='moving'||p.moveX||p.moveY).length,0),
    par:CONFIG.scoring.levelParSeconds.length});
})()`);
const R = JSON.parse(loop);
const bad = R.out.filter(x => x.error || x.glErr !== 0 || x.hLevel !== (x.i + '/46') || x.hint === 0);
console.log('[INFO] 逐关渲染:', R.out.length, '关 / 总星', R.totalStars, '/ 移动平台', R.totalMoving, '/ par', R.par);
console.log('[INFO] 逐关明细(节选):', JSON.stringify([R.out[0], R.out[22], R.out[45]]));
console.log('[PASS?] 46 关逐关渲染无异常 / glError=0 / HUD 关号正确 / hint 非空:', bad.length === 0 && R.thrown === 0 && R.glErr === 0, bad);
if (bad.length) console.log('[FAIL detail]', JSON.stringify(bad));

// SH-13 卷轴相机：玩家推进到关卡中段后，相机应跟随且视锥剔除生效、无 glError
const cam = await evalJs(`(function(){
  loadLevel(45); screen='playing';
  const w=state.level.width;
  state.player.x=Math.round(w/2); state.player.y=426;
  camWorldX=state.player.x; visDt=1/60;
  render(); updateUI();
  const e1=gl.getError();
  const drawn=state.platforms.filter(r=>inViewX(r.x+r.w/2,260)).length;
  const out={width:w, playerX:state.player.x, camWorldX:camWorldX, drawn:drawn,
    total:state.platforms.length, glErr:e1,
    prog:document.getElementById('progFill').style.width,
    progTxt:document.getElementById('progTxt').textContent,
    hLevel:document.getElementById('hLevel').textContent};
  loadLevel(0); camWorldX=480;
  return JSON.stringify(out);
})()`);
const CM = JSON.parse(cam);
const camOk = CM.camWorldX > 1000 && CM.drawn < CM.total && CM.glErr === 0
  && parseFloat(CM.prog) > 40 && parseFloat(CM.prog) < 60;
console.log('[PASS?] 长关卡卷轴相机跟随 + 视锥剔除 + 进度条:', camOk, CM);

// 关卡链路：第 46 关后 nextLevel 应进入 victory；startGame 应回到第 1 关
const chain = await evalJs(`(function(){
  loadLevel(45); screen='playing'; nextLevel();
  const a={screen:screen};
  startGame();
  const b={screen:screen, idx:state.levelIndex, hLevel:document.getElementById('hLevel').textContent,
    totalScore:totalScore, totalStars:totalStars, stars:state.stars.filter(s=>s.collected).length};
  return JSON.stringify({victory:a,restart:b});
})()`);
const C = JSON.parse(chain);
console.log('[PASS?] 第46关→通关 + 再玩一次重置:', C.victory.screen === 'victory' && C.restart.screen === 'playing' && C.restart.idx === 0 && C.restart.totalScore === 0 && C.restart.totalStars === 0, C);

// 代表性截图：第 1 关 / 第 23 关 / 第 46 关
for (const [i, name] of [[0, 'SH11_46_level01.png'], [22, 'SH11_46_level23.png'], [45, 'SH11_46_level46.png']]) {
  await evalJs(`(function(){loadLevel(${i});screen='playing';updateUI();render();return 'ok';})()`);
  await sleep(120);
  await screenshot(name);
}
console.log('[INFO] 已保存 3 张代表性关卡截图');

console.log('EXCEPTIONS:', JSON.stringify(exceptions));
console.log('EDGE_STDERR_TAIL:', errTail.replace(/\r?\n/g, ' | ').slice(-300));
writeFileSync(join(evDir, 'SH11_levels46_results.json'), JSON.stringify({
  ts: new Date().toISOString(), extra, levels: R.out.length, totalStars: R.totalStars,
  totalMoving: R.totalMoving, par: R.par, glErr: R.glErr, thrown: R.thrown, bad,
  chain: C, camera: CM, camOk, exceptions, detail: R.out
}, null, 2), 'utf8');
ws.close(); edge.kill();
await sleep(600);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(bad.length || R.thrown || R.glErr || exceptions.length || !camOk ? 1 : 0);
