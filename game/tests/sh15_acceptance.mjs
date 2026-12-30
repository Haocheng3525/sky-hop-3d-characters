// SH-15 实机验收：Edge headless + CDP，真实 WebGL 渲染 + 真实键盘，赛璐璐/天气/怪兽/天降
// 执行：node tests/sh15_acceptance.mjs [--disable-gpu]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence');
mkdirSync(evDir, { recursive: true });
const PORT = 9523;
const URL_ = 'file:///C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/index.html?intro=0';
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-sh15-'));
const extra = process.argv.slice(2);
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1280,800', ...extra, URL_
], { stdio: ['ignore', 'pipe', 'pipe'] });
let errTail = '';
edge.stderr.on('data', d => { errTail = (errTail + d).slice(-1200); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; let failures = 0;
function check(name, ok, detail) {
  results.push({ name, pass: !!ok, detail });
  if (!ok) failures++;
  console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
}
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
async function key(type, code, keyName) {
  await send('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: code === 'Space' ? 32 : 0 });
}
async function screenshot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64'));
}
await send('Runtime.enable'); await send('Page.enable');
await sleep(1500);

// S1 无异常 + 基础信息
const info = JSON.parse(await evalJs(`JSON.stringify({
  glErr: gl.getError(), levels: LEVELS.length, title: document.title, screen: screen,
  hazards: !!(CONFIG.hazards&&CONFIG.hazards.walker&&CONFIG.hazards.flyer&&CONFIG.hazards.falling),
  toon: !!locMesh.toon, weatherLoc: !!locSky.weather,
  meshes: Object.fromEntries(Object.entries(meshes).map(([k,v])=>[k,v.count]))
})`));
check('S1 页面无异常 / WebGL glError=0 / hazards 契约就绪',
  info.glErr === 0 && info.levels === 46 && info.hazards && info.toon && info.weatherLoc, info);
await screenshot('SH15_00_start.png');

// S2 46 关每关玩法不同 + 怪兽/天降/天气分布
const gameplay = JSON.parse(await evalJs(`JSON.stringify({
  hints: new Set(LEVELS.map(l=>l.hint)).size,
  recipes: new Set(LEVELS.map(l=>(l.monsters||[]).map(m=>m.kind).join(',')+'|'+(l.falling||[]).map(f=>f.kind).join(','))).size,
  walkers: LEVELS.reduce((n,l)=>n+(l.monsters||[]).filter(m=>m.kind==='walker').length,0),
  flyers: LEVELS.reduce((n,l)=>n+(l.monsters||[]).filter(m=>m.kind==='flyer').length,0),
  falling: LEVELS.reduce((n,l)=>n+(l.falling||[]).length,0),
  weather: LEVELS.reduce((a,l)=>{a[l.weather]=(a[l.weather]||0)+1;return a;},{})
})`));
check('S2 46 关玩法差异化 + 怪兽 54/45 + 天降 62 + 三套天气',
  gameplay.hints >= 25 && gameplay.recipes >= 15 && gameplay.walkers === 54
  && gameplay.flyers === 45 && gameplay.falling === 62
  && gameplay.weather.dusk > 0 && gameplay.weather.mist > 0 && gameplay.weather.starrain > 0, gameplay);

// S3 开始游戏 + 三套天气逐关渲染无异常并截图
await evalJs('startGame()');
await sleep(200);
const s0 = JSON.parse(await evalJs('JSON.stringify({screen:screen,weather:curWeather,air:state.airJumpsUsed})'));
check('S3 开始进入 playing（黄昏晴空）', s0.screen === 'playing' && s0.weather === 'dusk', s0);
await screenshot('SH15_01_dusk_playing.png');

const weatherShots = [
  [22, 'SH15_02_mist_L23.png', 'mist'],
  [45, 'SH15_03_starrain_L46.png', 'starrain']
];
let wOk = true, wDetail = [];
for (const [idx, file, want] of weatherShots) {
  const r = JSON.parse(await evalJs(`(function(){loadLevel(${idx});screen='playing';updateUI();render();
    return JSON.stringify({weather:curWeather,glErr:gl.getError(),monsters:state.level.monsters.length,falling:state.level.falling.length});})()`));
  wDetail.push({ level: idx + 1, ...r });
  if (r.weather !== want || r.glErr !== 0) wOk = false;
  await sleep(120);
  await screenshot(file);
}
check('S4 薄雾晨光(L23) / 暮色星雨(L46) 天气切换与怪兽天降渲染 glError=0', wOk, wDetail);

// S4b 危险物近景：主角站真实平台顶，令天降陷阱处于预警阶段，同框展示巡逻怪/飞行怪/落石预警圈
const hazScene = JSON.parse(await evalJs(`(function(){
  loadLevel(45); screen='playing';
  const f=state.level.falling[0];
  // 令首个天降陷阱落入 warn 阶段中点，展示地面红圈预警
  const period=f.period, warn=f.warn, k=Math.max(0,Math.ceil((warn*0.55-f.phase)/period));
  state.levelTime=k*period+warn*0.55-f.phase;
  const anchor=f.x;
  // 把玩家放到离落点最近的平台顶面
  let best=state.platforms[0],bd=1e9;
  for(const p of state.platforms){const d=Math.abs(p.x+p.w/2-anchor);if(d<bd){bd=d;best=p;}}
  state.player.x=clamp(anchor-70,0,state.level.width-28);
  state.player.y=best.y-34; state.player.onGround=true;
  camWorldX=clamp(anchor,480,state.level.width-480);
  updateUI(); render();
  return JSON.stringify({anchor,phase:computeFallingRect(f,state.levelTime).phase,
    glErr:gl.getError(),monsters:state.level.monsters.length,falling:state.level.falling.length});
})()`));
await sleep(160);
await screenshot('SH15_05_hazards_closeup.png');
check('S4b 怪兽/天降陷阱近景渲染 glError=0', hazScene.glErr === 0, hazScene);

// S5a 真实 CDP 键盘绑定与起跳 smoke（headless 低帧率下只验证键盘事件已接管输入并触发离地）
await evalJs('clearInput();loadLevel(0);screen="playing";camWorldX=480;');
await key('keyDown', 'Space', ' ');
await sleep(180);
const kb = JSON.parse(await evalJs('JSON.stringify({held:keys.has("jump"),onGround:state.player.onGround,vy:Math.round(state.player.vy)})'));
await key('keyUp', 'Space', ' ');
check('S5a 真实键盘 Space 绑定生效并触发起跳', kb.held === true && kb.onGround === false && kb.vy < 0, kb);

// S5b 确定性注入验证二段跳物理仍生效（与 SH-14 同一套 stepPhysics，避免 CDP 边沿漏采）
const dj = JSON.parse(await evalJs(`(function(){
  loadLevel(0);screen='playing';
  const st=createLevelState(0), base=st.player.y;
  let minY=base, dbl=0;
  for(let i=0;i<4;i++) stepPhysics(st,{left:false,right:false,jumpHeld:false});
  for(let i=0;i<46;i++){
    const jh=i<20||(i>=24&&i<44);
    const ev=stepPhysics(st,{left:false,right:false,jumpHeld:jh});
    if(ev.doubleJumped)dbl++;
    minY=Math.min(minY,st.player.y);
  }
  return JSON.stringify({gain:Number((base-minY).toFixed(1)),dbl,maxAirJumps:CONFIG.physics.maxAirJumps});
})()`));
check('S5b 二段跳物理仍生效（爬升 >140px 且触发 1 次二段跳）',
  dj.gain > 140 && dj.dbl === 1 && dj.maxAirJumps === 1, dj);
await screenshot('SH15_04_doublejump.png');

// S6 踩头与怪兽/天降陷阱判定生效（纯 CORE 函数模拟）
const haz = JSON.parse(await evalJs(`(function(){
  // 找到第一个含 walker 的关卡，把玩家放到怪正上方下落，验证踩头消灭+弹起
  const li=LEVELS.findIndex(l=>(l.monsters||[]).some(m=>m.kind==='walker'));
  loadLevel(li);screen='playing';
  const mi=state.level.monsters.findIndex(m=>m.kind==='walker');
  const m=computeMonsterRect(state.level.monsters[mi],0);
  state.player.x=m.x+2; state.player.y=m.y-34; state.player.vy=200; state.player.onGround=false;
  state.prevPlayerPos={x:state.player.x,y:state.player.y};
  let stomped=0;
  for(let f=0;f<12;f++){
    const ev=stepPhysics(state,{left:false,right:false,jumpHeld:false});
    stomped+=ev.stomped; if(ev.stomped||ev.died) break;
  }
  return JSON.stringify({level:li+1,stomped:stomped,alive:state.monsters[mi].alive,vy:Math.round(state.player.vy),stompScore:state.stompScore});
})()`));
check('S6 踩头消灭巡逻怪并弹起 + 得分 150', haz.stomped === 1 && haz.alive === false && haz.vy < 0 && haz.stompScore === 150, haz);

// S7 46 关逐关渲染 glError=0
const loop = JSON.parse(await evalJs(`(function(){
  let err=0,bad=[];
  for(let i=0;i<LEVELS.length;i++){
    loadLevel(i);screen='playing';updateUI();render();
    const e=gl.getError(); if(e!==gl.NO_ERROR){err++;bad.push([i+1,e]);}
  }
  loadLevel(0);
  return JSON.stringify({err,bad,levels:LEVELS.length});
})()`));
check('S7 46 关逐关渲染 glError=0', loop.err === 0 && loop.levels === 46, loop);

check('S8 Runtime.exceptionThrown = 0', exceptions.length === 0, exceptions);
console.log('\nEDGE_STDERR_TAIL:', errTail.replace(/\r?\n/g, ' | ').slice(-260));
console.log('SH-15 实机验收合计失败项:', failures, '/ 共', results.length, '项');
writeFileSync(join(evDir, 'SH15_acceptance_results.json'),
  JSON.stringify({ ts: new Date().toISOString(), extra, failures, total: results.length, results, exceptions }, null, 2), 'utf8');
ws.close(); edge.kill();
await sleep(600);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(failures ? 1 : 0);
