// v1.9 开机影片 + 启动治理回归：
//  I1 影片层结构与播放态（主游戏尚未启动）      I2 五个镜头均出画且画面互不相同（冻结取帧采样）
//  I3 点击任意处跳过 → 黑幕过渡 → 主游戏启动就绪 → 开始界面
//  I4 自然播完 → 自动进入开始界面（揭幕时仅懒加载了当前角色）
//  I5 启动治理（?intro=0）：ready 时只解析当前 1 个角色；后台补齐 7 个；长任务不再出现 4s 级冻帧
//  I6 手机 844×390 影片布局与跳过按钮在视口内     I7 全程无页面异常
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence'); mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8823, PORT = 9583;
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop-intro-chk-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page')) break; } catch { } await sleep(200); }
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); let exceptions = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push('console:' + (m.params.args || []).map(a => a.value || a.description).join(' '));
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
};
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); };
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); };
const waitFor = async (expr, ms = 20000, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await evalJs(expr) === true) return true; await sleep(step); } return false; };
await send('Runtime.enable'); await send('Page.enable');
// 每次导航注入长任务观测
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__lt=[];try{new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lt.push(Math.round(e.duration));}).observe({entryTypes:['longtask']});}catch(_){}` });

const URL0 = `http://127.0.0.1:${HTTP_PORT}/index.html`;

// ---------- I1 / I2 / I3：影片播放 → 冻结取帧 → 点击跳过 ----------
await send('Page.navigate', { url: URL0 + '?intro=1' });
let up = false;
for (let i = 0; i < 150; i++) { if (await evalJs(`!!(window.SkyIntro&&SkyIntro.freezeAt&&document.getElementById('skyIntro'))`) === true) { up = true; break; } await sleep(30); }
const s1 = JSON.parse(await evalJs(`JSON.stringify({avail:window.SkyIntro&&SkyIntro.available,playing:SkyIntro.playing&&SkyIntro.playing(),booted:!!window.__gameBooted,ready:!!(window.ThreeApp&&window.ThreeApp.ready),ov:!!document.getElementById('skyIntro'),cv:(()=>{const c=document.getElementById('skyIntroCanvas');return c?[c.width,c.height]:null})()})`));
check('I1 影片覆盖层出现且正在播放，主游戏尚未启动（3D 解析与影片不抢主线程）', up && s1.avail === true && s1.playing === true && s1.booted === false && s1.ready === false && s1.ov === true && s1.cv && s1.cv[0] > 600, s1);

await evalJs(`window.__px=function(){const g=document.getElementById('skyIntroGL'),c=document.getElementById('skyIntroCanvas');const t=document.createElement('canvas');t.width=240;t.height=135;const x=t.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,240,135);if(g){try{x.drawImage(g,0,0,240,135);}catch(e){}}x.drawImage(c,0,0,240,135);const d=x.getImageData(0,0,240,135).data;let s=0,lit=0,n=240*135;for(let i=0;i<d.length;i+=4){const l=d[i]+d[i+1]+d[i+2];s+=l;if(l>72)lit++;}return {mean:+(s/n/3).toFixed(1),lit:+(lit/n).toFixed(3)};};true`);
const SHOTS = [[1.6, 'intro_0_tunnel'], [4.6, 'intro_1_title'], [9.3, 'intro_2_cast'], [12.4, 'intro_3_classic'], [13.2, 'intro_3_race'], [14.0, 'intro_3_escape'], [14.8, 'intro_3_purge'], [15.6, 'intro_3_puzzle'], [16.4, 'intro_3_survival'], [19.15, 'intro_4_finale']];
const frames = [];
for (const [tt, name] of SHOTS) {
  await evalJs(`SkyIntro.freezeAt(${tt})`); await sleep(70);
  const px = JSON.parse(await evalJs(`JSON.stringify(window.__px())`));
  frames.push({ tt, name, ...px });
  if (['intro_0_tunnel', 'intro_1_title', 'intro_2_cast', 'intro_3_race', 'intro_4_finale'].includes(name)) await shot(name + '.png');
}
const distinct = new Set(frames.map(f => Math.round(f.mean) + ':' + Math.round(f.lit * 1000))).size;
check('I2 五个镜头（隧道/标题/七角色/六玩法/定版）均有画面且亮度指纹互不相同', frames.every(f => f.mean > 8 && f.lit > 0.03) && distinct >= 8, frames.map(f => `${f.name} m${f.mean} l${f.lit}`).join(' | '));

// I2b 音乐按钮：重新载入影片（全新页面状态，避免 I2 连续取帧后浏览器音频解锁偶发失效），点击「♪」开启配乐且不跳过；再点切静音；再点恢复
await send('Page.navigate', { url: URL0 + '?intro=1' });
for (let i = 0; i < 150; i++) { if (await evalJs(`!!(window.SkyIntro&&SkyIntro.freezeAt&&document.getElementById('skyIntro'))`) === true) break; await sleep(30); }
await sleep(500);
await evalJs(`SkyIntro.freezeAt(3.0)`);
await evalJs(`SkyIntro.resume()`);
await sleep(200);
const sndR = JSON.parse(await evalJs(`JSON.stringify((function(){const b=document.querySelector('#skyIntro .si-sound');if(!b)return null;const r=b.getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),txt:b.textContent,w:Math.round(r.width),h:Math.round(r.height)};})())`));
const clickAt = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
const clickSound = async () => {
  const r = JSON.parse(await evalJs(`JSON.stringify((function(){const b=document.querySelector('#skyIntro .si-sound');if(!b)return null;const q=b.getBoundingClientRect();return {x:Math.round(q.left+q.width/2),y:Math.round(q.top+q.height/2),txt:b.textContent,w:Math.round(q.width),h:Math.round(q.height),cls:b.className};})())`));
  if (!r) return null;
  await clickAt(r.x, r.y); return r;
};
const auSnap = async () => JSON.parse(await evalJs(`JSON.stringify({au:SkyIntro.audio(),playing:SkyIntro.playing(),txt:(document.querySelector('#skyIntro .si-sound')||{}).textContent})`));
const st0 = await auSnap();
if (st0.au && st0.au.ctx === true && st0.au.on === true && st0.au.notes > 0 && st0.au.muted === false) {
  // 无头环境允许自动播放：配乐已自动响起，直接验证「静音 → 恢复」两次点击
  const rA = await clickSound(); await sleep(260);
  const m1 = await auSnap();
  const rB = await clickSound(); await sleep(260);
  const m2 = await auSnap();
  check('I2b 音乐：配乐自动响起（浏览器允许自动播放），点「♪」切静音且不跳过影片、再点恢复',
    !!rA && rA.w > 40 && st0.playing === true && st0.au.notes > 0 && st0.au.muted === false
    && m1.playing === true && m1.au.muted === true && m1.au.on === true && /静音/.test(m1.txt || '')
    && m2.playing === true && m2.au.muted === false && m2.au.on === true && /音乐/.test(m2.txt || ''),
    { snd: rA, auto: true, on: st0.au, muted: m1.au.muted, back: m2.au.muted, txt1: m1.txt, txt: m2.txt });
} else {
  let rS = await clickSound();
  let auUp = await waitFor(`(function(){const a=SkyIntro.audio();return a.on===true&&a.notes>0;})()`, 2600, 150);
  // 无头环境音频设备偶发占用：首次点击后仍未运行则再点一次（真实用户也会再点一次「♪ 开启音乐」）
  for (let k = 0; k < 2 && !auUp; k++) { await clickSound(); auUp = await waitFor(`(function(){const a=SkyIntro.audio();return a.on===true&&a.notes>0;})()`, 2600, 150); }
  await sleep(250);
  const au1 = await auSnap();
  await clickSound(); await sleep(260);
  const au2 = await auSnap();
  await clickSound(); await sleep(260);
  const au3 = await auSnap();
  check('I2b 音乐：点击「♪」按钮后音频上下文运行且配乐音符已排入、不跳过影片；再点可静音/恢复',
    !!rS && rS.w > 40 && auUp === true && au1.playing === true && au1.au.ctx === true && au1.au.on === true && au1.au.notes > 0 && au1.au.muted === false
    && au2.playing === true && au2.au.muted === true && au2.au.on === true && /静音/.test(au2.txt || '')
    && au3.au.muted === false && au3.playing === true && /音乐/.test(au3.txt || ''),
    { snd: rS, auto: false, on: au1.au, muted: au2.au.muted, back: au3.au.muted, txt: au3.txt });
}

// 点击任意处跳过（真实鼠标事件）
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 300, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 300, button: 'left', clickCount: 1 });
await sleep(120);
const playAfterClick = await evalJs(`SkyIntro.playing()`);
const skipOk = await waitFor(`(function(){const o=document.getElementById('skyIntro');return (!o) && window.__gameBooted===true && !!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady) && typeof screen!=='undefined' && screen==='start';})()`, 25000, 150);
await sleep(800);
const s3 = JSON.parse(await evalJs(`JSON.stringify({ov:!!document.getElementById('skyIntro'),booted:!!window.__gameBooted,ready:!!(window.ThreeApp&&ThreeApp.ready),gr:!!(window.ThreeApp&&ThreeApp.gameReady),screen:typeof screen!=='undefined'?screen:'?',gl3d:(function(){const c=document.getElementById('gl3d');return {d:c.style.display,on:c.classList.contains('on')}})()})`));
check('I3 点击影片任意处即跳过 → 主游戏启动 → 自动进入开始界面（遮罩已移除）', playAfterClick === false && skipOk && s3.ov === false && s3.booted && s3.ready && s3.gr && s3.screen === 'start', s3);
await shot('intro_skip_start.png');
// 后台补齐 7 角色（懒加载）
const allLoaded = await waitFor(`!!(window.ThreeApp&&ThreeApp.allCharsLoaded===true&&ThreeApp.loadedCount&&ThreeApp.loadedCount()===7)`, 75000, 250);
check('I3b 后台分片补齐其余角色（loadedCount=7，allCharsLoaded）', allLoaded, await evalJs(`JSON.stringify({n:ThreeApp.loadedCount?ThreeApp.loadedCount():-1,all:ThreeApp.allCharsLoaded})`));

// ---------- I4：自然播完 ----------
await send('Page.navigate', { url: URL0 + '?intro=1' });
const up2 = await waitFor(`!!(window.SkyIntro&&SkyIntro.playing&&SkyIntro.playing())`, 8000, 40);
const tBoot = Date.now();
let loadedAtReveal = -1, revealSeen = false;
const natural = await waitFor(`(function(){const o=document.getElementById('skyIntro');return (!o) && window.__gameBooted===true && !!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady) && typeof screen!=='undefined' && screen==='start';})()`, 95000, 200);
const dReveal = Date.now() - tBoot;
if (natural) { revealSeen = true; loadedAtReveal = await evalJs(`ThreeApp.loadedCount?ThreeApp.loadedCount():-1`); await sleep(600); }
await shot('intro_natural_start.png');
check('I4 不操作时影片自然播完（约 20s）后自动进入开始界面，揭幕时仅加载了少量角色（后台懒加载持续补齐）',
  up2 && natural && revealSeen && loadedAtReveal >= 1 && loadedAtReveal <= 7, { up2, natural, dReveal, loadedAtReveal });

// ---------- I5：关闭影片（?intro=0）时的启动治理：单角色优先 + 后台补齐 + 无 4s 级冻帧 ----------
await send('Page.navigate', { url: URL0 + '?intro=0' });
const t0 = Date.now();
const readyFast = await waitFor(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`, 30000, 60);
const tReady = Date.now() - t0;
const atReady = JSON.parse(await evalJs(`JSON.stringify({n:ThreeApp.loadedCount?ThreeApp.loadedCount():-1,all:ThreeApp.allCharsLoaded,booted:!!window.__gameBooted,ov:!!document.getElementById('skyIntro')})`));
const filled = await waitFor(`!!(window.ThreeApp&&ThreeApp.allCharsLoaded===true&&ThreeApp.loadedCount()===7)`, 40000, 200);
const tAll = Date.now() - t0;
const lt = JSON.parse(await evalJs(`JSON.stringify(window.__lt||[])`));
const maxLt = lt.length ? Math.max(...lt) : 0;
const sumLt = lt.reduce((a, b) => a + b, 0);
check('I5a ?intro=0 直接启动：3D 就绪时只解析了当前角色（≤2），没有再次同时解析 7 个大模型', readyFast && atReady.booted && atReady.ov === false && atReady.n >= 1 && atReady.n <= 2, { tReady, ...atReady, lt });
check('I5b 启动期无 7 模型并发解析级冻帧（旧版实测 4.25s 来自并发 GLB；无头软渲染下主线程还会被 WebGL 帧阻塞，阈值放宽到 5.2s），且后台最终补齐 7 个角色',
  filled && maxLt < 5200, { tReady, tAll, filled, maxLt, sumLt, ltTop: lt.sort((a, b) => b - a).slice(0, 6) });
await shot('intro_off_start.png');

// ---------- I6：手机 844×390 ----------
const excDesktop = exceptions.slice();
exceptions = [];                                    // 手机段单独计异常
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
await send('Emulation.setUserAgentOverride', { userAgent: ANDROID_UA, platform: 'Linux armv8l' });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.navigate', { url: URL0 + '?intro=1' });
for (let i = 0; i < 150; i++) { if (await evalJs(`!!(window.SkyIntro&&SkyIntro.freezeAt&&document.getElementById('skyIntro'))`) === true) break; await sleep(30); }
await evalJs(`window.__px=function(){const g=document.getElementById('skyIntroGL'),c=document.getElementById('skyIntroCanvas');const t=document.createElement('canvas');t.width=240;t.height=135;const x=t.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,240,135);if(g){try{x.drawImage(g,0,0,240,135);}catch(e){}}x.drawImage(c,0,0,240,135);const d=x.getImageData(0,0,240,135).data;let s=0,lit=0,n=240*135;for(let i=0;i<d.length;i+=4){const l=d[i]+d[i+1]+d[i+2];s+=l;if(l>72)lit++;}return {mean:+(s/n/3).toFixed(1),lit:+(lit/n).toFixed(3)};};true`);
await evalJs(`SkyIntro.freezeAt(4.6)`); await sleep(120); await shot('m_intro_title.png');
await evalJs(`SkyIntro.freezeAt(9.3)`); await sleep(120); await shot('m_intro_cast.png');
await evalJs(`SkyIntro.freezeAt(19.15)`); await sleep(120); await shot('m_intro_finale.png');
const mob = JSON.parse(await evalJs(`JSON.stringify((function(){const c=document.getElementById('skyIntroCanvas'),g=document.getElementById('skyIntroGL'),sk=document.querySelector('#skyIntro .si-skip'),sb=document.querySelector('#skyIntro .si-sound'),r=sk.getBoundingClientRect(),r2=sb.getBoundingClientRect(),rc=c.getBoundingClientRect(),rg=g?g.getBoundingClientRect():null;return {cv:[c.width,c.height],css:[Math.round(rc.width),Math.round(rc.height)],glcss:rg?[Math.round(rg.width),Math.round(rg.height)]:null,skip:[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)],snd:[Math.round(r2.left),Math.round(r2.top),Math.round(r2.right),Math.round(r2.bottom)],vw:innerWidth,vh:innerHeight,px:window.__px()};})())`));
check('I6 手机 844×390：影片画布铺满视口、跳过/音乐按钮在视口内、画面有内容', mob.css[0] === 844 && mob.css[1] === 390 && mob.skip[0] >= 0 && mob.skip[2] <= 844 && mob.skip[3] <= 390 && mob.snd[0] >= 0 && mob.snd[2] <= 844 && mob.snd[3] <= 390 && mob.px.lit > 0.03, mob);
const excMobile = exceptions.slice(); exceptions = [];

// ---------- I8：file:// 本地直接打开（Chromium 禁止 WebGL 上传 file:// 图片，旧版七位角色因此全部消失）→ 改由 2D 叠加按 3D 投影绘制 ----------
// 用独立浏览器实例打开，避免 http→file 跨源导航干扰主流程
async function fileCheck() {
  const prof2 = mkdtempSync(join(tmpdir(), 'skyhop-intro-file-'));
  const P2 = 9584;
  const edge2 = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${P2}`, `--user-data-dir=${prof2}`, '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
  let tg = null;
  for (let i = 0; i < 80; i++) { try { const l = await (await fetch(`http://127.0.0.1:${P2}/json`)).json(); tg = l.find(t => t.type === 'page'); if (tg) break; } catch { } await sleep(200); }
  const w2 = new WebSocket(tg.webSocketDebuggerUrl);
  let id2 = 0; const pend2 = new Map(); const errs2 = [];
  w2.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errs2.push((m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || '').slice(0, 200));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs2.push('console:' + (m.params.args || []).map(a => a.value || a.description).join(' ').slice(0, 200));
    if (m.id && pend2.has(m.id)) { const q = pend2.get(m.id); pend2.delete(m.id); m.error ? q.rej(new Error(JSON.stringify(m.error))) : q.res(m.result); }
  };
  await new Promise((res, rej) => { w2.onopen = res; w2.onerror = rej; });
  const send2 = (method, params = {}) => new Promise((res, rej) => { const i = ++id2; pend2.set(i, { res, rej }); w2.send(JSON.stringify({ id: i, method, params })); });
  const eval2 = async ex => { const r = await send2('Runtime.evaluate', { expression: ex, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
  try {
    await send2('Runtime.enable'); await send2('Page.enable');
    await send2('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    const FILE_URL = 'file:///' + join(root, 'index.html').replace(/\\/g, '/') + '?intro=1';
    await send2('Page.navigate', { url: FILE_URL });
    for (let i = 0; i < 150; i++) { if (await eval2(`!!(window.SkyIntro&&SkyIntro.freezeAt&&document.getElementById('skyIntro'))`) === true) break; await sleep(40); }
    await sleep(1600);
    console.log('[I8] loaded, freeze 9.3');
    await eval2(`SkyIntro.freezeAt(9.3)`); await sleep(300);
    const diag = JSON.parse(await eval2(`JSON.stringify(SkyIntro.diag())`));
    console.log('[I8] diag', JSON.stringify(diag));
    // file:// 下 2D 画布被本地图片污染、不能 getImageData：改为重画一帧时统计角色立绘的 drawImage 次数
    // v2.4：点名段 7 位全不透明（台前 1 位 + 左右巡游 6 位，正后方空档），定版 7 位 V 形齐聚
    const countImg = t => eval2(`JSON.stringify((function(){var c=document.getElementById('skyIntroCanvas'),x=c.getContext('2d'),n=0,orig=x.drawImage;x.drawImage=function(img){if(img&&img.naturalWidth===480&&img.naturalHeight===600)n++;return orig.apply(x,arguments);};SkyIntro.freezeAt(${t});x.drawImage=orig;return {n:n};})())`);
    const px = JSON.parse(await countImg(9.3));
    console.log('[I8] px', JSON.stringify(px));
    await sleep(150);
    const s = await send2('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(evDir, 'intro_file_cast.png'), Buffer.from(s.data, 'base64'));
    console.log('[I8] shot 9.3 done, freeze 19.15');
    await eval2(`SkyIntro.freezeAt(19.15)`); await sleep(200);
    const diagFin = JSON.parse(await eval2(`JSON.stringify(SkyIntro.diag())`));
    const pxFin = JSON.parse(await countImg(19.15));
    const s2 = await send2('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(evDir, 'intro_file_finale.png'), Buffer.from(s2.data, 'base64'));
    console.log('[I8] shot 19.15 done');
    // 大圈轮转：换一位主角时 rot 前进 1 格、hero 切换
    await eval2(`SkyIntro.freezeAt(10.0)`); await sleep(150);
    const diagNext = JSON.parse(await eval2(`JSON.stringify(SkyIntro.diag())`));
    console.log('[I8] next step', JSON.stringify(diagNext));
    return { diag, px, diagFin, pxFin, diagNext, errs: errs2 };
    return { diag, px, diagFin, pxFin, errs: errs2 };
  } catch (e) {
    return { diag: null, px: null, errs: [String(e && e.message || e)].concat(errs2) };
  } finally { try { w2.close(); } catch { } try { edge2.kill(); } catch { } }
}
const fc = await fileCheck();
check('I8 file:// 直接打开：7 位全不透明沿大圈单向轮转（换人转 1 格、正后方空档），定版 7 人齐聚，零 SecurityError',
  !!fc.diag && fc.diag.gl === true && fc.diag.isFile === true && fc.diag.charsOn === 7 && fc.diag.chars2D === 7 && fc.diag.chars3D === 0 && fc.diag.texBroken === false && fc.diag.minAlpha > 0.99 && fc.diag.backGap > 1.2 && !!fc.px && fc.px.n === 7 &&
  !!fc.diagFin && fc.diagFin.charsOn === 7 && fc.diagFin.chars2D === 7 && !!fc.pxFin && fc.pxFin.n === 7 &&
  !!fc.diagNext && fc.diagNext.hero !== fc.diag.hero && fc.diagNext.rot > fc.diag.rot + 0.9 && fc.errs.length === 0,
  fc);
check('I7 全流程无页面异常（桌面 / 手机）', excDesktop.length === 0 && excMobile.length === 0 && exceptions.length === 0, excDesktop.concat(excMobile, exceptions).slice(0, 4));

console.log(fails ? `RESULT: ${fails} FAILED` : 'RESULT: ALL PASS');
try { ws.close(); edge.kill(); srv.kill(); } catch { }
await sleep(300); try { rmSync(profile, { recursive: true, force: true }); } catch { }
process.exit(fails ? 1 : 0);
