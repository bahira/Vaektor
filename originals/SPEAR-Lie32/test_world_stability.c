#include <stdio.h>
#include <math.h>
#include <stdint.h>
#include <assert.h>
#include "spear_lie32_world.h"
static spear_quat mul(spear_quat a,spear_quat b){return (spear_quat){a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z,a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w};}
static double norm(spear_quat q){return sqrt((double)q.w*q.w+(double)q.x*q.x+(double)q.y*q.y+(double)q.z*q.z);}
int main(void){
 const int N=100000; const float dt=.001f;
 spear_vec3 omega={.13f*dt,-.21f*dt,.07f*dt};spear_quat dq;
 assert(spear_exp(omega,&dq)==SPEAR_OK);
 for(int mode=0;mode<4;mode++){
  spear_quat q={1,0,0,0};spear_renorm_policy pol={mode==0?0u:mode==1?32u:mode==2?256u:0u,mode==3?1e-5f:0};
  double maxerr=0;int count=0;
  for(int i=1;i<=N;i++){q=mul(q,dq);int r=spear_quat_renorm(&q,pol,(uint64_t)i);assert(r>=0);count+=r;double e=fabs(norm(q)-1);if(e>maxerr)maxerr=e;}
  printf("renorm_mode=%d calls=%d final_drift=%.9g peak_drift=%.9g\n",mode,count,fabs(norm(q)-1),maxerr);
 }
 for(int sc=0;sc<3;sc++){
  double base=sc==0?1e3:sc==1?1e6:1e9;
  float absolute=(float)base; spear_world_position rebased={{base,0,0},{0,0,0}};
  double exact=base;int shifts=0;const float delta=.01f;
  for(int i=0;i<N;i++){absolute+=delta;int r=spear_world_advance(&rebased,(spear_vec3){delta,0,0},32.0f);assert(r>=0);shifts+=r;exact+=(double)delta;}
  double actual=rebased.origin[0]+rebased.local.x;
  double err_abs=fabs((double)absolute-exact),err_rebase=fabs(actual-exact);
  printf("base=%.0e abs_error=%.9g rebase_error=%.9g rebases=%d\n",base,err_abs,err_rebase,shifts);
  assert(err_rebase<err_abs+1e-3);
 }
 spear_world_position bad={{0,0,0},{0,0,0}};
 assert(spear_world_advance(&bad,(spear_vec3){NAN,0,0},32)<0);
 assert(spear_world_rebase(&bad,0)<0);
 spear_quat zero={0,0,0,0};assert(spear_quat_renorm(&zero,(spear_renorm_policy){32,0},32)<0);
 puts("ALL WORLD STABILITY TESTS PASSED");
}
