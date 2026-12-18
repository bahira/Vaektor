'use strict';
const fs=require('fs');
async function createVaektor(bytes){
 const {instance}=await WebAssembly.instantiate(bytes);
 const e=instance.exports,mem=e.memory;
 // Three dedicated, non-overlapping slots in the static WASM linear memory.
 // Synchronous operations; each call copies results before reusing its slot.
 const offsets=[1024,2048,3072],view=new DataView(mem.buffer);
 let next=0;
 function run(name,args){
  if(!args.every(Number.isFinite))return {status:2};
  const ptr=offsets[next++%offsets.length];
  if(ptr+28>mem.buffer.byteLength)throw Error('WASM memory too small');
  const status=e[name](...args.map(Math.fround),ptr);
  if(status!==0)return {status};
  return {status,values:Array.from({length:7},(_,i)=>view.getFloat32(ptr+i*4,true))};
 }
 return {exp:(rho,phi)=>run('vaektor_se3_exp_into',[...rho,...phi]),log:(q,t)=>run('vaektor_se3_log_into',[...q,...t]),memory:mem};
}
module.exports={createVaektor};
