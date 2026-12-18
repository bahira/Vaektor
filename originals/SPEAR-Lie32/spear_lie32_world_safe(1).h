#ifndef SPEAR_LIE32_WORLD_SAFE_H
#define SPEAR_LIE32_WORLD_SAFE_H
#include "spear_lie32_world_selective.h"
/* Atomic updates: failed operations leave the entire entity byte-for-byte unchanged.
   Switching precision preserves the represented world position (within double rounding).
   Switching PRECISE -> FAST intentionally discards sub-float residual precision for future steps. */
static inline int spear_world_entity_advance_safe(spear_world_entity *e,spear_vec3 d,float threshold){
 if(!e || !isfinite(threshold) || threshold<=0 || !isfinite(d.x)||!isfinite(d.y)||!isfinite(d.z))return -1;
 if(e->precision!=SPEAR_WORLD_FAST && e->precision!=SPEAR_WORLD_PRECISE)return -1;
 spear_world_entity next=*e;
 int result=spear_world_entity_advance(&next,d,threshold);
 if(result<0)return -1;
 double position[3];if(spear_world_entity_get(&next,position)<0)return -1;
 for(int j=0;j<3;j++)if(!isfinite(position[j]))return -1;
 *e=next;return result;
}
static inline int spear_world_entity_switch(spear_world_entity *e,spear_world_precision mode){
 if(!e || (mode!=SPEAR_WORLD_FAST && mode!=SPEAR_WORLD_PRECISE))return -1;
 if(e->precision!=SPEAR_WORLD_FAST && e->precision!=SPEAR_WORLD_PRECISE)return -1;
 if(e->precision==mode)return 0;
 double pos[3];if(spear_world_entity_get(e,pos)<0)return -1;
 for(int j=0;j<3;j++)if(!isfinite(pos[j]))return -1;
 spear_world_entity next;memset(&next,0,sizeof next);next.precision=mode;
 if(mode==SPEAR_WORLD_FAST){for(int j=0;j<3;j++)next.fast.origin[j]=pos[j];}
 else {for(int j=0;j<3;j++)next.precise.position.origin[j]=pos[j];}
 *e=next;return 1;
}
#endif
