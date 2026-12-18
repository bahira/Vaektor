#ifndef SPEAR_LIE32_VALIDATED_FAST_H
#define SPEAR_LIE32_VALIDATED_FAST_H
#include "spear_lie32_checked_v01.h"
/* Preserve outputs on errors; validate inputs, then run original float polynomial. */
static inline spear_lie32_quat spear_vfast_exp_kernel(spear_lie32_vec3 p){
 float s=fmaf(p.x,p.x,fmaf(p.y,p.y,p.z*p.z));
 s=fminf(s,9.869604401089358f);
 float s2=s*s,s4=s2*s2;
 float w=fmaf(fmaf(-2.54405053e-10f,s,9.67192761e-8f),s4,fmaf(fmaf(-2.17005636e-5f,s,.00260416465f),s2,fmaf(-.125f,s,1.f)));
 float k=fmaf(5.08821518e-9f,s4,fmaf(fmaf(-1.54758175e-6f,s,.000260407833f),s2,fmaf(-.0208333228f,s,.5f)));
 return (spear_lie32_quat){w,k*p.x,k*p.y,k*p.z};
}
static inline spear_lie32_vec3 spear_vfast_log_kernel(spear_lie32_quat q){
 float u=fminf(1.f,fmaxf(0.f,1.f-fabsf(q.w))),u2=u*u,u4=u2*u2;
 float a=fmaf(.267221570f,u,.666648388f),b=fmaf(.0790528208f,u,.108558923f),c=fmaf(.124410942f,u,-.0525327735f),d=fmaf(.0355573930f,u,-.0873248056f);
 float phi=fmaf(fmaf(fmaf(d,u2,c),u4,fmaf(b,u2,a)),u,2.f);
 float k=copysignf(phi,q.w);
 return (spear_lie32_vec3){k*q.x,k*q.y,k*q.z};
}
static inline spear_v01_status spear_vfast_exp(spear_lie32_vec3 p,spear_lie32_quat *out){
 if(!out)return SPEAR_V01_NULL_OUTPUT;
 spear_v01_status st=spear_v01_map(spear_lie32_validate_vec(p));
 if(st!=SPEAR_V01_OK)return st;
 *out=spear_vfast_exp_kernel(p);return SPEAR_V01_OK;
}
static inline spear_v01_status spear_vfast_log(spear_lie32_quat q,spear_lie32_vec3 *out){
 if(!out)return SPEAR_V01_NULL_OUTPUT;
 spear_v01_status st=spear_v01_map(spear_lie32_validate_quat(q));
 if(st!=SPEAR_V01_OK)return st;
 *out=spear_vfast_log_kernel(q);return SPEAR_V01_OK;
}
#endif
