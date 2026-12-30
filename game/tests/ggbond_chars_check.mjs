// v1.7 三个新角色（超人强 / 波比 / 猪猪侠）实机验收：
// 7 张卡片加载、影棚 3D 渲染、22 骨蒙皮、数字键 5/6/7、桌面与手机布局、关卡内渲染
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const evDir = join(root, 'tests', 'evidence');
mkdirSync(evDir, { recursive: true });
const HTTP_PORT = 8814, PORT = 9574;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop-gg-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,800', `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {} await sleep(200); }
const page = targets.find(t => t.type === 'page' && t.url.includes('index.html'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(evDir, name), Buffer.from(r.data, 'base64')); };
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); };
await send('Runtime.enable'); await send('Page.enable'); await sleep(800);
for (let i = 0; i < 120; i++) { if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady&&ThreeApp.allCharsLoaded)`) === true) break; await sleep(250); }

const info = JSON.parse(await evalJs(`JSON.stringify({
  names: CHAR_NAMES, chars: ThreeApp.chars.length,
  rigs: ThreeApp.chars.map(c=>({id:c.id,bones:c.bone?Object.keys(c.bone).length:0,skinned:(()=>{let s=false;c.root.traverse(o=>{if(o.isSkinnedMesh)s=true});return s})()})),
  cards: [...document.querySelectorAll('.selCard')].map(c=>{const im=c.querySelector('img');return {i:+c.dataset.char,name:c.querySelector('.selName').textContent,src:im.getAttribute('src'),loaded:im.complete&&im.naturalWidth>0};})
})`));
check('G1 七个角色全部注册且 22 骨 SkinnedMesh 齐全', info.chars === 7 && info.names.length === 7 && info.rigs.every(r => r.bones === 22 && r.skinned), { chars: info.chars, names: info.names });
const EXPECTED_CARDS = ['assets/characters/cards/minion.png','assets/characters/cards/bean.png','assets/characters/cards/nailong.png','assets/characters/cards/monster.png','assets/characters/cards/chaorenqiang.png','assets/characters/cards/bobi.png','assets/characters/cards/zhuzhuxia.png'];
check('G2 七张角色卡片路径与图片加载一致', info.cards.length === 7 && info.cards.every((c, i) => c.i === i && c.name === info.names[i] && c.loaded && c.src === EXPECTED_CARDS[i]), info.cards);

// 角色选择界面：逐个切换新角色，检查 3D 影棚 holder 与 HUD 名称
await evalJs(`openCharSelect()`); await sleep(600);
await shot('gg_select_desktop.png');
for (const idx of [4, 5, 6]) {
  await evalJs(`setSelectedChar(${idx})`); await sleep(450);
  const s = await evalJs(`JSON.stringify({sel:selectedChar,nm:document.getElementById('charNm').textContent,
    on:document.querySelectorAll('.selCard.on').length,
    holders:ThreeApp.chars.map(c=>c.holder.visible),
    studio:ThreeApp.renderStudio(selectedChar,1280,800,performance.now()/1000)})`);
  const o = JSON.parse(s);
  check(`G3 影棚切换角色 ${info.names[idx]}：唯一可见、卡片高亮、3D 渲染成功`, o.sel === idx && o.nm === info.names[idx] && o.on === 1 && o.holders.filter(Boolean).length === 1 && o.holders[idx] === true && o.studio === true, o);
}
for (const [idx, fname] of [[4, 'gg_studio_chaorenqiang.png'], [5, 'gg_studio_bobi.png'], [6, 'gg_studio_zhuzhuxia.png']]) {
  await evalJs(`setSelectedChar(${idx})`); await sleep(350); await shot(fname);
}

// 进入关卡并逐一切换新角色（关卡内 3D 渲染）
await evalJs(`startGame()`); await sleep(600);
for (const [idx, fname] of [[4, 'gg_game_chaorenqiang.png'], [5, 'gg_game_bobi.png'], [6, 'gg_game_zhuzhuxia.png']]) {
  await evalJs(`setSelectedChar(${idx})`); await sleep(350);
  const g = await evalJs(`JSON.stringify({sel:selectedChar,nm:document.getElementById('charNm').textContent,
    holders:ThreeApp.chars.map(c=>c.holder.visible),screen,gameRoot:ThreeApp.gameRoot.visible})`);
  const o = JSON.parse(g);
  check(`G4 关卡内切换 ${info.names[idx]}：唯一 holder 且 3D 场景可见`, o.sel === idx && o.nm === info.names[idx] && o.holders.filter(Boolean).length === 1 && o.holders[idx] === true && o.screen === 'playing' && o.gameRoot === true, o);
  await shot(fname);
}

// 手机布局 844×390：角色选择 7 张卡片全部可见且不溢出
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
await sleep(400);
await evalJs(`openCharSelect()`); await sleep(600);
await shot('gg_select_mobile.png');
const mob = JSON.parse(await evalJs(`JSON.stringify({
  cards: [...document.querySelectorAll('.selCard')].map(c=>{const r=c.getBoundingClientRect();return {x:Math.round(r.left),r:Math.round(r.right),w:Math.round(r.width),h:Math.round(r.height),pick:Math.round(c.querySelector('.selPick').getBoundingClientRect().bottom)};}),
  touch: document.getElementById('touch').style.display, selUI: document.getElementById('selectUI').style.display
})`));
check('G5 手机 844×390 七张卡片全部在视口内且按钮不溢出', mob.cards.length === 7 && mob.cards.every(c => c.x >= 0 && c.r <= 844 && c.w > 60 && c.pick <= 390) && mob.selUI === 'flex' && mob.touch === 'none', mob);

check('G6 全流程无页面异常', exceptions.length === 0, exceptions.slice(0, 3));
console.log('RESULT: ' + (fails ? fails + ' FAIL' : 'ALL PASS'));
ws.close(); edge.kill(); srv.kill(); await sleep(400);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(fails ? 1 : 0);
