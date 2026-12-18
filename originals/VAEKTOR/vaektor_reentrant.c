/* Standalone WASM32 + native float32 SO(3) kernel; no libc dependency.
   Inputs/outputs use scalar ABI; status 0=OK, 1=domain, 2=nonfinite, 3=nonunit. */
#define FMA(a,b,c) ((a)*(b)+(c))
#define MIN(a,b) ((a)<(b)?(a):(b))
#define MAX(a,b) ((a)>(b)?(a):(b))
#define PI 3.1415927410125732421875f
static int finite(float v){return __builtin_isfinite(v);}
__attribute__((visibility("default"))) int vaektor_exp3_into(float x,float y,float z,float *outbuf){
 if(!outbuf)return 4;
 if(!finite(x)||!finite(y)||!finite(z))return 2;
 double d=(double)x*x+(double)y*y+(double)z*z;
 if(d>(double)PI*PI)return 1;
 float s=FMA(x,x,FMA(y,y,z*z));
 s=MIN(s,9.869604401089358f);
 float s2=s*s,s4=s2*s2;
 float w=FMA(FMA(-2.54405053e-10f,s,9.67192761e-8f),s4,FMA(FMA(-2.17005636e-5f,s,.00260416465f),s2,FMA(-.125f,s,1.f)));
 float k=FMA(5.08821518e-9f,s4,FMA(FMA(-1.54758175e-6f,s,.000260407833f),s2,FMA(-.0208333228f,s,.5f)));
 outbuf[0]=w;outbuf[1]=k*x;outbuf[2]=k*y;outbuf[3]=k*z;return 0;
}
__attribute__((visibility("default"))) int vaektor_log4_into(float w,float x,float y,float z,float *outbuf){
 if(!outbuf)return 4;
 if(!finite(w)||!finite(x)||!finite(y)||!finite(z))return 2;
 double d=(double)w*w+(double)x*x+(double)y*y+(double)z*z;
 if(__builtin_fabs(d-1.)>1e-5)return 3;
 float u=MIN(1.f,MAX(0.f,1.f-__builtin_fabsf(w))),u2=u*u,u4=u2*u2;
 float a=FMA(.267221570f,u,.666648388f),b=FMA(.0790528208f,u,.108558923f),c=FMA(.124410942f,u,-.0525327735f),dd=FMA(.0355573930f,u,-.0873248056f);
 float phi=FMA(FMA(FMA(dd,u2,c),u4,FMA(b,u2,a)),u,2.f);
 float k=__builtin_copysignf(phi,w);
 outbuf[0]=k*x;outbuf[1]=k*y;outbuf[2]=k*z;outbuf[3]=0.f;return 0;
}

/* SE(3) pose output: quaternion wxyz at 0..3, translation xyz at 4..6.
   Inputs are (rho xyz, phi xyz). Errors leave output buffer unchanged. */
static float crossx(float ax,float ay,float az,float bx,float by,float bz){(void)ax;(void)bx;return ay*bz-az*by;}
static void jac(float px,float py,float pz,float vx,float vy,float vz,int inverse,float *out){
 float s=px*px+py*py+pz*pz,s2=s*s,s4=s2*s2;
 float a,b;
 if(inverse){a=-.5f;b=((3.55093802e-11f*s2+1.69063430e-10f*s+2.35220021e-8f)*s4+(8.17067644e-7f*s+3.30852599e-5f)*s2+(.00138887845f*s+.0833333358f));}
 else {a=(-1.77325099e-9f*s+2.72173054e-7f)*s4+(-2.47844164e-5f*s+.00138884946f)*s2-.0416666344f*s+.5f;
 b=(-1.39438697e-10f*s+2.48226488e-8f)*s4+(-2.75457137e-6f*s+.000198410038f)*s2-.00833333097f*s+.166666672f;}
 float cx=crossx(px,py,pz,vx,vy,vz),cy=crossx(py,pz,px,vy,vz,vx),cz=crossx(pz,px,py,vz,vx,vy);
 float dx=crossx(px,py,pz,cx,cy,cz),dy=crossx(py,pz,px,cy,cz,cx),dz=crossx(pz,px,py,cz,cx,cy);
 out[0]=vx+a*cx+b*dx;out[1]=vy+a*cy+b*dy;out[2]=vz+a*cz+b*dz;
}
static int se3_exp_impl(float rx,float ry,float rz,float px,float py,float pz,float *outbuf){
 if(!finite(rx)||!finite(ry)||!finite(rz))return 2;
 int st=vaektor_exp3_into(px,py,pz,outbuf);if(st)return st;
 float t[3];jac(px,py,pz,rx,ry,rz,0,t);
 if(!finite(t[0])||!finite(t[1])||!finite(t[2]))return 1;
 outbuf[4]=t[0];outbuf[5]=t[1];outbuf[6]=t[2];return 0;
}
static int se3_log_impl(float w,float x,float y,float z,float tx,float ty,float tz,float *outbuf){
 if(!finite(tx)||!finite(ty)||!finite(tz))return 2;
 int st=vaektor_log4_into(w,x,y,z,outbuf);if(st)return st;
 float px=outbuf[0],py=outbuf[1],pz=outbuf[2];
 double n2=(double)px*px+(double)py*py+(double)pz*pz;
 if(n2>(double)PI*PI){
   if(n2>((double)PI+.0001)*((double)PI+.0001))return 1;
   float f=(float)((double)PI/__builtin_sqrt(n2));px*=f;py*=f;pz*=f;
   /* Move one ulp toward zero if float rounding still exceeds the ball. */
   for(int k=0;k<8 && (double)px*px+(double)py*py+(double)pz*pz>(double)PI*PI;k++){
     px*=0.99999988f;py*=0.99999988f;pz*=0.99999988f;
   }
 }
 float t[3];jac(px,py,pz,tx,ty,tz,1,t);
 if(!finite(t[0])||!finite(t[1])||!finite(t[2]))return 1;
 outbuf[0]=t[0];outbuf[1]=t[1];outbuf[2]=t[2];outbuf[3]=px;outbuf[4]=py;outbuf[5]=pz;outbuf[6]=0;return 0;
}

/* Independent caller-owned outputs; no global mutable state. Commit only on success.
   4=NULL output. JS must pass a valid in-bounds pointer from WASM memory. */
__attribute__((visibility("default"))) int vaektor_se3_exp_into(float rx,float ry,float rz,float px,float py,float pz,float *out){
 if(!out)return 4;
 float tmp[7];int st=se3_exp_impl(rx,ry,rz,px,py,pz,tmp);
 if(st)return st;
 for(int i=0;i<7;i++)out[i]=tmp[i];
 return 0;
}
__attribute__((visibility("default"))) int vaektor_se3_log_into(float w,float x,float y,float z,float tx,float ty,float tz,float *out){
 if(!out)return 4;
 float tmp[7];int st=se3_log_impl(w,x,y,z,tx,ty,tz,tmp);
 if(st)return st;
 for(int i=0;i<7;i++)out[i]=tmp[i];
 return 0;
}
