
'use strict';
const fs=require('fs'),{performance}=require('perf_hooks');
const {expInto,logInto}=require('./vaektor_noalloc.cjs');
const bytes=fs.readFileSync('inputs.bin'),n=bytes.length/48;
const x=new Float64Array(n*6),p=new Float64Array(n*7),y=new Float64Array(n*6);
for(let i=0;i<x.length;i++)x[i]=bytes.readDoubleLE(i*8);
const m=new WebAssembly.Module(fs.readFileSync('vaektor.wasm'));
const e=new WebAssembly.Instance(m,{}).exports;
const mem=new Float64Array(e.memory.buffer);
const ip=65536/8,pp=ip+x.length,lp=pp+p.length;
const jsE=()=>{for(let i=0;i<n;i++)expInto(x,i*6,p,i*7)};
const jsL=()=>{for(let i=0;i<n;i++)logInto(p,i*7,y,i*6)};
const wasmE=()=>{mem.set(x,ip);if(e.vaektor_se3_exp_batch(ip*8,pp*8,n))throw Error('exp');p.set(mem.subarray(pp,pp+p.length))};
const wasmL=()=>{mem.set(p,pp);if(e.vaektor_se3_log_batch(pp*8,lp*8,n))throw Error('log');y.set(mem.subarray(lp,lp+y.length))};
function median(a){return a.sort((a,b)=>a-b)[Math.floor(a.length/2)]}
const fns={jsExp:jsE,wasmExp:wasmE,jsLog:jsL,wasmLog:wasmL};
for(let i=0;i<40;i++)for(const f of Object.values(fns))f();
const runs=31,results=Object.fromEntries(Object.keys(fns).map(k=>[k,[]]));
for(let r=0;r<runs;r++){
 const order=r%2?['wasmLog','jsLog','wasmExp','jsExp']:['jsExp','wasmExp','jsLog','wasmLog'];
 for(const k of order){const t=performance.now();fns[k]();results[k].push((performance.now()-t)*1e6/n)}
}
const result={n,runs,protocol:'JS preallocated arrays; WASM includes input/output memory copies; not boundary-equivalent',medianNs:Object.fromEntries(Object.entries(results).map(([k,v])=>[k,median(v)])),wasmImports:WebAssembly.Module.imports(m)};
fs.writeFileSync('fair-results.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
