'use strict';
const fs=require('fs'), assert=require('assert');
const {expInto,logInto}=require('./vaektor_noalloc.cjs');
const m=new WebAssembly.Module(fs.readFileSync('vaektor.wasm'));
assert.deepStrictEqual(WebAssembly.Module.imports(m),[]);
const e=new WebAssembly.Instance(m,{}).exports, mem=new Float64Array(e.memory.buffer);
// Above the wasm stack ([1024, 66560) in the shipped build).
const ip=131072,pp=131080,lp=131096;
const x=new Float64Array(6),jpose=new Float64Array(7),jlog=new Float64Array(6);
let maxExp=0,maxLog=0,failures=[],cases=0;
const angles=[0,1e-15,1e-12,1e-9,1e-6,1e-4,0.01,0.1,1,2,Math.PI-1e-8,Math.PI-1e-12,Math.PI,10,100,1000,1e6];
const axes=[[1,0,0],[0,1,0],[0,0,1],[.5773502691896258,.5773502691896258,.5773502691896258]];
for(const theta of angles)for(const axis of axes)for(const scale of [0,1,100]){
 x.set([scale,-scale/3,scale/7,...axis.map(v=>v*theta)]);
 expInto(x,0,jpose,0);mem.set(x,ip);const err=e.vaektor_se3_exp(ip*8,pp*8);if(err){failures.push({theta,scale,stage:'exp',err});continue;}
 let diff=0;for(let k=0;k<7;k++)diff=Math.max(diff,Math.abs(mem[pp+k]-jpose[k]));maxExp=Math.max(maxExp,diff);
 if(!(diff<=1e-7))failures.push({theta,scale,stage:'expDiff',diff});
 logInto(jpose,0,jlog,0);const logerr=e.vaektor_se3_log(pp*8,lp*8);if(logerr){failures.push({theta,scale,stage:'log',err:logerr});continue;}
 diff=0;for(let k=0;k<6;k++)diff=Math.max(diff,Math.abs(mem[lp+k]-jlog[k]));maxLog=Math.max(maxLog,diff);
 if(theta === Math.PI) {
   const recovered = new Float64Array(7);
   expInto(mem,lp,recovered,0);
   const alignment = recovered.slice(0,4).reduce((sum,v,k)=>sum+v*jpose[k],0)<0?-1:1;
   diff = Math.max(...recovered.map((v,k)=>Math.abs(v-jpose[k]*(k<4?alignment:1))));
 }
 if(!(diff<=1e-7))failures.push({theta,scale,stage:'logDiff',diff});cases++;
}
const result={cases,maxExp,maxLog,failures:failures.slice(0,20),failureCount:failures.length};fs.writeFileSync('stress-results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));

if(failures.length || cases!==204) process.exitCode=1;
