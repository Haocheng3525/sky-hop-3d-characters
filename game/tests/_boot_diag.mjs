// 启动阶段诊断：记录 rAF 间隔、长任务、DOM 状态变化、资源加载耗时
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const HTTP_PORT = 8821, PORT = 9581;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await sleep(700);
const profile = mkdtempSync(join(tmpdir(), 'skyhop-diag-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page')) break; } catch {} await sleep(200); }
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __exc: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__diag={ft:[],ev:[],lt:[],t0:performance.now(),marks:[]};
  let last=0;
  function tick(now){ if(last) window.__diag.ft.push([Math.round(now),+(now-last).toFixed(1)]); last=now; requestAnimationFrame(tick); }
  requestAnimationFrame(tick);
  try{ new PerformanceObserver(l=>{ for(const e of l.getEntries()) window.__diag.lt.push([Math.round(e.startTime),Math.round(e.duration)]); }).observe({entryTypes:['longtask']}); }catch(_){}
  document.addEventListener('DOMContentLoaded',()=>{
    const st=document.getElementById('stage');
    const snap=k=>{ const c=document.getElementById('gl'), c3=document.getElementById('gl3d'), ld=document.getElementById('loading'), ov=document.getElementById('overlay'), su=document.getElementById('selectUI');
      const q={k,t:Math.round(performance.now()),screen:typeof screen!=='undefined'?screen:'?',
        gl:c?c.width+'x'+c.height:'-', gl3d:c3?c3.style.display:'-', ld:ld?ld.className:'-', ov:ov?getComputedStyle(ov).display:'-', su:su?su.style.display:'-',
        ready:!!(window.ThreeApp&&window.ThreeApp.ready), gameReady:!!(window.ThreeApp&&window.ThreeApp.gameReady),
        chars:window.ThreeApp&&window.ThreeApp.chars?window.ThreeApp.chars.length:0,
        perf:window.__perf?window.__perf():null, stage:st?st.className+' '+st.style.width+'x'+st.style.height:'-'};
      const s=JSON.stringify(q); if(!window.__diag.ev.length||window.__diag.ev[window.__diag.ev.length-1].s!==s) window.__diag.ev.push({...q, s}); };
    snap('init');
    setInterval(()=>snap('poll'),250);
    if(st) new MutationObserver(()=>snap('mut')).observe(st,{attributes:true,subtree:true,attributeFilter:['style','class']});
  });
` });
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0` });
await sleep(20000);
const dump = await evalJs(`JSON.stringify({ft:__diag.ft, ev:__diag.ev, lt:__diag.lt, res:performance.getEntriesByType('resource').filter(r=>/glb|gltf|png|js/.test(r.name)).map(r=>[r.name.split('/').slice(-2).join('/'),Math.round(r.startTime),Math.round(r.duration),Math.round(r.transferSize/1024)+'k']).sort((a,b)=>b[2]-a[2]).slice(0,25)})`);
const d = JSON.parse(dump);
const ft = d.ft.map(x => x[1]);
const slow = ft.filter(x => x > 50).length, verySlow = ft.filter(x => x > 200).length;
console.log('frames', ft.length, 'span', d.ft[0][0], '->', d.ft[d.ft.length - 1][0]);
console.log('frame ms: avg', (ft.reduce((a, b) => a + b, 0) / ft.length).toFixed(1), 'max', Math.max(...ft), '>50ms', slow, '>200ms', verySlow);
console.log('longtasks', d.lt.length, 'total', d.lt.reduce((a, b) => a + b[1], 0), 'ms', JSON.stringify(d.lt.slice(0, 20)));
console.log('states:'); for (const e of d.ev) console.log(' ', e.t, e.k, 'screen=' + e.screen, 'ch=' + e.chars, 'ready=' + e.ready, 'gReady=' + e.gameReady, 'gl3d=' + e.gl3d, 'ld=' + e.ld, 'perf=' + (e.perf ? JSON.stringify(e.perf) : '-'), 'stage=' + e.stage);
console.log('slow resources:'); for (const r of d.res) console.log(' ', r[0], 'start', r[1], 'dur', r[2], r[3]);
ws.close(); edge.kill(); srv.kill(); process.exit(0);
