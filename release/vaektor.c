#include "vaektor.h"
#include <math.h>
#include <stddef.h>
static void cross(const double a[3], const double b[3], double o[3]) {o[0]=a[1]*b[2]-a[2]*b[1];o[1]=a[2]*b[0]-a[0]*b[2];o[2]=a[0]*b[1]-a[1]*b[0];}
static int finite_n(const double *x, int n){for(int i=0;i<n;i++)if(!isfinite(x[i]))return 0;return 1;}
int vaektor_se3_exp(const double in[6], double out[7]){
 if(!in||!out||!finite_n(in,6))return -1;
 const double *rho=in,*p=in+3,th=hypot(hypot(p[0],p[1]),p[2]),s=th*th;
 const double B=th<1e-4?0.5-s/24+s*s/720:(1-cos(th))/s;
 const double C=th<1e-4?1./6-s/120+s*s/5040:(th-sin(th))/(s*th);
 const double k=th<1e-4?0.5-s/48+s*s/3840:sin(th/2)/th;
 double a[3],b[3],tmp[7];cross(p,rho,a);cross(p,a,b);
 tmp[0]=cos(th/2);for(int i=0;i<3;i++){tmp[i+1]=p[i]*k;tmp[i+4]=rho[i]+B*a[i]+C*b[i];}
 if(!finite_n(tmp,7))return -2;
 for(int i=0;i<7;i++)out[i]=tmp[i];
 return 0;
}
int vaektor_se3_log(const double in[7],double out[6]){
 if(!in||!out||!finite_n(in,7))return -1;
 double n=hypot(hypot(in[0],in[1]),hypot(in[2],in[3]));if(!(n>0))return -2;
 double w=in[0]/n,q[3]={in[1]/n,in[2]/n,in[3]/n};if(w<0){w=-w;for(int i=0;i<3;i++)q[i]=-q[i];}
 double v=hypot(hypot(q[0],q[1]),q[2]),th=2*atan2(v,w),s=th*th;
 double scale=v<1e-8?2:th/v,p[3],a[3],b[3],tmp[6];for(int i=0;i<3;i++)p[i]=q[i]*scale;
 double D=th<1e-2?1./12+s/720+s*s/30240:(1-th*sin(th)/(2*(1-cos(th))))/s;
 cross(p,in+4,a);cross(p,a,b);for(int i=0;i<3;i++){tmp[i]=in[i+4]-0.5*a[i]+D*b[i];tmp[i+3]=p[i];}
 if(!finite_n(tmp,6))return -2;
 for(int i=0;i<6;i++)out[i]=tmp[i];
 return 0;
}
int vaektor_se3_exp_batch(const double *a,double *b,unsigned long n){if(!a||!b)return -1;for(unsigned long i=0;i<n;i++){int r=vaektor_se3_exp(a+6*i,b+7*i);if(r)return r;}return 0;}
int vaektor_se3_log_batch(const double *a,double *b,unsigned long n){if(!a||!b)return -1;for(unsigned long i=0;i<n;i++){int r=vaektor_se3_log(a+7*i,b+6*i);if(r)return r;}return 0;}
