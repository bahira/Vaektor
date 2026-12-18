#include "spear_lie32_world_safe.h"
#include <stdio.h>
#include <string.h>
#include <float.h>
#include <stdint.h>
#include <math.h>
#define CHECK(x) do{if(!(x)){fprintf(stderr,"FAIL line %d: %s\n",__LINE__,#x);return 1;}}while(0)
int main(void){
 spear_world_entity e, before;
 CHECK(spear_world_entity_init(&e,SPEAR_WORLD_FAST,1e9,-1e9,3.0)==0);
 double old[3],now[3];CHECK(spear_world_entity_get(&e,old)==0);
 CHECK(spear_world_entity_switch(&e,SPEAR_WORLD_PRECISE)==1);
 CHECK(spear_world_entity_get(&e,now)==0);
 for(int j=0;j<3;j++)CHECK(old[j]==now[j]);
 for(int i=0;i<100000;i++){
   spear_vec3 d={(float)(0.001+0.0001*(i%7)),(float)(-0.002+0.0001*(i%5)),0.003f};
   CHECK(spear_world_entity_advance_safe(&e,d,256.f)>=0);
   if(i%997==0){
     CHECK(spear_world_entity_get(&e,old)==0);
     CHECK(spear_world_entity_switch(&e,SPEAR_WORLD_FAST)==1);
     CHECK(spear_world_entity_get(&e,now)==0);
     for(int j=0;j<3;j++)CHECK(old[j]==now[j]);
     CHECK(spear_world_entity_switch(&e,SPEAR_WORLD_PRECISE)==1);
     CHECK(spear_world_entity_get(&e,now)==0);
     for(int j=0;j<3;j++)CHECK(old[j]==now[j]);
   }
 }
 before=e;CHECK(spear_world_entity_advance_safe(&e,(spear_vec3){NAN,0,0},256.f)<0);CHECK(memcmp(&before,&e,sizeof e)==0);
 CHECK(spear_world_entity_advance_safe(&e,(spear_vec3){1,0,0},0)<0);CHECK(memcmp(&before,&e,sizeof e)==0);
 CHECK(spear_world_entity_switch(&e,(spear_world_precision)7)<0);CHECK(memcmp(&before,&e,sizeof e)==0);
 CHECK(spear_world_entity_init(&e,SPEAR_WORLD_FAST,0,0,0)==0);
 e.fast.local=(spear_vec3){FLT_MAX,0,0};e.fast.origin[0]=INFINITY;before=e;
 CHECK(spear_world_entity_advance_safe(&e,(spear_vec3){FLT_MAX,0,0},1.f)<0);
 CHECK(memcmp(&before,&e,sizeof e)==0);
 e.fast.local=(spear_vec3){0,0,0};e.fast.origin[0]=INFINITY;before=e;
 CHECK(spear_world_entity_switch(&e,SPEAR_WORLD_PRECISE)<0);CHECK(memcmp(&before,&e,sizeof e)==0);
 CHECK(spear_world_entity_advance_safe(NULL,(spear_vec3){0,0,0},1)<0);
 puts("PASS 100000 dynamic steps, precision switching, transactional error checks");return 0;
}
