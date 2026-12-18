'use strict';
/* VÆKTOR v1.0 safe synchronous JS SDK. Each instance owns its WASM memory. */
async function createVaektor(bytes){
 const {instance}=await WebAssembly.instantiate(bytes);
 const e=instance.exports, memory=e.memory;
 if(!memory || !e.vaektor_se3_exp_batch || !e.vaektor_se3_log_batch)throw Error('VÆKTOR v1.0 WASM required');
 // Allocate private scratch at the end of memory; never rely on static offsets.
 let scratch=memory.buffer.byteLength;
 memory.grow(1);
 let capacity=65536;
 function reserve(bytes){
  if(bytes>capacity){const pages=Math.ceil((bytes-capacity)/65536);memory.grow(pages);capacity+=pages*65536;}
  return new DataView(memory.buffer);
 }
 const finite=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>typeof x==='number'&&Number.isFinite(x));
 function single(name,args){
  if(!finite(args,args.length))return {status:2};
  const view=reserve(28);for(let i=0;i<7;i++)view.setFloat32(scratch+i*4,NaN,true);
  const status=e[name](...args.map(Math.fround),scratch);
  if(status!==0)return {status};
  return {status,values:Array.from({length:7},(_,i)=>view.getFloat32(scratch+i*4,true))};
 }
 function batch(name,records,width){
  if(!Array.isArray(records)||records.length>1000000)throw RangeError('Invalid batch length');
  const n=records.length;if(n===0)return [];
  const inBytes=n*width*4,outBytes=n*28,stBytes=n*4;
  const outOffset=(inBytes+3)&~3,stOffset=outOffset+outBytes;
  const view=reserve(stOffset+stBytes);
  for(let i=0;i<n;i++){
   const rec=records[i];
   if(!Array.isArray(rec)||rec.length!==width||rec.some(x=>typeof x!=='number'))throw TypeError('Invalid record');
   for(let j=0;j<width;j++)view.setFloat32(scratch+(i*width+j)*4,Math.fround(rec[j]),true);
   for(let j=0;j<7;j++)view.setFloat32(scratch+outOffset+(i*7+j)*4,NaN,true);
  }
  const status=e[name](scratch,scratch+outOffset,scratch+stOffset,n);
  if(status!==0)throw Error('WASM batch buffer rejected: '+status);
  return records.map((_,i)=>{
   const st=view.getInt32(scratch+stOffset+i*4,true);
   return st?{status:st}:{status:0,values:Array.from({length:7},(_,j)=>view.getFloat32(scratch+outOffset+(i*7+j)*4,true))};
  });
 }
 return Object.freeze({
  exp:(rho,phi)=>finite(rho,3)&&finite(phi,3)?single('vaektor_se3_exp_into',[...rho,...phi]):{status:2},
  log:(q,t)=>finite(q,4)&&finite(t,3)?single('vaektor_se3_log_into',[...q,...t]):{status:2},
  expBatch:records=>batch('vaektor_se3_exp_batch',records,6),
  logBatch:records=>batch('vaektor_se3_log_batch',records,7)
 });
}
module.exports={createVaektor};
