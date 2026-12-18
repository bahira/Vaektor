#ifndef SPEAR_LIE32_WORLD_COMPENSATED_H
#define SPEAR_LIE32_WORLD_COMPENSATED_H
#include "spear_lie32_world.h"
#include <float.h>
/* Double residual stores the low bits lost when converting local coordinates to float. */
typedef struct { spear_world_position position; double residual[3]; } spear_world_compensated;
static inline int spear_world_compensated_advance(spear_world_compensated *p, spear_vec3 delta, float threshold) {
 if (!p || !isfinite(threshold) || threshold<=0 || !isfinite(delta.x)||!isfinite(delta.y)||!isfinite(delta.z)) return -1;
 float *local[3]={&p->position.local.x,&p->position.local.y,&p->position.local.z};
 const float d[3]={delta.x,delta.y,delta.z};
 for(int j=0;j<3;j++) if(!isfinite(*local[j])||!isfinite(p->position.origin[j])||!isfinite(p->residual[j])) return -1;
 /* Compute all new coordinates before mutating state. */
 double v[3], origin[3], residual[3];float loc[3];int rebases=0;
 for(int j=0;j<3;j++) {
   v[j]=(double)*local[j]+p->residual[j]+(double)d[j];
   if(!isfinite(v[j]) || fabs(v[j])>FLT_MAX) return -1;
   loc[j]=(float)v[j];residual[j]=v[j]-(double)loc[j];origin[j]=p->position.origin[j];
 }
 if(fabsf(loc[0])>=threshold||fabsf(loc[1])>=threshold||fabsf(loc[2])>=threshold) {
   for(int j=0;j<3;j++) { origin[j]+=(double)loc[j];loc[j]=0.0f; }
   rebases=1;
 }
 for(int j=0;j<3;j++) if(!isfinite(origin[j])) return -1;
 p->position.local=(spear_vec3){loc[0],loc[1],loc[2]};
 for(int j=0;j<3;j++) {p->position.origin[j]=origin[j];p->residual[j]=residual[j];}
 return rebases;
}
#endif
