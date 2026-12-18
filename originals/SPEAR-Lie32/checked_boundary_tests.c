#include <assert.h>
#include <math.h>
#include <stdio.h>
#include "spear_lie32_checked_ops.h"
int main(void){
 const float pi=SPEAR_LIE32_PI;
 const float lower=nextafterf(pi,0.f),upper=nextafterf(pi,INFINITY);
 spear_lie32_quat q={7,8,9,10};
 spear_lie32_vec3 v={1,2,3};
 assert(spear_lie32_exp_checked((spear_lie32_vec3){0,0,0},&q)==SPEAR_LIE32_OK);
 assert(q.w==1&&q.x==0&&q.y==0&&q.z==0);
 assert(spear_lie32_exp_checked((spear_lie32_vec3){lower,0,0},&q)==SPEAR_LIE32_OK);
 assert(spear_lie32_exp_checked((spear_lie32_vec3){upper,0,0},&q)==SPEAR_LIE32_OUT_OF_DOMAIN);
 assert(spear_lie32_exp_checked((spear_lie32_vec3){NAN,0,0},&q)==SPEAR_LIE32_NONFINITE);
 assert(spear_lie32_exp_checked((spear_lie32_vec3){INFINITY,0,0},&q)==SPEAR_LIE32_NONFINITE);
 assert(spear_lie32_exp_checked((spear_lie32_vec3){0,0,0},NULL)==SPEAR_LIE32_OUT_OF_DOMAIN);
 assert(spear_lie32_log_checked((spear_lie32_quat){1,0,0,0},&v)==SPEAR_LIE32_OK);
 assert(v.x==0&&v.y==0&&v.z==0);
 assert(spear_lie32_log_checked((spear_lie32_quat){2,0,0,0},&v)==SPEAR_LIE32_NONUNIT);
 assert(spear_lie32_log_checked((spear_lie32_quat){NAN,0,0,0},&v)==SPEAR_LIE32_NONFINITE);
 assert(spear_lie32_log_checked((spear_lie32_quat){1,0,0,0},NULL)==SPEAR_LIE32_OUT_OF_DOMAIN);
 double maxnorm=0,maxgeo=0;
 for(int i=0;i<100000;i++){
  double theta=3.141592653589793*(i+.5)/100000.0;
  spear_lie32_vec3 p={(float)(theta*.2672612419),(float)(theta*.5345224838),(float)(theta*.8017837257)};
  if(spear_lie32_exp_checked(p,&q)!=SPEAR_LIE32_OK)continue;
  double n=sqrt((double)q.w*q.w+(double)q.x*q.x+(double)q.y*q.y+(double)q.z*q.z);
  if(fabs(n-1)>maxnorm)maxnorm=fabs(n-1);
  assert(spear_lie32_log_checked(q,&v)==SPEAR_LIE32_OK);
  double e=sqrt(pow(v.x-p.x,2)+pow(v.y-p.y,2)+pow(v.z-p.z,2));
  if(e>maxgeo)maxgeo=e;
 }
 assert(maxnorm<1e-7 && maxgeo<1e-6);
 printf("BOUNDARY PASS: lower=%.9g upper=%.9g max_norm=%.9g max_roundtrip=%.9g\n",lower,upper,maxnorm,maxgeo);
}
