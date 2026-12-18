'use strict';
const fs=require('node:fs');
const {performance}=require('node:perf_hooks');
const {createVaektor}=require('./vaektor_safe');
(async()=>{
 const vk=await createVaektor(fs.readFileSync(__dirname+'/vaektor-v1.0.wasm'));
 const sizes=[1000,10000,100000],results=[];
 for(const n of sizes){
  const inputs=Array.from({length:n},(_,i)=>[Math.sin(i)*2,Math.cos(i)*3,i%13*.02,0.01+(i%17)*.001,.02,.03]);
  const run=(fn)=>{const times=[];let checksum=0;for(let rep=0;rep<5;rep++){const t=performance.now();checksum+=fn();times.push(performance.now()-t);}times.sort((a,b)=>a-b);return {medianMs:times[2],checksum};};
  const scalar=run(()=>{let sum=0;for(const v of inputs){const r=vk.exp(v.slice(0,3),v.slice(3));if(r.status)throw Error('scalar status');sum+=r.values[4];}return sum;});
  const batch=run(()=>{let sum=0;for(const r of vk.expBatch(inputs)){if(r.status)throw Error('batch status');sum+=r.values[4];}return sum;});
  if(Math.abs(scalar.checksum-batch.checksum)>1e-4)throw Error('checksum mismatch');
  results.push({n,scalarMs:scalar.medianMs,batchMs:batch.medianMs,speedup:scalar.medianMs/batch.medianMs});
 }
 console.log(JSON.stringify({runtime:process.version,platform:process.platform,arch:process.arch,method:'5 repetitions, median; JS API end-to-end, includes allocations and copying; warmed by prior iterations',results},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
