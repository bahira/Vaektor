'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert');
(async()=>{
 const root=__dirname;
 const old=(await WebAssembly.instantiate(fs.readFileSync(path.join(root,'vaektor.wasm')))).instance.exports;
 const e=(await WebAssembly.instantiate(fs.readFileSync(path.join(root,'vaektor-reentrant.wasm')))).instance.exports;
 const view=new DataView(e.memory.buffer),slots=[1024,2048,3072];
 const read=p=>Array.from({length:7},(_,i)=>view.getFloat32(p+i*4,true));
 const fill=(p,v)=>{for(let i=0;i<7;i++)view.setFloat32(p+i*4,v,true)};
 let seed=1234567;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 let max=0,tests=0;
 for(let i=0;i<100000;i++){
  const a=rnd()*6.28,z=2*rnd()-1,r=Math.sqrt(1-z*z),angle=(i%7===0?Math.PI-0.00001:rnd()*Math.PI*.999);
  const phi=[r*Math.cos(a)*angle,r*Math.sin(a)*angle,z*angle].map(Math.fround);
  const rho=[(rnd()-.5)*200,(rnd()-.5)*200,(rnd()-.5)*200].map(Math.fround);
  const p=slots[i%3],other=slots[(i+1)%3];fill(p,111);fill(other,222);
  const st=e.vaektor_se3_exp_into(...rho,...phi,p);
  const stOld=old.vaektor_se3_exp(...rho,...phi);
  assert.strictEqual(st,stOld);
  if(!st){const got=read(p),ref=Array.from({length:7},(_,j)=>old.spear_result(j));for(let j=0;j<7;j++){const diff=Math.abs(got[j]-ref[j]);max=Math.max(max,diff);assert.ok(diff<=1e-5,`diff ${diff}`)}}
  else assert.deepStrictEqual(read(p),Array(7).fill(111));
  assert.deepStrictEqual(read(other),Array(7).fill(222));
  if(!st){const q=read(p);fill(p,333);const sl=e.vaektor_se3_log_into(...q,p);const slOld=old.vaektor_se3_log(...q);assert.strictEqual(sl,slOld);if(!sl){const got=read(p),ref=Array.from({length:7},(_,j)=>old.spear_result(j));for(let j=0;j<7;j++)assert.ok(Math.abs(got[j]-ref[j])<=1e-5)}else assert.deepStrictEqual(read(p),Array(7).fill(333));}
  tests++;
 }
 for(const p of slots){fill(p,123);assert.strictEqual(e.vaektor_se3_exp_into(0,0,0,4,0,0,p),1);assert.deepStrictEqual(read(p),Array(7).fill(123));}
 assert.strictEqual(e.vaektor_se3_exp_into(0,0,0,0,0,0,0),4);
 assert.strictEqual(e.vaektor_se3_log_into(1,0,0,0,0,0,0,0),4);
 console.log(`PASS reentrant cases=${tests} max_delta_vs_v0.7=${max} independent_slots=3 null_guard=PASS`);
})().catch(e=>{console.error(e);process.exit(1)});
