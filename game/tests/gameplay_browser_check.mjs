// 玩法升级 v2 实机验收（无头 Edge + CDP）：
// HUD 连击/护盾/冲刺、虚拟冲刺键与触控、金冠星/护盾拾取、护盾保命、连击计分、过关面板、手机布局与截图
// 执行：node tests/gameplay_browser_check.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)); const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence'); mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8794, PORT = 9554;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
const ok = (name, cond, info) => { R.push({ name, ok: !!cond, info: info === undefined ? '' : info }); };

const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-play-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--window-size=1280,800', '--autoplay-policy=no-user-gesture-required',
    `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 80; i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break;
  } catch {}
  await sleep(200);
}
const page = targets.find(t => t.type === 'page' && t.url.includes('index.html'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
  }
};
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => {
  const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params }));
});
const evalJs = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value;
};
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64'));
};
const key = (code, down) => evalJs(`window.dispatchEvent(new KeyboardEvent('${down ? 'keydown' : 'keyup'}',{code:'${code}',bubbles:true})); true`);

try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await sleep(600);
  let ready = false;
  for (let i = 0; i < 140; i++) {
    if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`) === true) { ready = true; break; }
    await sleep(250);
  }
  ok('页面与 3D 资源就绪', ready);
  await shot('gp_start.png');

  // 开始游戏（第一关）
  await evalJs(`document.getElementById('btnPrimary').click(); true`);
  let started = false;
  for (let i = 0; i < 60; i++) {
    if (await evalJs(`screen==='playing'`) === true) { started = true; break; }
    await sleep(200);
  }
  ok('进入第 1 关 playing', started);
  await sleep(400);

  // 1) 新 HUD 与虚拟冲刺键存在
  const hud = await evalJs(`JSON.stringify({
    powerBar:!!document.getElementById('powerBar'),
    dashBtn:!!document.getElementById('btnDash'),
    combo:!!document.getElementById('hcombo'),
    dots:document.querySelectorAll('#pShield .dot').length,
    dashFill:!!document.getElementById('pDashFill'),
    btnRect:(function(){const r=document.getElementById('btnDash').getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};})(),
    jumpRect:(function(){const r=document.getElementById('btnJump').getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};})(),
    pbarText:document.getElementById('pShield').textContent.trim(),
    dashText:document.getElementById('pDashTxt').textContent
  })`);
  const H = JSON.parse(hud);
  ok('HUD 护盾/冲刺/连击元素齐全', H.powerBar && H.dashBtn && H.combo && H.dots === 2 && H.dashFill && H.btnRect.w > 40, JSON.stringify(H));
  ok('冲刺键在跳跃键左侧且不重叠', H.btnRect.x + H.btnRect.w <= H.jumpRect.x + 1 && Math.abs(H.btnRect.y - H.jumpRect.y) < 30,
    `dash.x2=${H.btnRect.x + H.btnRect.w} jump.x=${H.jumpRect.x}`);

  // 2) 键盘移动 + Shift 冲刺
  await key('KeyD', true); await sleep(420);
  const moved = await evalJs(`state.player.x`);
  await key('ShiftLeft', true); await sleep(70);
  const dash1 = await evalJs(`JSON.stringify({n:state.dashCount,cd:state.dashCd,t:state.dashT,dashTxt:document.getElementById('pDashTxt').textContent,fill:document.getElementById('pDashFill').style.width})`);
  await key('ShiftLeft', false); await key('KeyD', false);
  const D1 = JSON.parse(dash1);
  ok('键盘 D 右移 + Shift 触发星刃冲刺', moved > 70 && D1.n >= 1 && D1.cd > 0, `x=${moved.toFixed(0)} dashCount=${D1.n} cd=${D1.cd.toFixed(2)} hud="${D1.dashTxt}"`);
  await sleep(1300);
  const dashReady = await evalJs(`JSON.stringify({txt:document.getElementById('pDashTxt').textContent,ok:document.getElementById('pDash').classList.contains('ok'),fill:document.getElementById('pDashFill').style.width})`);
  ok('冲刺冷却结束后 HUD 回到就绪', JSON.parse(dashReady).ok && JSON.parse(dashReady).txt.includes('就绪'), dashReady);
  // 冲刺实测后重开本关，得到确定性的初始状态（避免冲刺惯性把角色带进沟里影响后续断言）
  await evalJs(`(function(){ restartLevel(); return screen; })()`);
  await sleep(350);

  // 3) 镜头移动到金冠星/护盾星附近并截图（先看外观，再拾取）
  await evalJs(`(function(){ state.player.x=1390; state.player.y=434; state.player.vx=0; state.player.vy=0; state.player.onGround=true; state.prevPlayerPos={x:1390,y:434}; state.prevPlayerBottom=468; state.combo=0; state.comboT=0; return true; })()`);
  await sleep(1000);
  console.log('PICKUP_VIEW', await evalJs(`JSON.stringify({px:Math.round(state.player.x),py:Math.round(state.player.y),g:state.player.onGround,cam:Math.round(camWorldX),scr:screen})`));
  await shot('gp_pickups.png');
  const vis = await evalJs(`JSON.stringify({
    gold:state.goldStars.length, shieldN:state.shieldStars.length,
    goldCol:state.goldStars.filter(s=>s.collected).length,
    cam:Math.round(camWorldX)
  })`);
  ok('第 1 关含 2 枚金冠星 + 1 枚护盾星', JSON.parse(vis).gold === 2 && JSON.parse(vis).shieldN === 1, vis);

  // 4) 拾取金冠星 → 连击 ×1；再拾 2 个（金冠/星）→ ×2 连击并加分
  const pickAt = async (ex) => {
    await evalJs(`(function(){ ${ex} return true; })()`);
    await sleep(140);
  };
  await pickAt(`var g=state.goldStars.find(s=>!s.collected); state.player.x=g.x-14; state.player.y=g.y-17; state.player.vx=0; state.player.vy=0;`);
  const afterG1 = await evalJs(`JSON.stringify({combo:state.combo,col:state.goldStars.filter(s=>s.collected).length,score:state.runScore,hud:document.getElementById('hcombo').textContent,on:document.getElementById('hcombo').classList.contains('on')})`);
  const A1 = JSON.parse(afterG1);
  ok('拾取金冠星：combo=1 且 HUD 显示连击', A1.col >= 1 && A1.combo >= 1 && A1.on, afterG1);

  await pickAt(`var g=state.goldStars.find(s=>!s.collected); if(g){state.player.x=g.x-14; state.player.y=g.y-17; state.player.vx=0; state.player.vy=0;}`);
  await pickAt(`var st=state.stars.find(s=>!s.collected && Math.abs(s.y-438)<3); state.player.x=st.x-14; state.player.y=st.y-17; state.player.vx=0; state.player.vy=0;`);
  const afterC3 = await evalJs(`JSON.stringify({combo:state.combo,comboMax:state.comboMax,runScore:state.runScore,hud:document.getElementById('hcombo').textContent,mult:comboMult(state.combo),hScore:document.getElementById('hScore').textContent})`);
  const C3 = JSON.parse(afterC3);
  ok('3 连击后倍率 ≥×2 并计入奖励分', C3.combo >= 3 && C3.mult >= 2 && C3.comboMax >= 2 && C3.runScore > 0 && /×[2-5]/.test(C3.hud),
    afterC3);

  // 5) 星之护盾拾取 → 层数 / HUD 圆点 / 3D 光环
  await pickAt(`var s=state.shieldStars[0]; state.player.x=s.x-14; state.player.y=s.y-17; state.player.vx=0; state.player.vy=0;`);
  await sleep(120);
  const sh1 = await evalJs(`JSON.stringify({shield:state.shield,dotsOn:document.querySelectorAll('#pShield .dot.on').length,ok:document.getElementById('pShield').classList.contains('ok'),aura:!!(ThreeApp._aura&&ThreeApp._aura.shield.visible)})`);
  const S1 = JSON.parse(sh1);
  ok('拾取护盾星：护盾 +1、HUD 亮点、3D 护盾光环出现', S1.shield === 1 && S1.dotsOn === 1 && S1.ok && S1.aura, sh1);

  // 叠满 2 层：站到安全平台截图看光环
  await evalJs(`(function(){ state.player.x=880; state.player.y=398; state.player.vx=0; state.player.vy=0; state.prevPlayerPos={x:880,y:398}; state.prevPlayerBottom=432; state.shield=2; state.invuln=0; return true; })()`);
  await sleep(700);
  await shot('gp_shield_aura.png');
  const sh2 = await evalJs(`JSON.stringify({dotsOn:document.querySelectorAll('#pShield .dot.on').length,fill:document.getElementById('pDashFill').style.width})`);
  ok('护盾 2 层时 HUD 亮起 2 个圆点', JSON.parse(sh2).dotsOn === 2, sh2);

  // 6) 护盾保命：把玩家放到尖刺上，应消耗护盾并传送回安全点，不失败
  const before = await evalJs(`JSON.stringify({spikeX:state.level.spikes[0].x, sx:state.safeX})`);
  const B = JSON.parse(before);
  await evalJs(`(function(){ state.invuln=0; state.safeX=${B.spikeX - 37}; state.safeY=426; state.player.x=${B.spikeX + 2}; state.player.y=426; state.player.vx=0; state.player.vy=0; return true; })()`);
  await sleep(450);
  const saved = await evalJs(`JSON.stringify({screen:screen,shield:state.shield,shieldUsed:state.shieldUsed,shielded:state.shielded,invuln:state.invuln,px:Math.round(state.player.x),spikeX:state.level.spikes[0].x})`);
  const SV = JSON.parse(saved);
  ok('致命时护盾保命：传送回安全点且不失败', SV.screen === 'playing' && SV.shieldUsed >= 1 && SV.shield === 1 && SV.px < SV.spikeX,
    saved);

  // 7) 过关结算：传送到终点旗 → cleared 面板含金冠/连击项
  const totalBefore = await evalJs(`totalScore`);
  await evalJs(`(function(){ state.invuln=0; state.player.x=state.level.exit.x-20; state.player.y=state.level.exit.y-50; state.player.vx=0; state.player.vy=0; return true; })()`);
  await sleep(700);
  const cleared = await evalJs(`JSON.stringify({screen:screen,total:totalScore,before:${totalBefore},lr:lastLevelResult?{gold:lastLevelResult.gold,goldTotal:lastLevelResult.goldTotal,goldLine:lastLevelResult.goldLine,starLine:lastLevelResult.starLine,stompLine:lastLevelResult.stompLine,bonusLine:lastLevelResult.bonusLine,timeBonus:lastLevelResult.timeBonus,comboMax:lastLevelResult.comboMax,levelScore:lastLevelResult.levelScore}:null,panel:document.getElementById('pdata').textContent})`);
  const CL = JSON.parse(cleared);
  ok('到达终点旗进入过关面板', CL.screen === 'cleared' && !!CL.lr && CL.total > CL.before, cleared);
  const expectScore = CL.lr ? CL.lr.starLine + CL.lr.goldLine + CL.lr.stompLine + CL.lr.bonusLine + 200 + CL.lr.timeBonus : -1;
  ok('结算 = 星星 + 金冠 + 击杀 + 连击奖励 + 过关基础分 + 时间奖励，且面板展示金冠/连击',
    CL.lr && CL.lr.gold >= 2 && CL.lr.goldLine === CL.lr.gold * 300 && CL.lr.bonusLine > 0 &&
    CL.lr.levelScore === expectScore && CL.total === CL.before + CL.lr.levelScore &&
    /金冠/.test(CL.panel) && /连击\/击杀/.test(CL.panel),
    `levelScore=${CL.lr && CL.lr.levelScore} expect=${expectScore} gold=${CL.lr && CL.lr.gold} bonus=${CL.lr && CL.lr.bonusLine} panel="${CL.panel}"`);
  await shot('gp_cleared.png');

  // 8) 手机布局 + 触控冲刺键
  await evalJs(`document.getElementById('btnPrimary').click(); true`); // 下一关
  await sleep(500);
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await sleep(900);
  const mob = await evalJs(`JSON.stringify((function(){
    const r=id=>{const e=document.getElementById(id); const b=e.getBoundingClientRect(); const cs=getComputedStyle(e); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),disp:cs.display};};
    return {dash:r('btnDash'),jump:r('btnJump'),right:r('btnRight'),pbar:r('powerBar'),hudL:r('hudL'),hudR:r('hudR'),vw:innerWidth,vh:innerHeight,screen:screen};
  })())`);
  const M = JSON.parse(mob);
  const noOv = (a, b) => (a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  ok('手机竖构图/横屏下冲刺键与跳跃、右移键不重叠', M.screen === 'playing' && M.dash.disp !== 'none' && M.jump.disp !== 'none' && noOv(M.dash, M.jump) && noOv(M.dash, M.right) && noOv(M.dash, M.pbar) && noOv(M.pbar, M.hudR) && noOv(M.pbar, M.hudL),
    JSON.stringify({ dash: M.dash, jump: M.jump, right: M.right, pbar: M.pbar, hudL: M.hudL, hudR: M.hudR, vw: M.vw, vh: M.vh }));
  ok('手机下冲刺键在视口内', M.dash.x >= 0 && M.dash.x + M.dash.w <= M.vw && M.dash.y >= 0 && M.dash.y + M.dash.h <= M.vh, JSON.stringify(M.dash));
  await shot('gp_mobile.png');

  const touch = await evalJs(`(function(){
    const b=document.getElementById('btnDash');
    b.dispatchEvent(new PointerEvent('pointerdown',{pointerId:7,bubbles:true,cancelable:true}));
    const inp=currentInput();
    const down={dash:touchState.dash, inp:!!inp.dash, active:b.classList.contains('active')};
    b.dispatchEvent(new PointerEvent('pointerup',{pointerId:7,bubbles:true,cancelable:true}));
    const up={dash:touchState.dash, inp:!!currentInput().dash, active:b.classList.contains('active')};
    return JSON.stringify({down,up});
  })()`);
  const T = JSON.parse(touch);
  ok('虚拟冲刺键触控：按下 dash=true，抬起复位', T.down.dash && T.down.inp && T.up.dash === false && T.up.inp === false, touch);
  await sleep(300);
  await send('Emulation.clearDeviceMetricsOverride');

  const err = await evalJs(`JSON.stringify({renderErr:window.__renderErr?String(window.__renderErr):null,threeErr:window.ThreeApp?ThreeApp.error:null})`);
  ok('全程无 JS / 渲染异常', exceptions.length === 0 && JSON.parse(err).renderErr === null && JSON.parse(err).threeErr === null,
    JSON.stringify({ exc: exceptions.slice(0, 3), err }));
} catch (e) {
  ok('测试脚本执行未抛出异常', false, String(e && e.stack || e));
} finally {
  try { ws.close(); } catch {}
  try { edge.kill(); } catch {}
  try { srv.kill(); } catch {}
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
let fail = 0;
for (const r of R) { if (!r.ok) fail++; console.log(`[${r.ok ? 'PASS' : 'FAIL'}] ${r.name} :: ${r.info}`); }
console.log(`\n玩法升级实机验收：${R.length - fail}/${R.length} 通过`);
process.exit(fail ? 1 : 0);
