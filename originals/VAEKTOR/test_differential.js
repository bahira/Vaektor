'use strict';
const fs=require('fs'),cp=require('child_process'),path=require('path');
const root=__dirname;
const count=Number(process.env.CASES||20000);
let seed=0x9e3779b9;
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
const f=Math.fround;
(async()=>{
 const wasm=await WebAssembly.instantiate(fs.readFileSync(path.join(root,'vaektor.wasm')));
 const e=wasm.instance.exports, lines=[], expected=[];
 for(let i=0;i<count;i++){
  const z=2*rnd()-1,theta=2*Math.PI*rnd(),r=Math.sqrt(1-z*z);
  const angle=i%9===0?0:i%9===1?1e-7:i%9===2?Math.PI-1e-5:i%9===3?Math.PI-1e-3:rnd()*Math.PI*.999;
  const phi=[r*Math.cos(theta)*angle,r*Math.sin(theta)*angle,z*angle].map(f);
  const rho=[(rnd()-.5)*100,(rnd()-.5)*100,(rnd()-.5)*100].map(f);
  let op,args;
  if(i%2===0){op=0;args=[...rho,...phi,0];}
  else {const st=e.vaektor_se3_exp(...rho,...phi);if(st!==0)throw Error('corpus setup exp '+st);op=1;args=[0,1,2,3,4,5,6].map(j=>e.spear_result(j));}
  // Include rejected nonunit inputs in the differential corpus.
  if(i%101===0&&op===1)args[0]=f(args[0]+0.1);
  args=args.map(f);
  e.vaektor_se3_exp(0,0,0,0,0,0);
  const st=op===0?e.vaektor_se3_exp(...args.slice(0,6)):e.vaektor_se3_log(...args);
  expected.push([st,...Array.from({length:7},(_,j)=>e.spear_result(j))]);
  lines.push([op,...args].join(' '));
 }
 const exe=process.argv[2]||path.join(root,'native_runner_clang');
 const run=cp.spawnSync(exe,[],{input:lines.join('\n')+'\n',encoding:'utf8',maxBuffer:8*1024*1024});
 if(run.status!==0)throw Error('native runner failed '+run.stderr);
 const outputs=run.stdout.trim().split('\n');if(outputs.length!==count)throw Error('native output length '+outputs.length);
 let mismatch=0,maxAbs=0,maxRel=0,statusMismatch=0,first=null;
 for(let i=0;i<count;i++){
  const actual=outputs[i].split(' ').map(Number),want=expected[i];
  if(actual[0]!==want[0]){statusMismatch++;if(!first)first={i,actual:actual[0],want:want[0]};}
  for(let j=1;j<8;j++){
   const delta=Math.abs(actual[j]-want[j]);maxAbs=Math.max(maxAbs,delta);maxRel=Math.max(maxRel,delta/Math.max(1,Math.abs(want[j])));
   if(delta>2e-5*Math.max(1,Math.abs(want[j]))){mismatch++;if(!first)first={i,j,actual:actual[j],want:want[j]};}
  }
 }
 const result={cases:count,compiler:path.basename(exe),statusMismatch,valueMismatch:mismatch,maxAbs,maxRel,first};
 console.log(JSON.stringify(result));if(mismatch||statusMismatch)process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=1;});
