#ifndef SPEAR_LIE32_WORLD_SELECTIVE_H
#define SPEAR_LIE32_WORLD_SELECTIVE_H
#include "spear_lie32_world_compensated.h"
#include <string.h>
/* Explicit per-entity precision selection. No implicit downgrade. */
typedef enum { SPEAR_WORLD_FAST=0, SPEAR_WORLD_PRECISE=1 } spear_world_precision;
typedef struct {
 spear_world_precision precision;
 spear_world_position fast;
 spear_world_compensated precise;
} spear_world_entity;
static inline int spear_world_entity_init(spear_world_entity *e,spear_world_precision mode,double x,double y,double z){
 if(!e || (mode!=SPEAR_WORLD_FAST && mode!=SPEAR_WORLD_PRECISE) || !isfinite(x)||!isfinite(y)||!isfinite(z))return -1;
 spear_world_entity next;memset(&next,0,sizeof next);next.precision=mode;
 if(mode==SPEAR_WORLD_FAST){next.fast.origin[0]=x;next.fast.origin[1]=y;next.fast.origin[2]=z;}
 else {next.precise.position.origin[0]=x;next.precise.position.origin[1]=y;next.precise.position.origin[2]=z;}
 *e=next;return 0;
}
static inline int spear_world_entity_advance(spear_world_entity *e,spear_vec3 d,float threshold){
 if(!e)return -1;
 if(e->precision==SPEAR_WORLD_FAST)return spear_world_advance(&e->fast,d,threshold);
 if(e->precision==SPEAR_WORLD_PRECISE)return spear_world_compensated_advance(&e->precise,d,threshold);
 return -1;
}
static inline int spear_world_entity_get(const spear_world_entity *e,double out[3]){
 if(!e||!out)return -1;
 if(e->precision==SPEAR_WORLD_FAST){out[0]=e->fast.origin[0]+e->fast.local.x;out[1]=e->fast.origin[1]+e->fast.local.y;out[2]=e->fast.origin[2]+e->fast.local.z;}
 else if(e->precision==SPEAR_WORLD_PRECISE){out[0]=e->precise.position.origin[0]+e->precise.position.local.x+e->precise.residual[0];out[1]=e->precise.position.origin[1]+e->precise.position.local.y+e->precise.residual[1];out[2]=e->precise.position.origin[2]+e->precise.position.local.z+e->precise.residual[2];}
 else return -1;
 return 0;
}
#endif
