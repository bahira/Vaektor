#include "spear_lie32.h"
#include <stdio.h>
#include <stdint.h>
#include <math.h>
#include <stdlib.h>
static uint32_t seed=0xBADC0DEu;
static uint32_t rnd(void){seed^=seed<<13;seed^=seed>>17;seed^=seed<<5;return seed;}
static double uniform(void){return (rnd()+0.5)/4294967296.0;}
static double distq(spear_quat a,spear_quat b){double d1=(double)(a.w-b.w)*(a.w-b.w)+(double)(a.x-b.x)*(a.x-b.x)+(double)(a.y-b.y)*(a.y-b.y)+(double)(a.z-b.z)*(a.z-b.z);double d2=(double)(a.w+b.w)*(a.w+b.w)+(double)(a.x+b.x)*(a.x+b.x)+(double)(a.y+b.y)*(a.y+b.y)+(double)(a.z+b.z)*(a.z+b.z);return sqrt(fmin(d1,d2));}
int main(void){const int N=100000;double max_exp=0,max_log=0,max_round=0,max_norm=0;int rejects=0,failed=0;for(int i=0;i<N;i++){double z=2*uniform()-1,a=6.283185307179586*uniform(),r=sqrt(fmax(0,1-z*z));double theta=(i%4==0)?(3.14159265358979323846-(1e-7+1e-3*uniform())):(i%4==1?1e-7*uniform():3.14159265358979323846*uniform());spear_vec3 p={(float)(theta*r*cos(a)),(float)(theta*r*sin(a)),(float)(theta*z)};spear_quat q,qr,back; spear_vec3 l,lr;if(spear_exp(p,&q)!=SPEAR_OK||spear_exp_reference(p,&qr)!=SPEAR_OK){rejects++;continue;}if(spear_log(q,&l)!=SPEAR_OK||spear_log_reference(qr,&lr)!=SPEAR_OK){failed++;continue;}if(spear_exp(l,&back)!=SPEAR_OK){failed++;continue;}double en=distq(q,qr),rn=distq(back,q),ln=hypot(hypot((double)l.x-lr.x,(double)l.y-lr.y),(double)l.z-lr.z);double norm=fabs(sqrt((double)q.w*q.w+(double)q.x*q.x+(double)q.y*q.y+(double)q.z*q.z)-1);if(en>max_exp)max_exp=en;if(rn>max_round)max_round=rn;if(ln>max_log)max_log=ln;if(norm>max_norm)max_norm=norm;}
printf("N=%d rejects=%d failed=%d max_exp_quat=%.9g max_log_vector=%.9g max_round_quat=%.9g max_norm=%.9g\n",N,rejects,failed,max_exp,max_log,max_round,max_norm);return failed?1:0;}
