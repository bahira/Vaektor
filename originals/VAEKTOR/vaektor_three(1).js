'use strict';
/** VÆKTOR Three.js adapter. No hard dependency: pass the THREE namespace. */
const {createVaektor}=require('./vaektor_safe');
function requireVector(v,name){if(!v||![v.x,v.y,v.z].every(Number.isFinite))throw new TypeError(name+' must be a finite Vector3-like object');}
function requireQuaternion(q){if(!q||![q.x,q.y,q.z,q.w].every(Number.isFinite))throw new TypeError('rotation must be a finite Quaternion-like object');}
function createAdapter(THREE,engine){
 if(!THREE||typeof THREE.Vector3!=='function'||typeof THREE.Quaternion!=='function'||typeof THREE.Matrix4!=='function')throw new TypeError('THREE namespace required');
 if(!engine||typeof engine.exp!=='function'||typeof engine.expBatch!=='function')throw new TypeError('VÆKTOR engine required');
 function exp(rho,phi){requireVector(rho,'rho');requireVector(phi,'phi');const r=engine.exp([rho.x,rho.y,rho.z],[phi.x,phi.y,phi.z]);if(r.status)return {status:r.status};const v=r.values;return {status:0,quaternion:new THREE.Quaternion(v[1],v[2],v[3],v[0]),translation:new THREE.Vector3(v[4],v[5],v[6])};}
 function log(quaternion,translation){requireQuaternion(quaternion);requireVector(translation,'translation');const r=engine.log([quaternion.w,quaternion.x,quaternion.y,quaternion.z],[translation.x,translation.y,translation.z]);if(r.status)return {status:r.status};return {status:0,rho:new THREE.Vector3(...r.values.slice(0,3)),phi:new THREE.Vector3(...r.values.slice(3,6))};}
 function applyTwist(object,rho,phi,{space='local'}={}){
  if(!object||!object.position||!object.quaternion)throw new TypeError('Object3D-like object required');
  if(space!=='local'&&space!=='world')throw new RangeError('space must be local or world');
  const result=exp(rho,phi);if(result.status)return result;
  // Group law: local T_new=T_old*T_delta; world T_new=T_delta*T_old.
  const p=result.translation,q=result.quaternion;
  if(space==='local'){p.applyQuaternion(object.quaternion);object.position.add(p);object.quaternion.multiply(q);}
  else{object.position.applyQuaternion(q).add(p);object.quaternion.premultiply(q);}
  if(typeof object.updateMatrix==='function')object.updateMatrix();
  return {status:0};
 }
 function setInstances(mesh,records,{offset=0,updateBounds=false}={}){
  if(!mesh||typeof mesh.setMatrixAt!=='function'||!mesh.instanceMatrix)throw new TypeError('InstancedMesh required');
  if(!Array.isArray(records)||!Number.isSafeInteger(offset)||offset<0||offset+records.length>mesh.count)throw new RangeError('Invalid instance range');
  const packed=records.map((r,i)=>{if(!r||!r.rho||!r.phi)throw new TypeError('Invalid record '+i);requireVector(r.rho,'rho');requireVector(r.phi,'phi');if(r.scale!==undefined)requireVector(r.scale,'scale');return [r.rho.x,r.rho.y,r.rho.z,r.phi.x,r.phi.y,r.phi.z];});
  const result=engine.expBatch(packed),matrix=new THREE.Matrix4(),position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3(1,1,1);
  let written=0;const failures=[];
  for(let i=0;i<result.length;i++){
   const r=result[i];if(r.status){failures.push({index:offset+i,status:r.status});continue;}
   const v=r.values;position.set(v[4],v[5],v[6]);rotation.set(v[1],v[2],v[3],v[0]);
   const s=records[i].scale;if(s)scale.copy(s);else scale.set(1,1,1);
   matrix.compose(position,rotation,scale);mesh.setMatrixAt(offset+i,matrix);written++;
  }
  if(written){mesh.instanceMatrix.needsUpdate=true;if(updateBounds){mesh.computeBoundingBox?.();mesh.computeBoundingSphere?.();}}
  return {written,failures};
 }
 return Object.freeze({exp,log,applyTwist,setInstances});
}
async function createVaektorThree(THREE,wasmBytes){return createAdapter(THREE,await createVaektor(wasmBytes));}
module.exports={createAdapter,createVaektorThree};
