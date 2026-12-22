// SH-10 渲染路径冒烟：用最小 WebGL/DOM 桩执行完整 <script>，多帧多状态调用渲染与 UI
// 执行：node tests/render_smoke.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.resolve(here, '..', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

const K = ['VERTEX_SHADER','FRAGMENT_SHADER','COMPILE_STATUS','LINK_STATUS','ARRAY_BUFFER','STATIC_DRAW',
  'DYNAMIC_DRAW','FLOAT','TRIANGLES','DEPTH_TEST','LEQUAL','BLEND','SRC_ALPHA','ONE_MINUS_SRC_ALPHA',
  'COLOR_BUFFER_BIT','DEPTH_BUFFER_BIT'];
function makeGL(){
  const g = {};
  K.forEach((k,i)=>g[k]=100+i);
  const noop=()=>{};
  Object.assign(g,{
    createShader:()=>({}), shaderSource:noop, compileShader:noop,
    getShaderParameter:()=>true, getShaderInfoLog:()=>'',
    createProgram:()=>({}), attachShader:noop, linkProgram:noop,
    getProgramParameter:()=>true, getProgramInfoLog:()=>'',
    createBuffer:()=>({}), bindBuffer:noop, bufferData:noop,
    getAttribLocation:(p,n)=>K.indexOf(n)>=0?0:1, getUniformLocation:(p,n)=>({name:n}),
    enable:noop,disable:noop,depthFunc:noop,depthMask:noop,blendFunc:noop,clearColor:noop,
    viewport:noop,clear:noop,useProgram:noop,enableVertexAttribArray:noop,vertexAttribPointer:noop,
    uniformMatrix4fv:noop,uniform3fv:noop,uniform1f:noop,drawArrays:noop
  });
  return g;
}
const noop=()=>{};
function makeEl(id){
  return { id, style:{}, classList:{toggle:noop}, addEventListener:noop,
    getContext:()=>id==='gl'?GL:null, width:960, height:540,
    getBoundingClientRect:()=>({left:0,top:0,width:960,height:540}),
    textContent:'', innerHTML:'', onclick:null };
}
let GL=makeGL();
const els={};
let rafCb=null;
const sandbox={
  document:{ getElementById:id=>(els[id]||(els[id]=makeEl(id))), addEventListener:noop, hidden:false },
  window:{ innerWidth:1280, innerHeight:720, devicePixelRatio:1, addEventListener:noop },
  performance:{ now:()=>0 }, requestAnimationFrame:cb=>{rafCb=cb;return 1;},
  Math,Set,console
};
const ks=Object.keys(sandbox);
const G=new Function(...ks, script + `
return { get screen(){return screen}, set screen(v){screen=v},
  get state(){return state}, set totalScore(v){totalScore=v},
  startGame, nextLevel, render, updateUI, get particles(){return particles} };`
)(...ks.map(k=>sandbox[k]));

assert.equal(typeof rafCb,'function','boot() 应注册 rAF');
assert.equal(G.screen,'start');
rafCb(16);
console.log('[OK] 开始界面首帧 WebGL 渲染 + DOM UI 无异常');

G.startGame();
assert.equal(G.screen,'playing');
for(let i=1;i<=12;i++) rafCb(16*i);
console.log('[OK] 游玩中 12 帧渲染无异常（含平台/刺/星/旗/角色/粒子/背景）');

// 逐状态覆盖界面
G.screen='paused'; rafCb(300);
G.screen='failed'; G.state.result='failed'; rafCb(316);
G.screen='cleared'; rafCb(332);
G.totalScore=761; G.screen='victory'; rafCb(348);
console.log('[OK] 暂停/失败/过关/通关 4 类覆盖界面渲染无异常');
console.log('\n渲染冒烟合计失败项: 0');
