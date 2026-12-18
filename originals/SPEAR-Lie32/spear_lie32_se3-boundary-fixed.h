#ifndef SPEAR_LIE32_SE3_H
#define SPEAR_LIE32_SE3_H
/* Experimental SO(3) left Jacobian and inverse applied to a 3D vector.
   SE(3) translation coupling: Exp(rho,phi).t = J_l(phi) rho;
   Log(T).rho = J_l(phi)^-1 t. Not the full 6x6 SE(3) Jacobian. */
#include "spear_lie32.h"
static inline float spear_se3_A(float s){float s2=s*s,s4=s2*s2;return fmaf(fmaf(-1.77325099e-9f,s,2.72173054e-7f),s4,fmaf(fmaf(-2.47844164e-5f,s,.00138884946f),s2,fmaf(-.0416666344f,s,.5f)));}
static inline float spear_se3_B(float s){float s2=s*s,s4=s2*s2;return fmaf(fmaf(-1.39438697e-10f,s,2.48226488e-8f),s4,fmaf(fmaf(-2.75457137e-6f,s,.000198410038f),s2,fmaf(-.00833333097f,s,.166666672f)));}
static inline float spear_se3_D(float s){float s2=s*s,s4=s2*s2;float a=fmaf(.00138887845f,s,.0833333358f),b=fmaf(8.17067644e-7f,s,3.30852599e-5f),c=fmaf(1.69063430e-10f,s,2.35220021e-8f);return fmaf(fmaf(3.55093802e-11f,s2,c),s4,fmaf(b,s2,a));}
static inline spear_vec3 spear_se3_cross(spear_vec3 a,spear_vec3 b){return (spear_vec3){fmaf(a.y,b.z,-a.z*b.y),fmaf(a.z,b.x,-a.x*b.z),fmaf(a.x,b.y,-a.y*b.x)};}
static inline spear_vec3 spear_se3_apply(spear_vec3 p,spear_vec3 v,float a,float b){spear_vec3 c=spear_se3_cross(p,v),d=spear_se3_cross(p,c);return (spear_vec3){fmaf(b,d.x,fmaf(a,c.x,v.x)),fmaf(b,d.y,fmaf(a,c.y,v.y)),fmaf(b,d.z,fmaf(a,c.z,v.z))};}
static inline spear_status spear_so3_jl_apply(spear_vec3 p,spear_vec3 v,spear_vec3 *out){if(!out)return SPEAR_NULL_OUTPUT;spear_status st=spear_v01_map(spear_lie32_validate_vec(p));if(st!=SPEAR_OK)return st;if(!isfinite(v.x)||!isfinite(v.y)||!isfinite(v.z))return SPEAR_NONFINITE;float s=fmaf(p.x,p.x,fmaf(p.y,p.y,p.z*p.z));spear_vec3 r=spear_se3_apply(p,v,spear_se3_A(s),spear_se3_B(s));if(!isfinite(r.x)||!isfinite(r.y)||!isfinite(r.z))return SPEAR_OUT_OF_DOMAIN;*out=r;return SPEAR_OK;}
static inline spear_status spear_so3_jli_apply(spear_vec3 p,spear_vec3 v,spear_vec3 *out){if(!out)return SPEAR_NULL_OUTPUT;spear_status st=spear_v01_map(spear_lie32_validate_vec(p));if(st!=SPEAR_OK)return st;if(!isfinite(v.x)||!isfinite(v.y)||!isfinite(v.z))return SPEAR_NONFINITE;float s=fmaf(p.x,p.x,fmaf(p.y,p.y,p.z*p.z));spear_vec3 r=spear_se3_apply(p,v,-.5f,spear_se3_D(s));if(!isfinite(r.x)||!isfinite(r.y)||!isfinite(r.z))return SPEAR_OUT_OF_DOMAIN;*out=r;return SPEAR_OK;}
typedef struct {spear_quat rotation;spear_vec3 translation;} spear_se3_pose;
static inline spear_status spear_se3_exp(spear_vec3 rho,spear_vec3 phi,spear_se3_pose *out){if(!out)return SPEAR_NULL_OUTPUT;spear_se3_pose r;spear_status st=spear_exp(phi,&r.rotation);if(st!=SPEAR_OK)return st;st=spear_so3_jl_apply(phi,rho,&r.translation);if(st!=SPEAR_OK)return st;*out=r;return SPEAR_OK;}
static inline spear_status spear_se3_log(spear_se3_pose pose,spear_vec3 *rho,spear_vec3 *phi){if(!rho||!phi)return SPEAR_NULL_OUTPUT;spear_vec3 p,r;spear_status st=spear_log(pose.rotation,&p);if(st!=SPEAR_OK)return st;/* Polynomial Log can overshoot the principal ball near pi. Project only
   this rounding-edge case back into the accepted domain, preserving direction. */
 double n2=(double)p.x*p.x+(double)p.y*p.y+(double)p.z*p.z;
 double lim=(double)SPEAR_LIE32_PI;
 if(n2>lim*lim){
   if(n2>(lim+0.0001)*(lim+0.0001))return SPEAR_OUT_OF_DOMAIN;
   double factor=(double)nextafterf(SPEAR_LIE32_PI,0.f)/sqrt(n2);
   p=(spear_vec3){(float)(p.x*factor),(float)(p.y*factor),(float)(p.z*factor)};
   /* Float rounding of components may still land outside the sphere. */
   for(int i=0;i<4&&spear_lie32_validate_vec(p)!=SPEAR_LIE32_OK;i++){
     p.x=nextafterf(p.x,0.f);p.y=nextafterf(p.y,0.f);p.z=nextafterf(p.z,0.f);
   }
 }
 st=spear_so3_jli_apply(p,pose.translation,&r);if(st!=SPEAR_OK)return st;*rho=r;*phi=p;return SPEAR_OK;}
#endif
