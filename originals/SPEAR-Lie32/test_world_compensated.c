#include <stdio.h>
#include <math.h>
#include <stdint.h>
#include <time.h>
#include <assert.h>
#include "spear_lie32_world_compensated.h"
static uint32_t rng=0x12345678u;
static float rnd(void){rng^=rng<<13;rng^=rng>>17;rng^=rng<<5;return (float)((double)rng/4294967295.0*2-1);}
static double sec(void){struct timespec t;timespec_get(&t,TIME_UTC);return (double)t.tv_sec+t.tv_nsec*1e-9;}
int main(void){
 const int N=1000000; const float thresholds[]={1.0f,16.0f,256.0f};
 for(int mode=0;mode<3;mode++)for(int ti=0;ti<3;ti++){
  spear_world_position base={{1e9,-1e9,1e6},{0,0,0}};
  spear_world_compensated cmp={.position={{1e9,-1e9,1e6},{0,0,0}}};
  long double reference[3]={1e9L,-1e9L,1e6L};
  double maxbase=0,maxcmp=0;int rb=0,rc=0;
  rng=0x12345678u;
  for(int i=0;i<N;i++){
   float t=(float)i*0.0001f;
   spear_vec3 d= mode==0?(spear_vec3){.01f,.003f,-.005f}:mode==1?(spear_vec3){.01f+.009f*sinf(t),.003f+.01f*cosf(t*.7f),-.005f+.005f*sinf(t*.31f)}:(spear_vec3){rnd()*.07f,rnd()*.07f,rnd()*.07f};
   reference[0]+=(long double)d.x;reference[1]+=(long double)d.y;reference[2]+=(long double)d.z;
   int a=spear_world_advance(&base,d,thresholds[ti]);int b=spear_world_compensated_advance(&cmp,d,thresholds[ti]);assert(a>=0&&b>=0);rb+=a;rc+=b;
   double errb=0,errc=0;
   double bl[]={base.origin[0]+base.local.x,base.origin[1]+base.local.y,base.origin[2]+base.local.z};
   double cl[]={cmp.position.origin[0]+cmp.position.local.x+cmp.residual[0],cmp.position.origin[1]+cmp.position.local.y+cmp.residual[1],cmp.position.origin[2]+cmp.position.local.z+cmp.residual[2]};
   for(int j=0;j<3;j++){double eb=(double)fabsl((long double)bl[j]-reference[j]),ec=(double)fabsl((long double)cl[j]-reference[j]);if(eb>errb)errb=eb;if(ec>errc)errc=ec;}
   if(errb>maxbase)maxbase=errb;
   if(errc>maxcmp)maxcmp=errc;
  }
  printf("mode=%d threshold=%g steps=%d max_base=%.9g max_comp=%.9g rebases_base=%d rebases_comp=%d\n",mode,thresholds[ti],N,maxbase,maxcmp,rb,rc);
 }
 /* Validate failure does not mutate state. */
 spear_world_compensated c={.position={{0,0,0},{0,0,0}}};assert(spear_world_compensated_advance(&c,(spear_vec3){NAN,0,0},16)<0);assert(c.position.local.x==0);
 volatile double sink=0;const int M=3000000;
 for(int mode=0;mode<2;mode++){
  spear_world_position base={{0,0,0},{0,0,0}};spear_world_compensated cmp={0};
  double t0=sec();for(int i=0;i<M;i++){
   spear_vec3 d={.01f+(float)(i&7)*.0001f,.003f,-.005f};
   if(mode==0) {int r=spear_world_advance(&base,d,16);assert(r>=0);}else {int r=spear_world_compensated_advance(&cmp,d,16);assert(r>=0);}
  }
  double elapsed=sec()-t0;
  sink+=(mode==0?base.origin[0]+base.local.x:cmp.position.origin[0]+cmp.position.local.x+cmp.residual[0]);
  printf("bench_mode=%s ops=%d ns_per_op=%.4f\n",mode==0?"baseline":"compensated",M,elapsed*1e9/M);
 }
 printf("checksum=%.12g\n",sink);
}
