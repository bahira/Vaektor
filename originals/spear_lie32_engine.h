#ifndef SPEAR_LIE32_ENGINE_H
#define SPEAR_LIE32_ENGINE_H
/* Engine-facing safe API: use these entry points instead of unchecked world helpers. */
#include "spear_lie32_world_safe.h"
typedef spear_world_entity spear_engine_position;
static inline int spear_engine_init(spear_engine_position *p,spear_world_precision mode,double x,double y,double z){return spear_world_entity_init(p,mode,x,y,z);}
static inline int spear_engine_move(spear_engine_position *p,spear_vec3 delta,float threshold){return spear_world_entity_advance_safe(p,delta,threshold);}
static inline int spear_engine_set_precision(spear_engine_position *p,spear_world_precision mode){return spear_world_entity_switch(p,mode);}
static inline int spear_engine_get_position(const spear_engine_position *p,double out[3]){
 if(!p||!out)return -1;
 double temp[3];if(spear_world_entity_get(p,temp)<0)return -1;
 for(int i=0;i<3;i++)if(!isfinite(temp[i]))return -1;
 for(int i=0;i<3;i++)out[i]=temp[i];
 return 0;
}
#endif
