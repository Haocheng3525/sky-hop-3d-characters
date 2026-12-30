import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 9511;
const URL = 'file:///C:/Users/Administrator/WorkBuddy/2026-12-18-11-26-17/sky-hop-3d/index.html?intro=0';
const profile = mkdtempSync(join(tmpdir(), 'skyhop3d-probe-'));
const extra = process.argv.slice(2);
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1280,800', ...extra, URL
], { stdio: ['ignore', 'pipe', 'pipe'] });
let errTail = '';
edge.stderr.on('data', d => { errTail = (errTail + d).slice(-1200); });

async function getTargets() { return (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); }
let targets = null;
for (let i = 0; i < 80; i++) {
  try { targets = await getTargets(); if (targets.some(t => t.type === 'page' && t.url.startsWith('file://'))) break; } catch {}
  await new Promise(r => setTimeout(r, 200));
}
const page = targets?.find(t => t.type === 'page' && t.url.startsWith('file://'));
if (!page) { console.error('NO PAGE TARGET'); edge.kill(); process.exit(2); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const exceptions = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.id && pending.has(m.id)) { const {res, rej} = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
};
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
function send(method, params = {}) {
  const myId = ++id;
  return new Promise((res, rej) => { pending.set(myId, {res, rej}); ws.send(JSON.stringify({id: myId, method, params})); });
}
await send('Runtime.enable');
await new Promise(r => setTimeout(r, 1500));
const expr = `JSON.stringify({
  glType: typeof gl,
  glNull: (typeof gl !== 'undefined' && gl === null),
  fallback: document.getElementById('fallback') ? document.getElementById('fallback').style.display : 'none',
  canvasW: document.querySelector('canvas') ? document.querySelector('canvas').width : -1,
  canvasH: document.querySelector('canvas') ? document.querySelector('canvas').height : -1,
  screen: (typeof screen !== 'undefined') ? screen : 'NA',
  levels: (typeof LEVELS !== 'undefined') ? LEVELS.length : -1,
  hLevel: document.getElementById('hLevel') ? document.getElementById('hLevel').textContent : 'NA',
  webglVendor: (function(){ try { const c=document.createElement('canvas'); const g=c.getContext('webgl'); return g ? g.getParameter(g.VERSION)+' | '+g.getParameter(g.RENDERER) : 'NO_WEBGL'; } catch(e){ return 'ERR:'+e.message; } })()
})`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log('EXTRA_ARGS:', JSON.stringify(extra));
console.log('PROBE:', r.exceptionDetails ? 'EXC ' + r.exceptionDetails.exception?.description : r.result.value);
console.log('EXCEPTIONS:', JSON.stringify(exceptions));
console.log('EDGE_STDERR_TAIL:', errTail.replace(/\r?\n/g, ' | ').slice(-600));
ws.close(); edge.kill();
await new Promise(res => setTimeout(res, 600));
try { rmSync(profile, { recursive: true, force: true }); } catch {}
