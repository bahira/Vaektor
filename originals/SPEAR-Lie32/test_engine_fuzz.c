#include "spear_lie32_engine.h"
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <float.h>
#include <math.h>
static uint64_t state=0x3f8e921d78acbd11ULL;
static uint64_t rnd(void){state^=state>>12;state^=state<<25;state^=state>>27;return state*2685821657736338717ULL;}
static float weird(void){switch(rnd()%20){case 0:return NAN;case 1:return INFINITY;case 2:return -INFINITY;case 3:return FLT_MAX;case 4:return -FLT_MAX;case 5:return 0.0f;case 6:return -0.0f;default:return (float)((int)(rnd()%2000001)-1000000)*0.0001f;}}
#define CHECK(v) do{if(!(v)){fprintf(stderr,"FAIL at %d: %s\n",__LINE__,#v);return 1;}}while(0)
int main(void){
 spear_engine_position p;CHECK(spear_engine_init(&p,SPEAR_WORLD_FAST,1e9,-1e9,0)==0);
 uint64_t rejected=0,accepted=0,switches=0;
 for(int i=0;i<300000;i++){
  spear_engine_position before=p;
  if(rnd()%7==0){int mode=(int)(rnd()%4)-1;int r=spear_engine_set_precision(&p,(spear_world_precision)mode);if(r<0){CHECK(memcmp(&p,&before,sizeof p)==0);rejected++;}else{double a[3],b[3];CHECK(spear_engine_get_position(&before,a)==0);CHECK(spear_engine_get_position(&p,b)==0);for(int j=0;j<3;j++)CHECK(a[j]==b[j]);switches++;}}
  else{float threshold=(rnd()%15==0)?weird():256.0f;spear_vec3 d={weird(),weird(),weird()};int r=spear_engine_move(&p,d,threshold);if(r<0){CHECK(memcmp(&p,&before,sizeof p)==0);rejected++;}else{double xyz[3];CHECK(spear_engine_get_position(&p,xyz)==0);accepted++;}}
 }
 /* Explicit corrupt state: read must not overwrite caller output. */
 p.precision=SPEAR_WORLD_FAST;p.fast.origin[0]=INFINITY;
 double output[3]={11,22,33};CHECK(spear_engine_get_position(&p,output)<0);CHECK(output[0]==11&&output[1]==22&&output[2]==33);
 puts("PASS 300000 deterministic fuzz operations; rejected operations preserved state");
 printf("accepted=%llu rejected=%llu switches=%llu\n",(unsigned long long)accepted,(unsigned long long)rejected,(unsigned long long)switches);
 return 0;
}
