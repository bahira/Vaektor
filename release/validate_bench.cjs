
'use strict';
const fs=require('fs'),{performance}=require('perf_hooks'),{expInto,logInto,jacobianInto,jacobianInvInto}=require('./vaektor_noalloc.cjs');
const bytes=fs.readFileSync('inputs.bin'),n=bytes.length/48;
const wasmModule=new WebAssembly.Module(fs.readFileSync('vaektor.wasm'));
const imports={env:{sin:Math.sin,cos:Math.cos,atan2:Math.atan2,hypot:Math.hypot}};
const {exports:e}=new WebAssembly.Instance(wasmModule,{});
const x=new Float64Array(n*6),poses=new Float64Array(n*7),logs=new Float64Array(n*6);
for(let i=0;i<x.length;i++)x[i]=bytes.readDoubleLE(i*8);
// Above the wasm stack ([1024, 66560) in the shipped build): the Jacobian spills a frame there.
const inPtr=131072,posePtr=inPtr+bytes.length,logPtr=posePtr+n*7*8;
const mem=new Float64Array(e.memory.buffer);
mem.set(x,inPtr/8);
const E=()=>e.vaektor_se3_exp_batch(inPtr,posePtr,n);
const L=()=>e.vaektor_se3_log_batch(posePtr,logPtr,n);
if(E()!==0||L()!==0)throw Error('WASM batch error');
for(let i=0;i<n;i++)expInto(x,i*6,poses,i*7);
let maxExp=0,maxLog=0;
for(let i=0;i<poses.length;i++)maxExp=Math.max(maxExp,Math.abs(poses[i]-mem[posePtr/8+i]));
for(let i=0;i<n;i++)logInto(poses,i*7,logs,i*6);
for(let i=0;i<logs.length;i++)maxLog=Math.max(maxLog,Math.abs(logs[i]-mem[logPtr/8+i]));
if(!(maxExp<=1e-10 && maxLog<=1e-9))throw Error('numeric mismatch '+maxExp+' '+maxLog);
let maxJac=null,maxJacInv=null;
if(typeof e.vaektor_se3_jacobian==='function'){
 const jp=logPtr,jip=logPtr+36*8;
 const J=new Float64Array(36),Ji=new Float64Array(36);
 maxJac=0;maxJacInv=0;let worst=null,worstInv=null;
 for(let i=0;i<n;i++){
  jacobianInto(x,i*6,J,0);
  if(e.vaektor_se3_jacobian(inPtr+i*6*8,jp))throw Error('WASM jacobian error');
  for(let k=0;k<36;k++){const dd=Math.abs(J[k]-mem[jp/8+k]);if(dd>maxJac){maxJac=dd;worst={i,k,js:J[k],wasm:mem[jp/8+k],twist:Array.from(x.slice(i*6,i*6+6))};}}
  jacobianInvInto(x,i*6,Ji,0);
  if(e.vaektor_se3_jacobian_inv(inPtr+i*6*8,jip))throw Error('WASM jacobian inverse error');
  for(let k=0;k<36;k++){const dd=Math.abs(Ji[k]-mem[jip/8+k]);if(dd>maxJacInv){maxJacInv=dd;worstInv={i,k,js:Ji[k],wasm:mem[jip/8+k]};}}
 }
 if(!(maxJac<=1e-10 && maxJacInv<=1e-8))throw Error('jacobian mismatch '+maxJac+' '+maxJacInv+' worst '+JSON.stringify(worst)+' worstInv '+JSON.stringify(worstInv));
}
const JSE=()=>{for(let i=0;i<n;i++)expInto(x,i*6,poses,i*7)};
const JSL=()=>{for(let i=0;i<n;i++)logInto(poses,i*7,logs,i*6)};
function measure(fn){for(let i=0;i<25;i++)fn();let a=[];for(let i=0;i<15;i++){let t=performance.now();fn();a.push((performance.now()-t)*1e6/n)}return a.sort((a,b)=>a-b)[7]}
const result={n,maxExp,maxLog,maxJac,maxJacInv,wasmImports:WebAssembly.Module.imports(wasmModule),nsPerOp:{
wasmExp:measure(E),wasmLog:measure(L),jsExp:measure(JSE),jsLog:measure(JSL)}};
const t=performance.now();mem.set(x,inPtr/8);result.copyInputNs=(performance.now()-t)*1e6/n;
const t2=performance.now();const copy=new Float64Array(n*7);copy.set(mem.subarray(posePtr/8,posePtr/8+n*7));result.copyOutputNs=(performance.now()-t2)*1e6/n;
function medianBatch(fn){for(let i=0;i<25;i++)fn();let a=[];for(let i=0;i<31;i++){const t=performance.now();fn();a.push((performance.now()-t)*1e6/n)}return a.sort((a,b)=>a-b)[15]}
const inputCopy=()=>mem.set(x,inPtr/8);
const outputCopy=()=>copy.set(mem.subarray(posePtr/8,posePtr/8+n*7));
result.medianCopyInputNs=medianBatch(inputCopy);
result.medianCopyOutputNs=medianBatch(outputCopy);
result.endToEndExpNs=medianBatch(()=>{inputCopy();E();outputCopy()});
result.endToEndLogNs=medianBatch(()=>{mem.set(poses,posePtr/8);L();logs.set(mem.subarray(logPtr/8,logPtr/8+n*6))});
fs.writeFileSync('results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
