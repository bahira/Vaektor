'use strict';
const fs=require('fs'),{jacobianInto,jacobianInvInto}=require('./vaektor_noalloc.cjs');
const m=new WebAssembly.Module(fs.readFileSync(process.argv[2]));
const {exports:e}=new WebAssembly.Instance(m,{});
const bytes=fs.readFileSync('inputs.bin'),n=bytes.length/48;
const x=new Float64Array(n*6);
for(let i=0;i<x.length;i++)x[i]=bytes.readDoubleLE(i*8);
const inPtr=65536,jp=1769472,jip=jp+36*8;
const mem=new Float64Array(e.memory.buffer);
mem.set(x,inPtr/8);
const J=new Float64Array(36),Ji=new Float64Array(36);
let maxJac=0,maxJacInv=0,worst=null,worstInv=null;
for(let i=0;i<n;i++){
  jacobianInto(x,i*6,J,0);
  if(e.vaektor_se3_jacobian(inPtr+i*6*8,jp))throw Error('jac error');
  for(let k=0;k<36;k++){const dd=Math.abs(J[k]-mem[jp/8+k]); if(dd>maxJac){maxJac=dd;worst={i,k,js:J[k],wasm:mem[jp/8+k],twist:Array.from(x.slice(i*6,i*6+6))};}}
  jacobianInvInto(x,i*6,Ji,0);
  if(e.vaektor_se3_jacobian_inv(inPtr+i*6*8,jip))throw Error('jacinv error');
  for(let k=0;k<36;k++){const dd=Math.abs(Ji[k]-mem[jip/8+k]); if(dd>maxJacInv){maxJacInv=dd;worstInv={i,k,js:Ji[k],wasm:mem[jip/8+k]};}}
}
console.log({maxJac,maxJacInv});
console.log('worst',worst);
console.log('worstInv',worstInv);
