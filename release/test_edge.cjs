
'use strict';
const assert=require('node:assert/strict'),{expInto,logInto}=require('./vaektor_noalloc.cjs');
const x=new Float64Array(6),pose=new Float64Array(7),out=new Float64Array(6);
let tested=0,max=0;
for(const theta of [0,1e-12,1e-9,1e-6,1e-4,.01,.3,1,Math.PI-1e-6,Math.PI-1e-9]){
 for(const axis of [[1,0,0],[0,1,0],[0,0,1],[1/Math.sqrt(3),1/Math.sqrt(3),1/Math.sqrt(3)]]){
  for(const translation of [[0,0,0],[1,2,-3],[-1e-3,4e-3,1e-4]]){
   x.set([...translation,...axis.map(v=>v*theta)]);
   expInto(x,0,pose,0);logInto(pose,0,out,0);
   for(let j=0;j<6;j++){const delta=Math.abs(out[j]-x[j]);max=Math.max(max,delta);assert.ok(delta<1e-7,`theta=${theta} component=${j} delta=${delta}`)}
   tested++;
  }
 }
}
console.log(JSON.stringify({status:'pass',cases:tested,maxAbsoluteRoundtripError:max}));
