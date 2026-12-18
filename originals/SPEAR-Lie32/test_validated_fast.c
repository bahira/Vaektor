#include <stdio.h>
#include <stdint.h>
#include <math.h>
#include <assert.h>
#include "spear_lie32_validated_fast.h"
static uint32_t state=0x9e3779b9u;
static float rand01(void){state^=state<<13;state^=state>>17;state^=state<<5;return (float)(state>>8)*(1.f/16777216.f);}
int main(void){double max_exp=0,max_log=0;unsigned bad=0;for(int i=0;i<100000;i++){
 float angle=3.0f*rand01(),az=6.2831853f*rand01();spear_lie32_vec3 p={angle*cosf(az),angle*sinf(az),0.0f};
 spear_lie32_quat fast=spear_vfast_exp_kernel(p),checked={0};assert(spear_vfast_exp(p,&checked)==SPEAR_V01_OK);
 double diff=fabs((double)fast.w-checked.w)+fabs((double)fast.x-checked.x)+fabs((double)fast.y-checked.y)+fabs((double)fast.z-checked.z);if(diff>max_exp)max_exp=diff;
 spear_lie32_vec3 vf=spear_vfast_log_kernel(fast),vc={0};assert(spear_vfast_log(fast,&vc)==SPEAR_V01_OK);
 diff=fabs((double)vf.x-vc.x)+fabs((double)vf.y-vc.y)+fabs((double)vf.z-vc.z);if(diff>max_log)max_log=diff;
 if(diff>0)bad++;
 }
 spear_lie32_quat out={11,12,13,14};assert(spear_vfast_exp((spear_lie32_vec3){NAN,0,0},&out)==SPEAR_V01_NONFINITE);assert(out.w==11);
 assert(spear_vfast_exp((spear_lie32_vec3){4,0,0},&out)==SPEAR_V01_OUT_OF_DOMAIN);assert(out.w==11);
 assert(spear_vfast_exp((spear_lie32_vec3){0,0,0},NULL)==SPEAR_V01_NULL_OUTPUT);
 spear_lie32_vec3 vout={11,12,13};assert(spear_vfast_log((spear_lie32_quat){2,0,0,0},&vout)==SPEAR_V01_NONUNIT);assert(vout.x==11);
 assert(spear_vfast_log((spear_lie32_quat){NAN,0,0,0},&vout)==SPEAR_V01_NONFINITE);assert(vout.x==11);
 printf("PASS samples=100000 max_exp_kernel_difference=%.9g max_log_kernel_difference=%.9g changed=%u\n",max_exp,max_log,bad);return 0;
}
