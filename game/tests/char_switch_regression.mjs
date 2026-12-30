// 游戏中换人回归：HUD 按钮 / C 键 / 1-7 键，位置与关卡进度不变
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const HTTP_PORT = 8795, PORT = 9555; const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(650);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-sw-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,800', `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`], { stdio: 'ignore' });
let targets = null; for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {} await sleep(200); }
const page = targets.find(t => t.type === 'page' && t.url.includes('index.html')); const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
const keyEv = (type, code, key, vk) => send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk });
let fails = 0;
const CHAR_NAMES = ['黄色胶囊','憨豆先生','奶龙','怪兽伙伴','超人强','波比','猪猪侠'];
const check = (name, ok, detail) => { if (!ok) fails++; console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); };
const snap = async () => JSON.parse(await evalJs(`JSON.stringify({screen,selectedChar,charNm:document.getElementById('charNm').textContent,
  charBtn:document.getElementById('charBtn').style.display,
  holder:ThreeApp.chars.map(c=>c.holder.visible), lvl:state.levelIndex,
  x:+state.player.x.toFixed(1),y:+state.player.y.toFixed(1)})`));
await send('Runtime.enable'); await send('Page.enable'); await sleep(700);
for (let i = 0; i < 120; i++) { if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady&&ThreeApp.allCharsLoaded)`) === true) break; await sleep(250); }
await evalJs(`startGame()`); await sleep(600);
const s0 = await snap();
check('S1 游戏中显示换人按钮且角色与名字一致', s0.screen === 'playing' && s0.charBtn === 'flex' && s0.charNm === CHAR_NAMES[s0.selectedChar], s0);
await evalJs(`document.getElementById('charBtn').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
await sleep(250);
const s1 = await snap();
check('S2 点击按钮轮换角色，位置/关卡不变', s1.selectedChar === (s0.selectedChar + 1) % CHAR_NAMES.length && s1.lvl === s0.lvl && Math.abs(s1.x - s0.x) < 0.01 && s1.holder[s1.selectedChar] === true && s1.holder.filter(Boolean).length === 1, s1);
await keyEv('keyDown', 'KeyC', 'c', 67); await keyEv('keyUp', 'KeyC', 'c', 67); await sleep(250);
const s2 = await snap();
check('S3 C 键继续轮换角色', s2.selectedChar === (s1.selectedChar + 1) % CHAR_NAMES.length && s2.charNm === CHAR_NAMES[s2.selectedChar], s2);
await keyEv('keyDown', 'Digit3', '3', 51); await keyEv('keyUp', 'Digit3', '3', 51); await sleep(250);
const s3 = await snap();
check('S4 数字键 3 直达奶龙', s3.selectedChar === 2 && s3.holder[2] === true && s3.lvl === s0.lvl, s3);
for (const [digit, vk, idx] of [['Digit5', 53, 4], ['Digit6', 54, 5], ['Digit7', 55, 6]]) {
  await keyEv('keyDown', digit, digit.slice(5), vk); await keyEv('keyUp', digit, digit.slice(5), vk); await sleep(200);
  const s = await snap();
  check(`S5 数字键 ${idx + 1} 直达${CHAR_NAMES[idx]}`, s.selectedChar === idx && s.charNm === CHAR_NAMES[idx] && s.holder[idx] === true && s.holder.filter(Boolean).length === 1 && s.lvl === s0.lvl, s);
}
check('S6 无页面异常', exceptions.length === 0, exceptions.slice(0, 3));
console.log('RESULT: ' + (fails ? fails + ' FAIL' : 'ALL PASS'));
ws.close(); edge.kill(); srv.kill(); await sleep(200); try { rmSync(profile, { recursive: true, force: true }); } catch {}
