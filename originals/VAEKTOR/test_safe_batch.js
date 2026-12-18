'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createVaektor}=require('./vaektor_safe');
(async()=>{
 const bytes=fs.readFileSync(path.join(__dirname,'vaektor-v1.0.wasm'));
 const v=await createVaektor(bytes);
 const inputs=Array.from({length:20000},(_,i)=>[Math.sin(i)*20,Math.cos(i)*10,i*.001,Math.sin(i)*.7,Math.cos(i)*.5,Math.sin(i*.13)*.4]);
 inputs[0]=[0,0,0,4,0,0];inputs[1]=[Infinity,0,0,0,0,0];
 const batched=v.expBatch(inputs);
 for(let i=0;i<inputs.length;i++){
  const a=inputs[i],single=v.exp(a.slice(0,3),a.slice(3));
  assert.equal(batched[i].status,single.status);
  if(!single.status)assert.deepEqual(batched[i].values,single.values);
 }
 const valid=batched.filter(x=>x.status===0).map(x=>x.values);
 const logs=v.logBatch(valid);
 for(let i=0;i<valid.length;i++){
  const single=v.log(valid[i].slice(0,4),valid[i].slice(4));
  assert.equal(logs[i].status,single.status);
  if(!single.status)assert.deepEqual(logs[i].values,single.values);
 }
 assert.deepEqual(v.expBatch([]),[]);
 assert.throws(()=>v.expBatch([[0,0]]),TypeError);
 assert.equal(v.exp([NaN,0,0],[0,0,0]).status,2);
 const raw=(await WebAssembly.instantiate(bytes)).instance.exports;
 assert.equal(raw.vaektor_se3_exp_batch(0,0,0,1),4);
 assert.equal(raw.vaektor_se3_exp_batch(65530,65530,65530,10),4);
 assert.equal(raw.vaektor_se3_exp_batch(1024,1024,2048,1),4);
 // Separate SDK instances and memory growth preserve correct output.
 const v2=await createVaektor(bytes);
 assert.deepEqual(v.exp([1,2,3],[0,0,0]),v2.exp([1,2,3],[0,0,0]));
 console.log(`PASS batch_exp=${inputs.length} batch_log=${valid.length} scalar_parity=exact invalid_buffers=PASS`);
})().catch(e=>{console.error(e);process.exitCode=1});
