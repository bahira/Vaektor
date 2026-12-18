'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createVaektorThree}=require('./vaektor_three');
class Vector3{constructor(x=0,y=0,z=0){this.set(x,y,z)}set(x,y,z){Object.assign(this,{x,y,z});return this}copy(v){return this.set(v.x,v.y,v.z)}add(v){return this.set(this.x+v.x,this.y+v.y,this.z+v.z)}applyQuaternion(q){const x=this.x,y=this.y,z=this.z,ix=q.w*x+q.y*z-q.z*y,iy=q.w*y+q.z*x-q.x*z,iz=q.w*z+q.x*y-q.y*x,iw=-q.x*x-q.y*y-q.z*z;return this.set(ix*q.w-iw*q.x-iy*q.z+iz*q.y,iy*q.w-iw*q.y-iz*q.x+ix*q.z,iz*q.w-iw*q.z-ix*q.y+iy*q.x)}}
class Quaternion{constructor(x=0,y=0,z=0,w=1){this.set(x,y,z,w)}set(x,y,z,w){Object.assign(this,{x,y,z,w});return this}multiply(q){return this.mul(this,q)}premultiply(q){return this.mul(q,this)}mul(a,b){const {x:ax,y:ay,z:az,w:aw}=a,{x:bx,y:by,z:bz,w:bw}=b;return this.set(ax*bw+aw*bx+ay*bz-az*by,ay*bw+aw*by+az*bx-ax*bz,az*bw+aw*bz+ax*by-ay*bx,aw*bw-ax*bx-ay*by-az*bz)}}
class Matrix4{compose(p,q,s){this.p={...p};this.q={...q};this.s={...s};return this}}
(async()=>{
 const vk=await createVaektorThree({Vector3,Quaternion,Matrix4},fs.readFileSync(__dirname+'/vaektor-v1.0.wasm'));
 const v=(x,y,z)=>new Vector3(x,y,z),z=v(0,0,0);
 let writes=0;const mesh={count:5,instanceMatrix:{needsUpdate:false},setMatrixAt(){writes++}};
 assert.throws(()=>vk.setInstances(mesh,[{rho:v(1,2,3),phi:z},{rho:z,phi:z,scale:v(NaN,1,1)}]),TypeError);
 assert.equal(writes,0);assert.equal(mesh.instanceMatrix.needsUpdate,false);
 const res=vk.setInstances(mesh,[{rho:v(1,2,3),phi:z},{rho:v(4,5,6),phi:z,scale:v(2,2,2)}]);assert.equal(res.written,2);assert.equal(writes,2);
 assert.throws(()=>vk.setInstances(mesh,[{rho:z,phi:z}],{offset:5}),RangeError);
 const obj={position:z,quaternion:new Quaternion(),updateMatrix(){}};
 assert.equal(vk.applyTwist(obj,v(1,2,3),z).status,0);
 console.log('PASS v1.3 preflight: invalid scale causes zero writes; valid batch writes; bounds and transform OK');
})().catch(e=>{console.error(e);process.exitCode=1});
