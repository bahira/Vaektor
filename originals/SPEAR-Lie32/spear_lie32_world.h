#ifndef SPEAR_LIE32_WORLD_H
#define SPEAR_LIE32_WORLD_H
/* Experimental integration utilities: caller owns a valid unit quaternion. */
#include "spear_lie32_se3.h"
#include <stdint.h>
typedef struct { double origin[3]; spear_vec3 local; } spear_world_position;
typedef struct { uint32_t every_n_steps; float max_norm_error; } spear_renorm_policy;
/* Rebase without losing world coordinates: origin is double, local is float. */
static inline int spear_world_rebase(spear_world_position *p, float threshold){
 if(!p||!isfinite(threshold)||threshold<=0||!isfinite(p->local.x)||!isfinite(p->local.y)||!isfinite(p->local.z))return -1;
 if(fabsf(p->local.x)<threshold&&fabsf(p->local.y)<threshold&&fabsf(p->local.z)<threshold)return 0;
 p->origin[0]+=(double)p->local.x;p->origin[1]+=(double)p->local.y;p->origin[2]+=(double)p->local.z;
 p->local=(spear_vec3){0,0,0};return 1;
}
static inline int spear_world_advance(spear_world_position *p,spear_vec3 delta,float threshold){
 if(!p||!isfinite(delta.x)||!isfinite(delta.y)||!isfinite(delta.z))return -1;
 /* Rebase before addition when a float addition would lose small increments. */
 int r=spear_world_rebase(p,threshold);if(r<0)return -1;
 if(!isfinite(p->local.x+delta.x)||!isfinite(p->local.y+delta.y)||!isfinite(p->local.z+delta.z))return -1;
 p->local.x+=delta.x;p->local.y+=delta.y;p->local.z+=delta.z;
 int r2=spear_world_rebase(p,threshold);return r2<0?-1:r+r2;
}
static inline int spear_quat_renorm(spear_quat *q,spear_renorm_policy policy,uint64_t step){
 if(!q||!isfinite(q->w)||!isfinite(q->x)||!isfinite(q->y)||!isfinite(q->z))return -1;
 float n2=fmaf(q->w,q->w,fmaf(q->x,q->x,fmaf(q->y,q->y,q->z*q->z)));
 if(!(n2>0)||!isfinite(n2))return -1;
 int due=policy.every_n_steps && step%policy.every_n_steps==0;
 if(!due && !(policy.max_norm_error>0 && fabsf(n2-1.0f)>policy.max_norm_error))return 0;
 float inv=1.0f/sqrtf(n2);q->w*=inv;q->x*=inv;q->y*=inv;q->z*=inv;return 1;
}
#endif
