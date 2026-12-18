#define _POSIX_C_SOURCE 200809L
#include "spear_lie32_world_selective.h"
#include <assert.h>
#include <stdio.h>
#include <time.h>
#include <string.h>
#include <math.h>
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static volatile double sink=0;
int main(void){
 spear_world_entity fast,precise;
 assert(spear_world_entity_init(&fast,SPEAR_WORLD_FAST,1e9,0,0)==0);
 assert(spear_world_entity_init(&precise,SPEAR_WORLD_PRECISE,1e9,0,0)==0);
 for(int i=0;i<100000;i++){
  spear_vec3 d={.01f,.003f,-.005f};assert(spear_world_entity_advance(&fast,d,256)>=0);assert(spear_world_entity_advance(&precise,d,256)>=0);
 }
 double f[3],p[3];assert(spear_world_entity_get(&fast,f)==0&&spear_world_entity_get(&precise,p)==0);
 double expected=1e9+100000*(double).01f;
 printf("accuracy fast=%.9g precise=%.9g\n",fabs(f[0]-expected),fabs(p[0]-expected));
 assert(fabs(p[0]-expected)<fabs(f[0]-expected));
 spear_world_entity snapshot=precise;
 assert(spear_world_entity_advance(&precise,(spear_vec3){NAN,0,0},256)<0);
 assert(memcmp(&snapshot,&precise,sizeof precise)==0);
 assert(spear_world_entity_init(&fast,(spear_world_precision)42,0,0,0)<0);
 enum {REPS=15,N=250000};
 for(int mode=0;mode<2;mode++){
  double samples[REPS];
  for(int rep=0;rep<REPS;rep++){
   spear_world_entity e;assert(spear_world_entity_init(&e,(spear_world_precision)mode,1e9,0,0)==0);
   double start=now();
   for(int i=0;i<N;i++){
    spear_vec3 d={.01f+(float)(i&7)*.0001f,.003f,-.005f};
    int status=spear_world_entity_advance(&e,d,256);if(status<0)return 2;
   }
   double elapsed=now()-start;samples[rep]=elapsed*1e9/N;
   double pos[3];assert(spear_world_entity_get(&e,pos)==0);sink+=pos[0];
  }
  for(int i=1;i<REPS;i++){double v=samples[i];int j=i;while(j>0&&samples[j-1]>v){samples[j]=samples[j-1];j--;}samples[j]=v;}
  printf("mode=%s reps=%d ops_per_rep=%d median_ns=%.3f min_ns=%.3f max_ns=%.3f\n",mode?"precise":"fast",REPS,N,samples[REPS/2],samples[0],samples[REPS-1]);
 }
 printf("PASS checksum=%.8f\n",sink);
}
