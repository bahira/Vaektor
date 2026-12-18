/* VAEKTOR 3.7 integration: use the original standalone WASM SE(3) exponential. */
(function(root){'use strict';let wasm=null,mem=null,offset=0,mode='JS';const cache=new Map();
function init(bytes){try{const mod=new WebAssembly.Module(bytes);wasm=new WebAssembly.Instance(mod,{}).exports;offset=Number(wasm.__heap_base.value);offset=(offset+7)&~7;let need=offset+104-wasm.memory.buffer.byteLength;if(need>0)wasm.memory.grow(Math.ceil(need/65536));mem=new Float64Array(wasm.memory.buffer,offset,13);mode='WASM';cache.clear();return true}catch(e){wasm=null;mode='JS';cache.clear();return false}}
function rotateZ(angle){if(cache.has(angle))return cache.get(angle);let c=Math.cos(angle),s=Math.sin(angle);if(wasm){mem.fill(0);mem[5]=angle;let status=wasm.vaektor_se3_exp(offset,offset+48);if(status===0){let w=mem[6],z=mem[9];if(Number.isFinite(w)&&Number.isFinite(z)&&Math.abs(w*w+z*z-1)<1e-5){c=1-2*z*z;s=2*w*z}}}let result=[c,s];if(cache.size>=512)cache.clear();cache.set(angle,result);return result}
const api={init,rotateZ,backend:()=>mode};root.PrimeMath=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
