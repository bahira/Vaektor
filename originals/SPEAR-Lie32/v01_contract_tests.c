#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#include "spear_lie32_checked_v01.h"
static double geodesic(spear_lie32_quat a,spear_lie32_quat b){
 double d=(double)a.w*b.w+(double)a.x*b.x+(double)a.y*b.y+(double)a.z*b.z;
 double na=sqrt((double)a.w*a.w+(double)a.x*a.x+(double)a.y*a.y+(double)a.z*a.z);
 double nb=sqrt((double)b.w*b.w+(double)b.x*b.x+(double)b.y*b.y+(double)b.z*b.z);
 d=fabs(d/(na*nb)); if(d>1)d=1;
 return 2*acos(d);
}
int main(void){
 spear_lie32_quat sentinel={9,8,7,6},q=sentinel;
 spear_lie32_vec3 v={5,4,3},vs=v;
 assert(spear_v01_exp((spear_lie32_vec3){0,0,0},NULL)==SPEAR_V01_NULL_OUTPUT);
 assert(spear_v01_log((spear_lie32_quat){1,0,0,0},NULL)==SPEAR_V01_NULL_OUTPUT);
 assert(spear_v01_exp((spear_lie32_vec3){NAN,0,0},&q)==SPEAR_V01_NONFINITE);
 assert(memcmp(&q,&sentinel,sizeof q)==0);
 assert(spear_v01_exp((spear_lie32_vec3){4,0,0},&q)==SPEAR_V01_OUT_OF_DOMAIN);
 assert(memcmp(&q,&sentinel,sizeof q)==0);
 assert(spear_v01_log((spear_lie32_quat){2,0,0,0},&v)==SPEAR_V01_NONUNIT);
 assert(memcmp(&v,&vs,sizeof v)==0);
 assert(spear_v01_log((spear_lie32_quat){INFINITY,0,0,0},&v)==SPEAR_V01_NONFINITE);
 assert(memcmp(&v,&vs,sizeof v)==0);
 assert(strcmp(spear_v01_status_string(SPEAR_V01_NULL_OUTPUT),"NULL_OUTPUT")==0);
 double maxgeo=0,maxround=0;
 int tested=0;
 const double pi=3.14159265358979323846;
 for(int i=0;i<100000;i++){
  double theta=pi*(1.-pow(10.,-1.-8.*(i+.5)/100000.));
  spear_lie32_vec3 p={(float)(theta*.2672612419124244),(float)(theta*.5345224838248488),(float)(theta*.8017837257372732)};
  if(spear_v01_exp(p,&q)!=SPEAR_V01_OK)continue;
  spear_lie32_vec3 r;
  assert(spear_v01_log(q,&r)==SPEAR_V01_OK);
  spear_lie32_quat back;
  assert(spear_v01_exp(r,&back)==SPEAR_V01_OK);
  double geo=geodesic(q,back);
  if(geo>maxgeo)maxgeo=geo;
  double e=sqrt(pow((double)r.x-p.x,2)+pow((double)r.y-p.y,2)+pow((double)r.z-p.z,2));
  if(e>maxround)maxround=e;
  spear_lie32_quat neg={-q.w,-q.x,-q.y,-q.z};
  assert(geodesic(q,neg)<1e-7);
  tested++;
 }
 assert(tested>90000);
 assert(maxgeo<2e-6 && maxround<1e-6);
 printf("V01 CONTRACT PASS tested=%d max_geodesic=%.9g max_roundtrip=%.9g\n",tested,maxgeo,maxround);
 return 0;
}
