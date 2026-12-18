const fs=require('fs');
(async()=>{
 const {instance}=await WebAssembly.instantiate(fs.readFileSync(__dirname+'/vaektor.wasm'));
 const e=instance.exports;let seed=123456789;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 let fail=0,maxTranslation=0,maxQuat=0,maxNorm=0,passed=0;
 for(let i=0;i<100000;i++){
  const z=2*rand()-1,a=2*Math.PI*rand(),t=Math.sqrt(1-z*z),angle=(i%10===0?Math.PI-1e-4*rand():i%10===1?1e-5*rand():Math.PI*rand());
  const phi=[t*Math.cos(a)*angle,t*Math.sin(a)*angle,z*angle];
  const rho=[(rand()-.5)*20,(rand()-.5)*20,(rand()-.5)*20];
  const s=e.vaektor_se3_exp(...rho,...phi);if(s){fail++;continue;}
  const q=[0,1,2,3].map(e.spear_result),tr=[4,5,6].map(e.spear_result);
  maxNorm=Math.max(maxNorm,Math.abs(q.reduce((v,x)=>v+x*x,0)-1));
  const st=e.vaektor_se3_log(...q,...tr);if(st){fail++;continue;}
  const rr=[0,1,2].map(e.spear_result),pp=[3,4,5].map(e.spear_result);
  const st2=e.vaektor_se3_exp(...rr,...pp);
  if(st2){fail++;continue;}
  const q2=[0,1,2,3].map(e.spear_result),tr2=[4,5,6].map(e.spear_result);
  const dot=q.reduce((v,x,k)=>v+x*q2[k],0);
  const eq=Math.sqrt(q.reduce((v,x,k)=>v+(x-(dot<0?-q2[k]:q2[k]))**2,0));
  const et=Math.hypot(...tr2.map((x,k)=>x-tr[k]))/Math.max(1,Math.hypot(...tr));
  maxTranslation=Math.max(maxTranslation,et);maxQuat=Math.max(maxQuat,eq);
  if(et>2e-4||eq>2e-4)fail++;else passed++;
 }
 console.log(JSON.stringify({cases:100000,passed,fail,maxRelativeTranslationError:maxTranslation,maxQuaternionDifference:maxQuat,maxQuaternionNormError:maxNorm}));
 if(fail)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
