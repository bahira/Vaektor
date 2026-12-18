'use strict';
// Float64 SE(3) kernels. Quaternion layout w,x,y,z,tx,ty,tz.
function expInto(input, i, output, o) {
 const rx=input[i],ry=input[i+1],rz=input[i+2],x=input[i+3],y=input[i+4],z=input[i+5];
 const theta=Math.hypot(Math.hypot(x,y),z),s=theta*theta;
 const B=theta<1e-4?0.5-s/24+s*s/720:(1-Math.cos(theta))/s;
 const C=theta<1e-4?1/6-s/120+s*s/5040:(theta-Math.sin(theta))/(s*theta);
 const k=theta<1e-4?0.5-s/48+s*s/3840:Math.sin(theta/2)/theta;
 const ax=y*rz-z*ry,ay=z*rx-x*rz,az=x*ry-y*rx;
 const bx=y*az-z*ay,by=z*ax-x*az,bz=x*ay-y*ax;
 output[o]=Math.cos(theta/2);output[o+1]=x*k;output[o+2]=y*k;output[o+3]=z*k;
 output[o+4]=rx+B*ax+C*bx;output[o+5]=ry+B*ay+C*by;output[o+6]=rz+B*az+C*bz;
}
function logInto(input,i,output,o) {
 const magnitude=Math.max(Math.abs(input[i]),Math.abs(input[i+1]),Math.abs(input[i+2]),Math.abs(input[i+3]));
 if(!(magnitude>0))throw RangeError('zero quaternion');
 let w=input[i]/magnitude,x=input[i+1]/magnitude,y=input[i+2]/magnitude,z=input[i+3]/magnitude;
 const norm=Math.hypot(w,x,y,z);
 w/=norm;x/=norm;y/=norm;z/=norm;
 // Resolve the exact half-turn ambiguity by the first nonzero vector component.
 if(w<0 || (w===0 && (x || y || z)<0)){w=-w;x=-x;y=-y;z=-z;}
 const v=Math.hypot(Math.hypot(x,y),z),theta=2*Math.atan2(v,w),s=theta*theta;
 const f=v<1e-8?2:theta/v,px=x*f,py=y*f,pz=z*f;
 const D=theta<1e-2?1/12+s/720+s*s/30240:(1-theta*Math.sin(theta)/(2*(1-Math.cos(theta))))/s;
 const tx=input[i+4],ty=input[i+5],tz=input[i+6];
 const ax=py*tz-pz*ty,ay=pz*tx-px*tz,az=px*ty-py*tx;
 const bx=py*az-pz*ay,by=pz*ax-px*az,bz=px*ay-py*ax;
 output[o]=tx-0.5*ax+D*bx;output[o+1]=ty-0.5*ay+D*by;output[o+2]=tz-0.5*az+D*bz;
 output[o+3]=px;output[o+4]=py;output[o+5]=pz;
}
module.exports={expInto,logInto};
