// SH-18 回归：角色蒙皮骨架 + 真动作（待机垂臂、奔跑摆臂迈腿屈膝、跳跃团身、落地屈膝）
// 执行：node tests/three_anim_regression.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence');
mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8780, PORT = 9540;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-anim-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1280,800',
  `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`
], { stdio: ['ignore', 'pipe', 'pipe'] });
let targets = null;
for (let i = 0; i < 80; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {}
  await sleep(200);
}
const page = targets?.find(t => t.type === 'page' && t.url.includes('index.html'));
if (!page) { console.error('NO PAGE'); edge.kill(); srv.kill(); process.exit(2); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
};
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value;
}
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); }
const keyEv = (type, code, key, vk) => send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); };
const r2 = v => +(+v).toFixed(2);
const minOf = (a, f) => Math.min(...a.map(f)), maxOf = (a, f) => Math.max(...a.map(f));
const rangeOf = (a, f) => +(maxOf(a, f) - minOf(a, f)).toFixed(3);

await send('Runtime.enable'); await send('Page.enable');
await sleep(900);
for (let i = 0; i < 120; i++) {
  const ok = await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady&&ThreeApp.allCharsLoaded)`);
  if (ok === true) break;
  await sleep(250);
}
const rig = JSON.parse(await evalJs(`(function(){ try{
  const cs=ThreeApp.chars;
  return JSON.stringify({ n: cs.length, bones: cs.map(c=>c.bone?Object.keys(c.bone).length:0),
    has: cs.every(c=>c.bone&&c.bone.hips&&c.bone.armL&&c.bone.foreL&&c.bone.armR&&c.bone.foreR&&c.bone.thighL&&c.bone.shinL&&c.bone.thighR&&c.bone.shinR&&c.bone.head&&c.bone.spine&&c.bone.chest),
    skinned: cs.every(c=>{ let sk=false; c.root.traverse(o=>{ if(o.isSkinnedMesh) sk=true; }); return sk; }) });
}catch(e){ return JSON.stringify({err:String(e)}); } })()`));
check('R0 七个角色均生成 22 骨蒙皮（SkinnedMesh + 关节齐全：髋/腰/脊柱/胸/颈/头/锁骨/手/踝/趾）', rig.n === 7 && rig.has && rig.skinned && rig.bones.every(b => b === 22), rig);

const samplePose = async () => JSON.parse(await evalJs(`(function(){
  const ch=ThreeApp.chars[ThreeApp._selected||0]; const b=ch.bone; const h=ch.holder;
  const inGame = typeof screen!=='undefined' && screen!=='select';
  let dy=0;
  if(inGame){ const pl=state.player; dy=h.position.y-(540-(pl.y+pl.h)); }
  return JSON.stringify({ cur:ch.current, hop:+h.position.y.toFixed(2), dy:+dy.toFixed(2),
    thL:+b.thighL.rotation.x.toFixed(3), thR:+b.thighR.rotation.x.toFixed(3),
    shL:+b.shinL.rotation.x.toFixed(3), shR:+b.shinR.rotation.x.toFixed(3),
    aLx:+b.armL.quaternion.x.toFixed(3), aLz:+b.armL.quaternion.z.toFixed(3),
    aRx:+b.armR.quaternion.x.toFixed(3), aRz:+b.armR.quaternion.z.toFixed(3),
    sp:+b.spine.rotation.x.toFixed(3), chY:+b.chest.rotation.y.toFixed(3),
    onGround: inGame?state.player.onGround:true, x: inGame?state.player.x:0 });
})()`));
async function series(n, gap) { const out = []; for (let i = 0; i < n; i++) { out.push(await samplePose()); await sleep(gap); } return out; }

// A. 影棚待机：手臂自然垂下 + 站立微动（不再是 T 姿势僵直）
await evalJs('openCharSelect()'); await sleep(500);
const stA = await series(14, 70);
await shot('SH18_01_studio_idle.png');
check('A1 待机双臂自然垂下（armL quaternion.z < -0.45，非 T 姿势）', stA.every(p => p.aLz < -0.45) && stA.every(p => p.aRz > 0.45), { aLz: r2(stA[0].aLz), aRz: r2(stA[0].aRz) });
check('A2 待机双腿并拢站立（|thigh| < 0.1）', stA.every(p => Math.abs(p.thL) < 0.1 && Math.abs(p.thR) < 0.1), { thL: r2(stA[0].thL) });
check('A3 待机有呼吸/轻摆微动（臂摆或脊柱角度随时间变化）', rangeOf(stA, p => p.aLx) > 0.015 || rangeOf(stA, p => p.sp) > 0.02, { aLxRange: rangeOf(stA, p => p.aLx), spRange: rangeOf(stA, p => p.sp) });

// B. 影棚跳跃预览：腾空 + 提膝屈腿 + 张臂（页面内逐帧采样，避免 CDP 轮询漏掉峰值）
await evalJs(`window.__recB=[];(function rec(){ try{ const ch=ThreeApp.chars[ThreeApp._selected||0];
  window.__recB.push([ch.current, +ch.holder.position.y.toFixed(2), +ch.bone.thighL.rotation.x.toFixed(3), +ch.bone.shinL.rotation.x.toFixed(3), +ch.bone.armL.quaternion.z.toFixed(3)]);
  if(window.__recB.length>600) window.__recB.shift(); }catch(e){} requestAnimationFrame(rec); })()`);
await evalJs(`document.getElementById('selJump').click()`);
let stB = [], shotAir = false;
for (let i = 0; i < 18; i++) {
  const p = await samplePose(); stB.push(p);
  if (!shotAir && p.cur === 'Jump' && p.thL < -0.6 && p.hop > 1.5) { shotAir = true; await shot('SH18_02_studio_jump.png'); }
  await sleep(45);
}
const recB = JSON.parse(await evalJs('JSON.stringify(window.__recB)'));
const jumpRecB = recB.filter(r => r[0] === 'Jump');
check('B1 跳跃预览有腾空（hop 峰值 > 2.5）', jumpRecB.length > 0 && maxOf(jumpRecB, r => r[1]) > 2.5, { hopMax: r2(maxOf(jumpRecB, r => r[1])), frames: jumpRecB.length });
check('B2 腾空时单腿提膝（thigh < -0.5 且 knee > 0.7）', jumpRecB.some(r => r[2] < -0.5 && r[3] > 0.7), { thLMin: r2(minOf(jumpRecB, r => r[2])), shLMax: r2(maxOf(jumpRecB, r => r[3])) });
check('B3 起跳时双臂上举张开（armL quaternion.z > -0.1）', jumpRecB.some(r => r[4] > -0.1), { aLzMax: r2(maxOf(jumpRecB, r => r[4])) });
await evalJs('window.__recB=null'); await sleep(900);

// C. 关卡内起跳：离地团身 → 落地屈膝缓冲 → 恢复站立
await evalJs(`document.getElementById('selPlay').onclick()`); await sleep(500);
// 页面内逐帧记录（CDP 轮询会漏掉落地那一两帧）
await evalJs(`window.__rec=[];(function rec(){ try{ const ch=ThreeApp.chars[selectedChar];
  window.__rec.push([state.player.onGround?1:0, +ch.bone.shinL.rotation.x.toFixed(3), +ch.bone.thighL.rotation.x.toFixed(3)]);
  if(window.__rec.length>900) window.__rec.shift(); }catch(e){} requestAnimationFrame(rec); })()`);
await keyEv('keyDown', 'Space', ' ', 32); await sleep(150); await keyEv('keyUp', 'Space', ' ', 32);
const stC = [];
for (let i = 0; i < 20; i++) { const p = await samplePose(); stC.push(p); if (i === 2) await shot('SH18_03_game_jump.png'); await sleep(40); }
const recC = JSON.parse(await evalJs('JSON.stringify(window.__rec)'));
const landIdx = recC.findIndex((r, i) => i > 0 && r[0] === 1 && recC[i - 1][0] === 0);
const airRec = (landIdx >= 0 ? recC.slice(0, landIdx) : recC).filter(r => r[0] === 0);
check('C1 关卡内跳跃离地（逐帧采样空中 ≥3 帧）', airRec.length >= 3, { airFrames: airRec.length });
check('C2 空中动作：屈髋提膝（thigh < -0.5, knee > 0.6）', airRec.some(r => r[2] < -0.5 && r[1] > 0.6), { airThLMin: r2(airRec.length ? Math.min(...airRec.map(r => r[2])) : 0), airShLMax: r2(airRec.length ? Math.max(...airRec.map(r => r[1])) : 0) });
const afterLandRec = landIdx >= 0 ? recC.slice(landIdx, landIdx + 14) : [];
const landShMax = afterLandRec.length ? Math.max(...afterLandRec.map(r => r[1])) : 0;
check('C3 落地屈膝缓冲（落地瞬间 knee 峰值 > 0.5 后回正）', afterLandRec.length > 0 && landShMax > 0.5 && afterLandRec[afterLandRec.length - 1][1] < 0.45, { landShMax: r2(landShMax), landFrames: afterLandRec.length, tailSh: afterLandRec.length ? afterLandRec[afterLandRec.length - 1][1] : null });
const lastC = stC[stC.length - 1];
check('C4 落地后恢复站立（双臂垂放、双腿近直立）', lastC && lastC.onGround && Math.abs(lastC.thL) < 0.15 && lastC.aLz < -0.45, { last: lastC || null });
await sleep(500);

// D. 奔跑：原地钉住 x（防掉台）按住右键，检测 摆腿/屈膝/摆臂/前倾/躯干扭转/弹跳
await evalJs('restartLevel()'); await sleep(450);
await evalJs(`window.__pin=150;(function pin(){ if(window.__pin){ try{ if(state.player.x>window.__pin) state.player.x=window.__pin; }catch(e){} requestAnimationFrame(pin); } })()`);
await keyEv('keyDown', 'ArrowRight', 'ArrowRight', 39);
const stD = []; let shotD = false;
for (let i = 0; i < 16; i++) {
  const p = await samplePose(); stD.push(p);
  if (!shotD && i >= 3 && p.thL < -0.45 && p.sp > 0.1) { shotD = true; await shot('SH18_04_game_run.png'); }
  await sleep(35);
}
await keyEv('keyUp', 'ArrowRight', 'ArrowRight', 39);
const stPlay = await evalJs('screen');
await evalJs('window.__pin=0');
check('D1 奔跑中双腿交替摆腿（thigh 最小 < -0.45，最大 > 0.35）', minOf(stD, p => p.thL) < -0.45 && maxOf(stD, p => p.thL) > 0.35, { thLMin: r2(minOf(stD, p => p.thL)), thLMax: r2(maxOf(stD, p => p.thL)) });
check('D2 奔跑中屈膝（knee 峰值 > 0.75）', maxOf(stD, p => p.shL) > 0.75 || maxOf(stD, p => p.shR) > 0.75, { shLMax: r2(maxOf(stD, p => p.shL)), shRMax: r2(maxOf(stD, p => p.shR)) });
check('D3 奔跑中双臂前后摆动（armL/armR 前后分量摆幅 > 0.25）', rangeOf(stD, p => p.aLx) > 0.25 || rangeOf(stD, p => p.aRx) > 0.25, { aLxRange: rangeOf(stD, p => p.aLx), aRxRange: rangeOf(stD, p => p.aRx) });
const stD2 = stD.slice(Math.floor(stD.length / 2));
check('D4 奔跑中身体前倾（后半段 spine.rotation.x 均 > 0.10）', stD2.every(p => p.sp > 0.10), { spMin: r2(minOf(stD2, p => p.sp)), spMax: r2(maxOf(stD2, p => p.sp)) });
check('D5 奔跑中躯干随步伐扭转（chest.rotation.y 摆幅 > 0.3）', rangeOf(stD, p => p.chY) > 0.3, { chYRange: rangeOf(stD, p => p.chY) });
check('D6 奔跑有腾空弹跳（holder 起伏 > 2.0）', maxOf(stD, p => p.dy) > 2.0, { dyMax: r2(maxOf(stD, p => p.dy)) });
check('D7 奔跑测试有效（全程在地面且仍在 playing）', stD.every(p => p.onGround) && stPlay === 'playing', { x: stD.length ? r2(stD[stD.length - 1].x) : null, screen: stPlay });

// E. 停下后回到待机站姿
await sleep(500);
const stE = await series(6, 60);
check('E1 停步后回到自然站姿（臂垂放、腿近直立）', stE.every(p => p.aLz < -0.45 && Math.abs(p.thL) < 0.15 && p.cur === 'Idle'), { aLz: r2(stE[0].aLz), thL: r2(stE[0].thL) });
check('E2 全流程无页面异常', exceptions.length === 0, exceptions.slice(0, 3));

// F. 卡片缩略图已更新（480x600 透明 PNG，体积明显大于旧 T 姿势图）
const cardInfo = {};
let cardOk = true;
for (const n of ['minion', 'bean', 'nailong', 'monster', 'chaorenqiang', 'bobi', 'zhuzhuxia']) {
  const p = join(root, 'assets', 'characters', 'cards', `${n}.png`);
  const ok = existsSync(p) && statSync(p).size > 60000;
  cardInfo[n] = existsSync(p) ? statSync(p).size : 0;
  if (!ok) cardOk = false;
}
check('F1 七张角色卡片缩略图已更新（垂臂站姿，>60KB）', cardOk, cardInfo);

console.log(fails === 0 ? 'RESULT: ALL PASS' : `RESULT: ${fails} FAILED`);
ws.close(); edge.kill(); srv.kill(); await sleep(400);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(fails === 0 ? 0 : 1);
