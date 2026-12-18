'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {createVaektorThree}=require('./vaektor_three');
class Vector3{constructor(x=0,y=0,z=0){this.set(x,y,z)}set(x,y,z){Object.assign(this,{x,y,z});return this}copy(v){return this.set(v.x,v.y,v.z)}add(v){return this.set(this.x+v.x,this.y+v.y,this.z+v.z)}applyQuaternion(q){const x=this.x,y=this.y,z=this.z;const ix=q.w*x+q.y*z-q.z*y,iy=q.w*y+q.z*x-q.x*z,iz=q.w*z+q.x*y-q.y*x,iw=-q.x*x-q.y*y-q.z*z;return this.set(ix*q.w+iw*-q.x+iy*-q.z-iz*-q.y,iy*q.w+iw*-q.y+iz*-q.x-ix*-q.z,iz*q.w+iw*-q.z+ix*-q.y-iy*-q.x)}}
class Quaternion{constructor(x=0,y=0,z=0,w=1){this.set(x,y,z,w)}set(x,y,z,w){Object.assign(this,{x,y,z,w});return this}multiply(q){return this.multiplyQuaternions(this,q)}premultiply(q){return this.multiplyQuaternions(q,this)}multiplyQuaternions(a,b){const {x:ax,y:ay,z:az,w:aw}=a,{x:bx,y:by,z:bz,w:bw}=b;return this.set(ax*bw+aw*bx+ay*bz-az*by,ay*bw+aw*by+az*bx-ax*bz,az*bw+aw*bz+ax*by-ay*bx,aw*bw-ax*bx-ay*by-az*bz)}}
class Matrix4{compose(p,q,s){this.p={...p};this.q={...q};this.s={...s};return this}}
(async()=>{
 const vk=await createVaektorThree({Vector3,Quaternion,Matrix4},fs.readFileSync(__dirname+'/vaektor-v1.0.wasm'));
 const v=(x,y,z)=>new Vector3(x,y,z),p=v(1,2,3),zero=v(0,0,0);
 const result=vk.exp(p,zero);assert.equal(result.status,0);assert.deepEqual([result.translation.x,result.translation.y,result.translation.z],[1,2,3]);
 const inverse=vk.log(result.quaternion,result.translation);assert.equal(inverse.status,0);assert.deepEqual([inverse.rho.x,inverse.rho.y,inverse.rho.z],[1,2,3]);
 const obj={position:v(0,0,0),quaternion:new Quaternion(),updateMatrix(){this.updated=true}};
 assert.equal(vk.applyTwist(obj,p,zero).status,0);assert.deepEqual([obj.position.x,obj.position.y,obj.position.z],[1,2,3]);assert.equal(obj.updated,true);
 const mesh={count:3,instanceMatrix:{needsUpdate:false},setMatrixAt(i,m){this.matrices??={};this.matrices[i]={...m.p}}};
 const batch=vk.setInstances(mesh,[{rho:p,phi:zero},{rho:v(4,5,6),phi:zero}]);assert.equal(batch.written,2);assert.equal(mesh.instanceMatrix.needsUpdate,true);assert.deepEqual(mesh.matrices[1],{x:4,y:5,z:6});
 assert.throws(()=>vk.setInstances(mesh,[{rho:p,phi:zero}],{offset:3}),RangeError);
 assert.throws(()=>vk.exp(v(Infinity,0,0),zero),TypeError);
 console.log("PASS Three adapter: exp/log, object transform, instanced batch, invalid inputs");
})().catch(e=>{console.error(e);process.exitCode=1});
