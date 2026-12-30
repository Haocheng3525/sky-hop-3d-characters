//  dump normalized character geometry slices for rig landmark tuning
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const HTTP_PORT = 8791, PORT = 9551; const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn('python', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); await sleep(600);
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-rig-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', `http://127.0.0.1:${HTTP_PORT}/index.html?intro=0`], { stdio: 'ignore' });
let targets = null; for (let i = 0; i < 80; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets.some(t => t.type === 'page' && t.url.includes('index.html'))) break; } catch {} await sleep(200); }
const page = targets.find(t => t.type === 'page' && t.url.includes('index.html')); const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const send = (method, params = {}) => new Promise((res, rej) => { const myId = ++id; pending.set(myId, { res, rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
const evalJs = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
await send('Runtime.enable'); await sleep(600);
for (let i = 0; i < 100; i++) { if (await evalJs(`!!(window.ThreeApp&&ThreeApp.ready)`) === true) break; await sleep(200); }
const out = await evalJs(`(async()=>{
  const res=[];
  for(const info of ThreeApp.looks){
    const g=await new THREE.GLTFLoader().loadAsync('assets/characters/'+info.file);
    const root=g.scene; root.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(root), sz=box.getSize(new THREE.Vector3()), ctr=box.getCenter(new THREE.Vector3());
    const pts=[];
    root.traverse(o=>{ if(!o.isMesh)return; const P=o.geometry.attributes.position;
      if(!P)return; for(let i=0;i<P.count;i++){
        const v=new THREE.Vector3(P.getX(i),P.getY(i),P.getZ(i)).applyMatrix4(o.matrixWorld);
        v.x=(v.x-ctr.x)/sz.y; v.y=(v.y-box.min.y)/sz.y; v.z=(v.z-ctr.z)/sz.y; pts.push([v.x,v.y,v.z]);
      }});
    const slice=(lo,hi)=>{ const s=pts.filter(p=>p[1]>=lo&&p[1]<hi);
      return s.length?{n:s.length,xMin:+Math.min(...s.map(p=>p[0])).toFixed(3),xMax:+Math.max(...s.map(p=>p[0])).toFixed(3),zMin:+Math.min(...s.map(p=>p[2])).toFixed(3),zMax:+Math.max(...s.map(p=>p[2])).toFixed(3)}:null; };
    res.push({id:info.id, slices:[0,.05,.10,.16,.22,.30,.40,.50,.60,.70,.80,.90,1].map((y,k,a)=>({y, ...slice(y, a[k+1]??1.1)}))});
  }
  return JSON.stringify(res);
})()`);
console.log(out);
ws.close(); edge.kill(); srv.kill(); await sleep(200); try { rmSync(profile, { recursive: true, force: true }); } catch {}
