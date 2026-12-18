#include "spear_lie32_engine.h"
#include <cmath>
#include <cstdio>
int main(){spear_engine_position e{};if(spear_engine_init(&e,SPEAR_WORLD_FAST,1000000000.,0.,0.)!=0)return 1;
 spear_vec3 delta{.125f,-.25f,.5f};for(int i=0;i<10000;i++){if(spear_engine_move(&e,delta,256.f)<0)return 2;if(i%100==0 && spear_engine_set_precision(&e,(i/100)%2?SPEAR_WORLD_PRECISE:SPEAR_WORLD_FAST)<0)return 3;}
 double p[3];if(spear_engine_get_position(&e,p)<0)return 4;if(std::fabs(p[0]-(1000000000.+1250.))>1e-3)return 5;std::puts("PASS C++ integration 10000 moves");}
