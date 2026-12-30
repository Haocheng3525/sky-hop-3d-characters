// 高清画质 + 流畅档位 + 「进入游戏前不再闪现旧地板」门闸验证（真实移动端模拟 / 桌面 2x DPR）
// 执行：node tests/quality_mobile_check.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)); const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence'); mkdirSync(evDir, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const HTTP_PORT = 8793;
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(700);
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const PROFILES = [
  { name: 'mobile', mobile: true, w: 844, h: 390, dsf: 3, ua: ANDROID_UA, port: 9553 },
  { name: 'desktop2x', mobile: false, w: 1280, h: 720, dsf: 2, ua: null, port: 9554 },
];
let fails = 0;
const check = (n, ok, d) => { if (!ok) fails++; console.log((ok ? '[PASS] ' : '[FAIL] ') + n + (d !== undefined ? ' :: ' + JSON.stringify(d) : '')); };

for (const P of PROFILES) {
  const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-q-'));
  const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ['--headless=new', `--remote-debugging-port=${P.port}`, `--user-data-dir=${profile}`, '--no-first-run',
     '--window-size=1000,700', 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 80; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${P.port}/json`)).json(); if (targets.some(t => t.type === 'page')) break; } catch {}
    await sleep(200);
  }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map(); const exceptions = [];
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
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
  const keyEv = (type, code, key, vk) => send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: P.w, height: P.h, deviceScaleFactor: P.dsf, mobile: P.mobile });
  if (P.ua) await send('Emulation.setUserAgentOverride', { userAgent: P.ua, platform: 'Linux armv8l' });
  if (P.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0` });
  // 等页面脚本就绪（尚未加载完 3D 资源时立刻点开始，专门测试门闸）
  let booted = false;
  for (let i = 0; i < 200; i++) {
    const st = await evalJs(`(function(){ try{ return typeof screen!=='undefined' && typeof enterGameWhenReady==='function' && !!window.ThreeApp; }catch(e){ return false; } })()`);
    if (st === true) { booted = true; break; }
    await sleep(30);
  }
  const clickState = JSON.parse(await evalJs(`JSON.stringify((function(){ try{
    const before={screen, ready:!!(ThreeApp.ready), gameReady:!!(ThreeApp.gameReady), mobile:QUALITY.mobile, dpr:QUALITY.dpr};
    document.getElementById('selPlay').onclick();
    const after={screen, loadingOn:document.getElementById('loading').classList.contains('on')};
    return {before, after};
  }catch(e){ return {err:String(e)}; } })())`));
  // 轮询直到进入 playing，并记录是否曾出现「playing 但 3D 未就绪」的旧地板帧；同时抓进入瞬间的初始画质（自适应降档前）
  let firstInfo = null;
  const grabInfo = () => evalJs(`JSON.stringify((function(){ try{
    const c=document.getElementById('gl'), c3=document.getElementById('gl3d'), r=c.getBoundingClientRect();
    return { perf:window.__perf(), tier:ThreeApp.qualityInfo(), skyOff:(typeof skyOff!=='undefined'?skyOff:null),
      skyFw:(typeof skyFw!=='undefined'?skyFw:0), canvas:[c.width,c.height], gl3d:[c3.width,c3.height],
      css:[Math.round(r.width),Math.round(r.height)], loadingVisible:document.getElementById('loading').classList.contains('on'),
      gameErr:ThreeApp.error||null, renderErr:window.__renderErr?String(window.__renderErr):null, charName:CHAR_NAMES[selectedChar] };
  }catch(e){ return {err:String(e)}; } })())`);
  const t0 = Date.now(); let playing = false, badFlash = false, gateShown = clickState.after && clickState.after.loadingOn, waitMs = 0;
  for (let i = 0; i < 700; i++) {
    const s = JSON.parse(await evalJs(`JSON.stringify((function(){ try{ return {screen, ready:!!(ThreeApp.ready), gameReady:!!(ThreeApp.gameReady), loadingOn:document.getElementById('loading').classList.contains('on')}; }catch(e){ return {}; } })())`));
    if (s.loadingOn) gateShown = true;
    if (s.screen === 'playing') { if (!(s.ready && s.gameReady)) badFlash = true; else { playing = true; firstInfo = JSON.parse(await grabInfo()); break; } }
    await sleep(40);
  }
  waitMs = Date.now() - t0;
  console.log(`[${P.name}] click`, JSON.stringify(clickState), 'waitMs', waitMs);
  check(`${P.name} G1 点击开始时若 3D 未就绪则先显示加载遮罩（不直接进 2D 旧地板）`,
    clickState.before && (clickState.before.ready && clickState.before.gameReady ? true : (clickState.after.screen !== 'playing' || gateShown)), clickState);
  check(`${P.name} G2 进入 playing 的每一帧 3D 场景都已就绪（无旧地板闪现）`, playing && !badFlash, { playing, badFlash });
  // 以画质上限档位（刚进入时的 profile）核对清晰度指标，避免无头软件渲染下自适应已先降档导致误判
  await evalJs(`window.__qualityProfile(${P.mobile})`);
  firstInfo = JSON.parse(await grabInfo());
  await sleep(1600);
  const info = JSON.parse(await grabInfo());
  console.log(`[${P.name}] FIRST`, JSON.stringify(firstInfo && { perf: firstInfo.perf, canvas: firstInfo.canvas }));
  console.log(`[${P.name}] INFO`, JSON.stringify(info));
  const EXP = P.mobile ? { base: 2.25, tier: 1, minDpr: 2.0, minW: 1400 } : { base: 2, tier: 2, minDpr: 1.55, minW: 1900 };
  check(`${P.name} Q1 初始画质档位与 DPR 上限生效（${P.mobile ? '手机 base=min(dpr,2.25) / tier1' : '桌面 base=min(dpr,3) / tier2'}，自适应只会从满档回落）`,
    !!(firstInfo && firstInfo.perf && firstInfo.perf.mobile === P.mobile && Math.abs(firstInfo.perf.base - EXP.base) < 0.01 && firstInfo.tier && firstInfo.tier.tier === EXP.tier
       && info.perf && info.perf.mobile === P.mobile && info.perf.W === info.canvas[0] && info.perf.tier <= EXP.tier && info.perf.dpr <= EXP.base + 0.01),
    { first: firstInfo && firstInfo.perf, tier: firstInfo && firstInfo.tier && firstInfo.tier.cfg, later: info.perf });
  check(`${P.name} Q2 2D 与 3D 画布同分辨率、天空缓存高分辨率(≤1920宽)、无异常`,
    info.perf && info.canvas[0] === info.gl3d[0] && info.canvas[1] === info.gl3d[1] && info.perf.skyScale > 0.55 && info.perf.skyScale <= 1 && info.skyFw >= 1100 && info.skyFw <= 1800 && info.skyOff === false && !info.gameErr && !info.renderErr,
    { canvas: info.canvas, gl3d: info.gl3d, sky: [info.perf.skyScale, info.skyFw], perf: info.perf });
  if (P.mobile) check('mobile Q3 高分辨率：deviceScaleFactor=3 时初始渲染 DPR ≥ 2.0 且画布 ≥ 1400px 宽（草/花/阴影保持满档）',
    firstInfo && firstInfo.perf && firstInfo.perf.dpr >= EXP.minDpr && firstInfo.canvas[0] >= EXP.minW && firstInfo.tier && firstInfo.tier.tier === 1,
    { dpr: firstInfo && firstInfo.perf.dpr, canvas: firstInfo && firstInfo.canvas, tier: firstInfo && firstInfo.tier && firstInfo.tier.tier });
  else check('desktop2x Q3 桌面高分屏：受像素预算约束后仍 ≥1.55x 超采样、画布 ≥1900px 宽、tier2',
    firstInfo && firstInfo.perf && firstInfo.perf.dpr >= EXP.minDpr && firstInfo.perf.dpr <= 2.0001 && firstInfo.canvas[0] >= EXP.minW && firstInfo.tier && firstInfo.tier.tier === 2,
    { dpr: firstInfo && firstInfo.perf.dpr, canvas: firstInfo && firstInfo.canvas });
  await shot(`vis_quality_${P.name}_idle.png`);
  // 跑动 + 跳跃中截图（人物、草地、夜空、星星、陷阱同框）
  await keyEv('keyDown', 'ArrowRight', 'ArrowRight', 39); await sleep(500);
  await keyEv('keyDown', 'Space', ' ', 32); await sleep(120); await keyEv('keyUp', 'Space', ' ', 32);
  await sleep(110); await shot(`vis_quality_${P.name}_run.png`);
  await keyEv('keyUp', 'ArrowRight', 'ArrowRight', 39); await sleep(300);
  check(`${P.name} Q4 全流程无页面异常`, exceptions.length === 0, exceptions.slice(0, 3));
  ws.close(); edge.kill(); await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
srv.kill();
console.log(fails === 0 ? 'RESULT: ALL PASS' : `RESULT: ${fails} FAILED`);
process.exit(fails ? 1 : 0);
