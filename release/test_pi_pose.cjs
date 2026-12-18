'use strict';
const fs=require('fs'), assert=require('assert');
const {expInto,logInto}=require('./vaektor_noalloc.cjs');
const mod=new WebAssembly.Module(fs.readFileSync('./vaektor.wasm'));
assert.deepStrictEqual(WebAssembly.Module.imports(mod),[]);
const wasm=new WebAssembly.Instance(mod,{}).exports;
const m=new Float64Array(wasm.memory.buffer);
// Above the wasm stack ([1024, 66560) in the shipped build).
const ip=131072, pp=131080, lp=131096;
const input=new Float64Array(6),pose=new Float64Array(7),jslog=new Float64Array(6),jpose=new Float64Array(7),wpose=new Float64Array(7);
let count=0,maxTranslation=0,maxQuaternion=0,failures=[];
for(const axis of [[1,0,0],[0,1,0],[0,0,1],[Math.SQRT1_2,Math.SQRT1_2,0]])
 for(const scale of [0,1,100]){
  input.set([scale,-scale/3,scale/7,...axis.map(x=>x*Math.PI)]);
  expInto(input,0,pose,0);
  logInto(pose,0,jslog,0);
  m.set(pose,pp);assert.equal(wasm.vaektor_se3_log(pp*8,lp*8),0);
  expInto(jslog,0,jpose,0);
  const wlog=Float64Array.from(m.subarray(lp,lp+6));
  expInto(wlog,0,wpose,0);
  const dot=jpose[0]*wpose[0]+jpose[1]*wpose[1]+jpose[2]*wpose[2]+jpose[3]*wpose[3];
  let qerr=0,terr=0;
  for(let k=0;k<4;k++)qerr=Math.max(qerr,Math.abs(jpose[k]-Math.sign(dot||1)*wpose[k]));
  for(let k=4;k<7;k++)terr=Math.max(terr,Math.abs(jpose[k]-wpose[k]));
  maxQuaternion=Math.max(maxQuaternion,qerr);maxTranslation=Math.max(maxTranslation,terr);
  if(qerr>1e-7||terr>1e-7)failures.push({axis,scale,qerr,terr});
  count++;
 }
const out={count,maxQuaternion,maxTranslation,failures};
fs.writeFileSync('pi-pose-results.json',JSON.stringify(out,null,2));console.log(JSON.stringify(out));
if(failures.length)process.exitCode=1;
