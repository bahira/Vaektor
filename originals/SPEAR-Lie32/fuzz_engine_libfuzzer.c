#include "spear_lie32_engine.h"
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <math.h>
static uint32_t bits(const uint8_t *p){uint32_t x=0;for(int i=0;i<4;i++)x|=(uint32_t)p[i]<<(8*i);return x;}
static float number(const uint8_t *p){uint32_t x=bits(p);float f;memcpy(&f,&x,4);return f;}
int LLVMFuzzerTestOneInput(const uint8_t *data,size_t size){
 spear_engine_position e;if(spear_engine_init(&e,SPEAR_WORLD_FAST,1e9,-1e9,0)<0)__builtin_trap();
 for(size_t i=0;i+18<=size;i+=18){
  spear_engine_position before=e;
  int result;
  if(data[i]&1)result=spear_engine_set_precision(&e,(spear_world_precision)(data[i+1]%5-1));
  else {spear_vec3 d={number(data+i+2),number(data+i+6),number(data+i+10)};float threshold=number(data+i+14);result=spear_engine_move(&e,d,threshold);}
  if(result<0 && memcmp(&before,&e,sizeof e)!=0)__builtin_trap();
  if(result>=0){double p[3];if(spear_engine_get_position(&e,p)<0)__builtin_trap();for(int j=0;j<3;j++)if(!isfinite(p[j]))__builtin_trap();}
 }
 return 0;
}
