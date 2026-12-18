#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <stdint.h>
#include "spear_lie32.h"
static uint32_t rng=0x12345678u;
static float rnd(void){rng^=rng<<13;rng^=rng>>17;rng^=rng<<5;return (rng>>8)*(1.f/16777216.f);}
int main(void){
  spear_quat q={42,43,44,45};spear_vec3 p={0};
  assert(spear_exp(p,&q)==SPEAR_OK);
  assert(q.w==1.f && q.x==0.f && q.y==0.f && q.z==0.f);
  assert(spear_log(q,&p)==SPEAR_OK);
  assert(p.x==0 && p.y==0 && p.z==0);
  assert(spear_exp((spear_vec3){NAN,0,0},&q)==SPEAR_NONFINITE && q.w==1.f);
  assert(spear_exp((spear_vec3){4,0,0},&q)==SPEAR_OUT_OF_DOMAIN && q.w==1.f);
  assert(spear_exp((spear_vec3){0,0,0},NULL)==SPEAR_NULL_OUTPUT);
  assert(spear_log((spear_quat){2,0,0,0},&p)==SPEAR_NONUNIT && p.x==0);
  assert(spear_log((spear_quat){NAN,0,0,0},&p)==SPEAR_NONFINITE && p.x==0);
  assert(spear_log(q,NULL)==SPEAR_NULL_OUTPUT);
  double max_q=0,max_p=0;int n=100000;
  for(int i=0;i<n;i++){
    float theta=3.1415925f*rnd(),az=6.2831853f*rnd();
    spear_vec3 v={theta*cosf(az),theta*sinf(az),0};
    spear_quat a,b;
    assert(spear_exp(v,&a)==SPEAR_OK);
    assert(spear_exp_reference(v,&b)==SPEAR_OK);
    double e=fabs(a.w-b.w)+fabs(a.x-b.x)+fabs(a.y-b.y)+fabs(a.z-b.z);
    if(e>max_q)max_q=e;
    spear_vec3 c,d;
    assert(spear_log(a,&c)==SPEAR_OK);
    assert(spear_log_reference(a,&d)==SPEAR_OK);
    e=fabs(c.x-d.x)+fabs(c.y-d.y)+fabs(c.z-d.z);
    if(e>max_p)max_p=e;
  }
  printf("PASS n=%d max_quat_L1=%.9g max_log_L1=%.9g\n",n,max_q,max_p);
  assert(max_q<2e-5 && max_p<2e-5);
  return 0;
}
