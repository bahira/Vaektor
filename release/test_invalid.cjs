'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const m=new WebAssembly.Module(fs.readFileSync('vaektor.wasm'));
const e=new WebAssembly.Instance(m,{}).exports;
const f=new Float64Array(e.memory.buffer),i=8192,o=8200;
for(const v of [NaN,Infinity,-Infinity]){
 f.fill(0,i,i+6);f[i]=v;
 assert.equal(e.vaektor_se3_exp(i*8,o*8),-1);
}
f.fill(0,i,i+7);
assert.equal(e.vaektor_se3_log(i*8,o*8),-2);
console.log('4 WASM invalid-input checks passed');
