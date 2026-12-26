'use strict';
// Float64 SE(3) kernels. Quaternion layout w,x,y,z,tx,ty,tz.
function expInto(input, i, output, o) {
 const rx=input[i],ry=input[i+1],rz=input[i+2],x=input[i+3],y=input[i+4],z=input[i+5];
 const theta=Math.hypot(Math.hypot(x,y),z),s=theta*theta;
 let B,C,k,ch;
 if(theta<1e-4){
   B=0.5-s/24+s*s/720;
   C=1/6-s/120+s*s/5040;
   k=0.5-s/48+s*s/3840;
   ch=1-0.125*s;
 }else{
   const half=0.5*theta,sh=Math.sin(half);
   ch=Math.cos(half);
   B=(2*sh*sh)/s;
   C=(theta-2*sh*ch)/(s*theta);
   k=sh/theta;
 }
 const ax=y*rz-z*ry,ay=z*rx-x*rz,az=x*ry-y*rx;
 const bx=y*az-z*ay,by=z*ax-x*az,bz=x*ay-y*ax;
 output[o]=ch;output[o+1]=x*k;output[o+2]=y*k;output[o+3]=z*k;
 output[o+4]=rx+B*ax+C*bx;output[o+5]=ry+B*ay+C*by;output[o+6]=rz+B*az+C*bz;
}
function logInto(input,i,output,o) {
 const magnitude=Math.max(Math.abs(input[i]),Math.abs(input[i+1]),Math.abs(input[i+2]),Math.abs(input[i+3]));
 if(!(magnitude>0))throw RangeError('zero quaternion');
 let w=input[i]/magnitude,x=input[i+1]/magnitude,y=input[i+2]/magnitude,z=input[i+3]/magnitude;
 const norm=Math.hypot(w,x,y,z);
 w/=norm;x/=norm;y/=norm;z/=norm;
 // Resolve the exact half-turn ambiguity by the first nonzero vector component.
 if(w<0 || (w===0 && (x<0 || (x===0 && (y<0 || (y===0 && z<0)))))){w=-w;x=-x;y=-y;z=-z;}
 const v=Math.hypot(Math.hypot(x,y),z),theta=2*Math.atan2(v,w),s=theta*theta;
 const f=v<1e-8?2:theta/v,px=x*f,py=y*f,pz=z*f;
 const D=theta<1e-2?1/12+s/720+s*s/30240:(1-0.5*f*w)/s;
 const tx=input[i+4],ty=input[i+5],tz=input[i+6];
 const ax=py*tz-pz*ty,ay=pz*tx-px*tz,az=px*ty-py*tx;
 const bx=py*az-pz*ay,by=pz*ax-px*az,bz=px*ay-py*ax;
 output[o]=tx-0.5*ax+D*bx;output[o+1]=ty-0.5*ay+D*by;output[o+2]=tz-0.5*az+D*bz;
 output[o+3]=px;output[o+4]=py;output[o+5]=pz;
}
function mul3(a,b){const c=new Array(9);for(let i=0;i<3;i++)for(let j=0;j<3;j++){let s=0;for(let k=0;k<3;k++)s+=a[3*i+k]*b[3*k+j];c[3*i+j]=s;}return c;}
function jacBlocks(p0,p1,p2,r0,r1,r2) {
  const theta=Math.hypot(Math.hypot(p0,p1),p2),s=theta*theta;
  let B,c,e,d,f,g;
  if(theta<0.1){
    const s2=s*s,s3=s2*s,s4=s2*s2;
    B=0.5-s/24+s2/720-s3/40320+s4/3628800;
    c=1/6-s/120+s2/5040-s3/362880+s4/39916800;
    e=1/24-s/720+s2/40320-s3/3628800+s4/479001600;
    d=1/24-s/360+s2/13440-s3/907200+s4/95800320;
    f=1/120-s/2520+s2/120960-s3/9979200+s4/1245404160;
    g=1/720-s/20160+s2/1209600-s3/119750400+s4/17435658240;
  } else {
    const half=0.5*theta,sh=Math.sin(half),ch=Math.cos(half);
    const cs=1-2*sh*sh,sn=2*sh*ch;
    B=(2*sh*sh)/s;
    c=(theta-sn)/(s*theta);
    e=(s/2-2*sh*sh)/(s*s);
    d=(2*sh*sh-0.5*theta*sn)/(s*s);
    f=(theta*cs+2*theta-3*sn)/(2*s*s*theta);
    g=(s+theta*sn-8*sh*sh)/(2*s*s*s);
  }
  const A=[0,-p2,p1,p2,0,-p0,-p1,p0,0],C=[0,-r2,r1,r2,0,-r0,-r1,r0,0];
  const dot=p0*r0+p1*r1+p2*r2;
  const wx=-s*r0-dot*p0,wy=-s*r1-dot*p1,wz=-s*r2-dot*p2;
  const H=[0,-wz,wy,wz,0,-wx,-wy,wx,0],p=[p0,p1,p2],r=[r0,r1,r2];
  const inv=0.5-g*s*s,eQ=e-g*s,J3=new Array(9),Q=new Array(9);
  for(let i=0;i<3;i++)for(let j=0;j<3;j++){
    const o=3*i+j,di=i===j?1:0,pp=p[i]*p[j],pr=p[i]*r[j]+r[i]*p[j];
    J3[o]=di+B*A[o]+c*(pp-s*di);
    Q[o]=inv*C[o]+c*(pr-2*dot*di)+eQ*H[o]-d*dot*A[o]-2*f*dot*(pp-s*di);
  }
  return {J3,Q,theta,s};
}
function jacobianInto(input,i,output,o){
  const {J3,Q}=jacBlocks(input[i+3],input[i+4],input[i+5],input[i],input[i+1],input[i+2]);
  for(let r=0;r<3;r++)for(let c=0;c<3;c++){
    output[o+r*6+c]=J3[3*r+c];output[o+r*6+3+c]=Q[3*r+c];
    output[o+(r+3)*6+c]=0;output[o+(r+3)*6+3+c]=J3[3*r+c];
  }
}
function jacobianInvInto(input,i,output,o){
  const {Q,theta,s}=jacBlocks(input[i+3],input[i+4],input[i+5],input[i],input[i+1],input[i+2]);
  const p=[input[i+3],input[i+4],input[i+5]],A=[0,-p[2],p[1],p[2],0,-p[0],-p[1],p[0],0];
  let D;
  if(theta<0.1){
    D=1/12+s/720+s*s/30240+s*s*s/1209600+s*s*s*s/47900160;
  }else{
    const half=0.5*theta,sh=Math.sin(half),ch=Math.cos(half);
    if(Math.abs(sh)<1e-12)throw RangeError('Jacobian is singular at 2*pi*k');
    D=(1-(half*ch)/sh)/s;
  }
  const Ji=new Array(9);
  for(let a=0;a<3;a++)for(let b=0;b<3;b++){const di=a===b?1:0;Ji[3*a+b]=di-0.5*A[3*a+b]+D*(p[a]*p[b]-s*di);}
  const T=mul3(mul3(Ji,Q),Ji);
  for(let r=0;r<3;r++)for(let c=0;c<3;c++){
    output[o+r*6+c]=Ji[3*r+c];output[o+r*6+3+c]=-T[3*r+c];
    output[o+(r+3)*6+c]=0;output[o+(r+3)*6+3+c]=Ji[3*r+c];
  }
}
module.exports={expInto,logInto,jacobianInto,jacobianInvInto};
