// 重新生成角色卡片缩略图：用 ThreeApp 渲染器把待机站姿（手臂自然垂放）透明背景渲染 480x600
// 运行：node tests/_regen_cards.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const outDir = join(root, 'assets', 'characters', 'cards');
mkdirSync(outDir, { recursive: true });
const HTTP_PORT = 8779, PORT = 9539;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-card-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,800', `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`], { stdio: ['ignore', 'pipe', 'pipe'] });
let targets = null;
for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {} await sleep(200); }
const page = targets.find(t => t.type === 'page' && t.url.includes('index.html'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
await send('Runtime.enable'); await send('Page.enable'); await sleep(900);
for (let i = 0; i < 120; i++) { const ok = await evalJs(`!!(window.ThreeApp&&ThreeApp.ready&&ThreeApp.gameReady)`); if (ok === true) break; await sleep(250); }
const names = ['minion', 'bean', 'nailong', 'monster', 'chaorenqiang', 'bobi', 'zhuzhuxia'];
for (let i = 0; i < names.length; i++) {
  const dataUrl = await evalJs(`(function(){
    try{
      const A=ThreeApp, r=A.renderer;
      // 停掉主循环的渲染覆盖（保留 canvas 内容）
      A.renderStudio=()=>true; A.renderGame=()=>true;
      A.gameRoot.visible=false; A.studioBase.visible=false;
      A.scene.traverse(o=>{ if(o.isLight) o.visible=true; });
      A.chars.forEach((c,k)=>{ c.holder.visible=(k===${i}); c.holder.position.set(0,0,20); c.holder.scale.setScalar(34.5); c.holder.rotation.set(0,0,0); c.facing.rotation.y=0; });
      A.posePuppet(A.chars[${i}],{runK:0,airK:0,landK:0,phase:0,t:0});
      r.setSize(480,600,false); r.setScissorTest(false); r.setViewport(0,0,480,600); r.setScissor(0,0,480,600);
      r.setClearColor(0x000000,0); r.clear(true,true,true);
      const cam=new THREE.PerspectiveCamera(34,480/600,5,300);
      cam.position.set(0,19.5,95); cam.lookAt(0,17.6,20); cam.updateProjectionMatrix();
      r.render(A.scene,cam);
      return document.getElementById('gl3d').toDataURL('image/png');
    }catch(e){ return 'ERR '+e.message; }
  })()`);
  if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/png')) {
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
    writeFileSync(join(outDir, `${names[i]}.png`), buf);
    console.log(names[i], 'saved', buf.length, 'bytes');
  } else console.log(names[i], 'FAILED', dataUrl);
  await sleep(150);
}
console.log('EXC', JSON.stringify(exceptions.slice(0, 3)));
ws.close(); edge.kill(); srv.kill(); await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
