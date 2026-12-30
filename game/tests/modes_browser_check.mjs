// 多玩法类型实机验收（无头 Edge + CDP）：6 种模式入口/徽章/HUD/胜负条件/3D 特效、手机布局、截图
// 执行：node tests/modes_browser_check.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)); const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence'); mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8795, PORT = 9555;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
const ok = (name, cond, info) => { R.push({ name, ok: !!cond, info: info === undefined ? '' : info }); };

const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-modes-'));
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

try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await sleep(600);
  let ready = false;
  for (let i = 0; i < 140; i++) {
    if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`) === true) { ready = true; break; }
    await sleep(250);
  }
  ok('页面与 3D 资源就绪', ready);
  await shot('md_start.png');

  // 1) 开始面板 6 种玩法入口
  const chips = await evalJs(`JSON.stringify([...document.querySelectorAll('#modePick .mpChip')].map(b=>({mode:b.dataset.mode,txt:b.textContent,rect:(function(){const r=b.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};})()})))`);
  const chipArr = JSON.parse(chips);
  ok('开始面板展示 6 种玩法快捷入口', chipArr.length === 6 && new Set(chipArr.map(c => c.mode)).size === 6, chipArr.map(c => c.mode).join(','));
  const firstIdx = {};
  for (const c of chipArr) firstIdx[c.mode] = await evalJs(`LEVELS.findIndex(l=>l.mode==='${c.mode}')`);

  // 点选「竞速」入口
  await evalJs(`document.querySelector('#modePick .mpChip[data-mode="race"]').click(); true`);
  let raceEntered = false;
  for (let i = 0; i < 60; i++) {
    if (await evalJs(`screen==='playing'&&state.levelIndex===${firstIdx.race}`) === true) { raceEntered = true; break; }
    await sleep(150);
  }
  ok('点击竞速入口直达该模式首关', raceEntered, `L${firstIdx.race + 1}`);
  await sleep(350);
  const raceHud = await evalJs(`JSON.stringify({lbl:document.getElementById('hTimeLbl').textContent,val:document.getElementById('hTime').textContent,badge:document.getElementById('modeChip').textContent,limit:state.timeLimit,left:state.timeLeft})`);
  const rh = JSON.parse(raceHud);
  ok('竞速 HUD 显示倒计时与竞速徽章', rh.lbl === '倒计时' && rh.badge === '竞速' && rh.limit > 0 && rh.left < rh.limit, raceHud);
  await sleep(500);
  const left2 = await evalJs(`state.timeLeft`);
  ok('竞速倒计时持续递减', left2 < rh.left, `${rh.left.toFixed(2)} -> ${left2.toFixed(2)}`);

  // 2) 星蚀逃生：星蚀墙推进 + HUD 领先距离
  await evalJs(`loadLevel(${firstIdx.escape});screen='playing';true`);
  await sleep(1500);
  const esc = await evalJs(`JSON.stringify({mode:state.mode,tideSpeed:state.tideSpeed,tideX:state.tideX,spawnX:state.level.spawn.x,lbl:document.getElementById('hTimeLbl').textContent,badge:document.getElementById('modeChip').textContent,lead:document.getElementById('hTime').textContent,fxVisible:!!(window.ThreeApp&&ThreeApp._modeFX&&ThreeApp._modeFX.tide.visible)})`);
  const es = JSON.parse(esc);
  ok('星蚀逃生：星蚀潮可见并推进、HUD 领先距离', es.mode === 'escape' && es.tideSpeed > 0 && es.tideX > es.spawnX - 340 && es.lbl === '领先' && es.badge === '逃生' && es.fxVisible, esc);
  await evalJs(`state.tideX=state.player.x-140;true`);
  await sleep(150);
  await shot('md_escape_close.png');

  // 3) 怪兽清剿：终点锁 → 击杀达标解锁 → 通关
  await evalJs(`loadLevel(${firstIdx.purge});screen='playing';true`);
  await sleep(400);
  const purge0 = await evalJs(`JSON.stringify({locked:state.exitLocked,req:state.requiredKills,enemy:state.enemyTotal,lbl:document.getElementById('hTimeLbl').textContent,badge:document.getElementById('modeChip').textContent})`);
  const p0 = JSON.parse(purge0);
  ok('怪兽清剿：初始终点锁定且 HUD 显示剩余怪数', p0.locked && p0.req >= 1 && p0.enemy >= 1 && p0.lbl === '剩余怪' && p0.badge === '清剿', purge0);
  await evalJs(`state.player.x=state.level.exit.x;state.player.y=state.level.exit.y-34;true`);
  await sleep(250);
  const blocked = await evalJs(`screen==='playing'&&!!state.exitLocked`);
  ok('未达击杀数时抵达终点不通关', blocked);
  // 把所有怪兽标记为已击杀（实机验证解锁与结算流程）
  await evalJs(`state.monsters.forEach(m=>m.alive=false);state.beasts.forEach(b=>b.alive=false);state.kills=state.requiredKills;true`);
  await sleep(250);
  const opened = await evalJs(`!state.exitLocked && /未解锁/.test(document.getElementById('progTxt').textContent)===false`);
  ok('击杀达标后终点解锁', opened);
  await evalJs(`state.player.x=state.level.exit.x;state.player.y=state.level.exit.y-34;true`);
  await sleep(300);
  const purgeWin = await evalJs(`JSON.stringify({screen,title:document.getElementById('ptitle').textContent,clearBase:lastLevelResult&&lastLevelResult.clearBase})`);
  const pw = JSON.parse(purgeWin);
  ok('清剿模式通关并显示模式名与过关权重', pw.screen === 'cleared' && /怪兽清剿/.test(pw.title) && pw.clearBase >= 260, purgeWin);
  await shot('md_purge_cleared.png');

  // 4) 符文解谜：逐枚点亮 → 解锁 → 通关
  await evalJs(`loadLevel(${firstIdx.puzzle});screen='playing';true`);
  await sleep(400);
  const puz0 = await evalJs(`JSON.stringify({runes:state.runes.length,lit:state.runes.filter(r=>r.lit).length,locked:state.exitLocked,pRune:document.getElementById('pRune').style.display,txt:document.getElementById('pRuneTxt').textContent,lbl:document.getElementById('hTimeLbl').textContent})`);
  const pz = JSON.parse(puz0);
  ok('符文解谜：起点符文未点亮且终点锁定', pz.runes >= 3 && pz.lit === 0 && pz.locked && pz.pRune !== 'none' && pz.txt === '0/' + pz.runes && pz.lbl === '符文', puz0);
  await shot('md_puzzle.png');
  await evalJs(`state.runes.forEach((r,i)=>{if(i<state.runes.length-1){r.lit=true;}});true`);
  await sleep(200);
  const partial = await evalJs(`state.exitLocked`);
  ok('部分符文点亮时终点仍锁定', partial === true);
  await evalJs(`(function(){const r=state.runes[state.runes.length-1];state.player.x=r.x-14;state.player.y=r.y-17;state.prevPlayerPos={x:state.player.x,y:state.player.y};return true;})()`);
  await sleep(300);
  const puzOpen = await evalJs(`JSON.stringify({lit:state.runes.filter(r=>r.lit).length,locked:state.exitLocked,runeTxt:document.getElementById('pRuneTxt').textContent})`);
  ok('点亮最后一枚符文后终点解锁', JSON.parse(puzOpen).locked === false && JSON.parse(puzOpen).lit === pz.runes, puzOpen);
  await evalJs(`state.player.x=state.level.exit.x;state.player.y=state.level.exit.y-34;true`);
  await sleep(300);
  ok('符文解谜通关', await evalJs(`screen==='cleared'&&/符文解谜/.test(document.getElementById('ptitle').textContent)`));

  // 5) 星核坚守：进入光环启动、刷怪、坚守结束通关
  await evalJs(`loadLevel(${firstIdx.survival});screen='playing';true`);
  await sleep(400);
  const surv0 = await evalJs(`JSON.stringify({armed:state.holdArmed,hold:state.holdTime,arenaX:state.arenaX,arenaW:state.arenaW,lbl:document.getElementById('hTimeLbl').textContent,badge:document.getElementById('modeChip').textContent})`);
  const sv = JSON.parse(surv0);
  ok('星核坚守：初始未触发光环且 HUD 显示坚守', sv.armed === false && sv.hold > 0 && sv.arenaW >= 420 && sv.lbl === '坚守' && sv.badge === '坚守', surv0);
  await evalJs(`(function(){const p=state.activeRects.find(r=>r.x+r.w>state.arenaX+20&&r.x<state.arenaX+140&&r.w>=80)||state.activeRects[0];state.player.x=p.x+20;state.player.y=p.y-state.player.h;state.player.vy=0;state.invuln=8;return true;})()`);
  await sleep(2200);
  const surv1 = await evalJs(`JSON.stringify({armed:state.holdArmed,hold:state.holdTime,spawned:state.spawned,wave:state.wave,beasts:state.beasts.length,fxL:!!(window.ThreeApp&&ThreeApp._modeFX&&ThreeApp._modeFX.arenaL.visible)})`);
  const s1 = JSON.parse(surv1);
  ok('进入光环后坚守倒计时启动并刷出兽潮', s1.armed && s1.hold < sv.hold && s1.spawned >= 1 && s1.wave >= 1 && s1.fxL, surv1);
  await shot('md_survival.png');
  await evalJs(`(function(){const p=state.activeRects.find(r=>r.x+r.w>state.arenaX+20&&r.x<state.arenaX+140&&r.w>=80)||state.activeRects[0];state.player.x=p.x+20;state.player.y=p.y-state.player.h;state.player.vy=0;state.invuln=5;state.holdTime=0.05;return true;})()`);
  await sleep(350);
  const survWin = await evalJs(`JSON.stringify({screen,title:document.getElementById('ptitle').textContent,hold:state.holdTime,armed:state.holdArmed,result:state.result})`);
  ok('坚守时间结束直接通关', survWin.includes('"screen":"cleared"') && survWin.includes('星核坚守'), survWin);

  // 6) 复合模式 L21：竞速 + 星蚀双压
  await evalJs(`loadLevel(20);screen='playing';true`);
  await sleep(300);
  const dual = await evalJs(`JSON.stringify({mode:state.mode,limit:state.timeLimit,tide:state.tideSpeed,lbl:document.getElementById('hTimeLbl').textContent})`);
  const dl = JSON.parse(dual);
  ok('复合模式 L21 同时具备倒计时与星蚀潮', dl.mode === 'race' && dl.limit > 0 && dl.tide > 0 && dl.lbl === '倒计时', dual);

  // 7) 手机横屏布局：模式徽章/HUD/进度/入口不重叠、不出界
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await sleep(600);
  await evalJs(`screen='start';true`);
  await sleep(250);
  await shot('md_mobile.png');
  const mob = await evalJs(`JSON.stringify((function(){const r=id=>{const b=document.getElementById(id).getBoundingClientRect();return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),r:Math.round(b.right),b:Math.round(b.bottom)};};const chips=[...document.querySelectorAll('#modePick .mpChip')].map(b=>b.getBoundingClientRect());return {hudL:r('hudL'),hudR:r('hudR'),progTxt:r('progTxt'),modeChip:r('modeChip'),pick:r('modePick'),chipMinX:Math.min(...chips.map(c=>c.x)),chipMaxR:Math.max(...chips.map(c=>c.right)),chipMaxB:Math.max(...chips.map(c=>c.bottom)),vw:innerWidth,vh:innerHeight};})())`);
  const mb = JSON.parse(mob);
  const overlap = (a, c) => a.x < c.r && c.x < a.r && a.y < c.b && c.y < a.b;
  ok('手机横屏模式徽章与进度/HUD 不重叠', !overlap(mb.modeChip, mb.progTxt) && !overlap(mb.modeChip, mb.hudL) && !overlap(mb.modeChip, mb.hudR), mob);
  ok('手机开始面板 6 个玩法入口在视口内', mb.chipMinX >= 0 && mb.chipMaxR <= mb.vw && mb.chipMaxB <= mb.vh, `x=${mb.chipMinX}..${mb.chipMaxR} b=${mb.chipMaxB}/${mb.vh}`);

  ok('全程无 JS / 渲染异常', exceptions.length === 0 && (await evalJs(`window.__renderErr||null`)) == null, JSON.stringify(exceptions));
} finally {
  ws.close(); edge.kill(); srv.kill(); await sleep(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
let pass = 0;
for (const r of R) { console.log(`[${r.ok ? 'PASS' : 'FAIL'}] ${r.name} :: ${r.info}`); if (r.ok) pass++; }
console.log(`\n多玩法实机验收：${pass}/${R.length} 通过`);
if (pass !== R.length) process.exitCode = 1;
