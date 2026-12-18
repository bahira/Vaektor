import assert from 'node:assert/strict';
import api, {exp, log, expBatch, logBatch} from 'vaektor';
import {createRequire} from 'node:module';
assert.equal(createRequire(import.meta.url)('vaektor'), api);
const vec = (...values) => Float64Array.from(values);
const close = (a,b,t=2e-12) => a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<=t, v+' vs '+b[i]));
const turn = Math.PI/2;
close(exp(vec(1,0,0,0,0,turn)),vec(Math.SQRT1_2,0,0,Math.SQRT1_2,1/turn,1/turn,0));
for (const scale of [Number.MIN_VALUE,1,Number.MAX_VALUE])
  close(log(vec(scale,scale,0,0,0,0,0)),vec(0,0,0,turn,0,0));
close(log(vec(0,-1,0,0,1,2,3)),log(vec(0,1,0,0,1,2,3)));
const shared = new Float64Array(16);
shared.set([1,2,3,0,0,0,4,5,6,0,0,0]);
expBatch(shared,0,shared.subarray(1),1,2);
close(shared.slice(2),vec(1,0,0,0,1,2,3,1,0,0,0,4,5,6));
const out = new Float64Array(12).fill(9);
const poses = new Float64Array(14); poses[0]=1;
assert.throws(()=>logBatch(poses,0,out,0,2));
for (const count of [-1,.5,Infinity]) assert.throws(()=>logBatch(poses,0,out,0,count));
for (const start of [-1,.5,1e10]) assert.throws(()=>logBatch(poses,0,out,start,1));
assert.throws(()=>exp(new Float32Array(6)));
assert.throws(()=>exp(vec(NaN,0,0,0,0,0)));
assert.throws(()=>exp(vec(0)));
assert.equal(logBatch(poses,14,out,12,0),out);
assert.ok(out.every(v=>v===9));
let seed=7301;
function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2**32-.5;}
for(let i=0;i<2048;i++){
  const axis=[random(),random(),random()], norm=Math.hypot(...axis);
  const angle=Math.PI + (i%2?1:-1)*10**(-2-i%14);
  const pose=exp(vec(random(),random(),random(),...axis.map(x=>x*angle/norm)));
  const result=exp(log(pose));
  const sign=pose.slice(0,4).reduce((s,x,k)=>s+x*result[k],0)<0?-1:1;
  close(result,pose.map((x,k)=>k<4?sign*x:x));
}
console.log('API contract, analytic screw motion and 2048 seeded near-pi poses passed');
