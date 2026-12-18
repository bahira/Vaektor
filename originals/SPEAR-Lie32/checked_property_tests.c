#include "spear_lie32_checked.h"
#include <stdio.h>
#include <stdint.h>
#include <float.h>
#include <assert.h>
static uint32_t state=0x9e3779b9u;
static uint32_t next(void){state^=state<<13;state^=state>>17;state^=state<<5;return state;}
static float rnd(void){return (next()>>8)*(1.0f/16777216.0f);}
int main(void){int ok=0, out=0, nonfinite=0, unit=0, nonunit=0;for(int i=0;i<100000;i++){
 float x=2*rnd()-1,y=2*rnd()-1,z=2*rnd()-1;
 spear_lie32_vec3 v={x,y,z};spear_lie32_status s=spear_lie32_validate_vec(v);
 double n=(double)x*x+(double)y*y+(double)z*z;assert(s==((n>(double)SPEAR_LIE32_PI*SPEAR_LIE32_PI)?SPEAR_LIE32_OUT_OF_DOMAIN:SPEAR_LIE32_OK));ok+=(s==SPEAR_LIE32_OK);
 spear_lie32_vec3 scaled={4*x,4*y,4*z};s=spear_lie32_validate_vec(scaled);assert(s==SPEAR_LIE32_OK||s==SPEAR_LIE32_OUT_OF_DOMAIN);out+=(s==SPEAR_LIE32_OUT_OF_DOMAIN);
 spear_lie32_quat q={1,0,0,0};assert(spear_lie32_validate_quat(q)==SPEAR_LIE32_OK);unit++;
 q.w=1.1f;assert(spear_lie32_validate_quat(q)==SPEAR_LIE32_NONUNIT);nonunit++;
 }
 const float bad[]={NAN,INFINITY,-INFINITY};for(int i=0;i<3;i++){
  spear_lie32_vec3 v={bad[i],0,0};assert(spear_lie32_validate_vec(v)==SPEAR_LIE32_NONFINITE);
  spear_lie32_quat q={bad[i],0,0,0};assert(spear_lie32_validate_quat(q)==SPEAR_LIE32_NONFINITE);nonfinite+=2;
 }
 assert(spear_lie32_validate_vec((spear_lie32_vec3){FLT_MAX,FLT_MAX,FLT_MAX})==SPEAR_LIE32_OUT_OF_DOMAIN);
 assert(spear_lie32_validate_quat((spear_lie32_quat){FLT_MAX,FLT_MAX,FLT_MAX,FLT_MAX})==SPEAR_LIE32_NONUNIT);
 assert(spear_lie32_validate_vec((spear_lie32_vec3){0,0,0})==SPEAR_LIE32_OK);
 printf("PROPERTY TESTS PASS: 100000 random vector cases; %d in-domain; %d out-of-domain; %d unit; %d nonunit; %d nonfinite checks\n",ok,out,unit,nonunit,nonfinite);
 return 0;}
