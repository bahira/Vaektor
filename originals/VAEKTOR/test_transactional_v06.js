const fs=require('fs');
(async()=>{
const {instance}=await WebAssembly.instantiate(fs.readFileSync(__dirname+'/vaektor.wasm'));
const e=instance.exports;const result=()=>Array.from({length:7},(_,i)=>e.spear_result(i));
const assert=(v,msg)=>{if(!v)throw Error(msg)};
assert(e.vaektor_se3_exp(1,2,3,0.2,0.3,0.4)===0,'seed exp');
const before=result();let cases=0;
const bad=[
 ()=>e.vaektor_se3_exp(NaN,0,0,0,0,0),
 ()=>e.vaektor_se3_exp(0,0,0,4,0,0),
 ()=>e.vaektor_se3_log(0,0,0,0,1,2,3),
 ()=>e.vaektor_se3_log(1,0,0,0,NaN,2,3),
 ()=>e.vaektor_se3_log(0.8,0,0,0,1,2,3),
 ()=>e.vaektor_se3_log(1,0,0,0,Infinity,2,3)
];
for(const f of bad){const st=f();assert(st!==0,'invalid accepted');assert(result().every((v,i)=>Object.is(v,before[i])),'partial output modified on error');cases++}
assert(e.vaektor_se3_log(1,0,0,0,1,2,3)===0,'valid log');
console.log(JSON.stringify({transactionalInvalidCases:cases,passed:true,wasmBytes:fs.statSync(__dirname+'/vaektor.wasm').size}));
})().catch(err=>{console.error(err);process.exitCode=1});
