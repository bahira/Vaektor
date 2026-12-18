#define _POSIX_C_SOURCE 199309L
#include <stdio.h>
#include <stdint.h>
#include <time.h>
#include <math.h>
#include "spear_lie32_validated_fast.h"
#define N 2048
#define R 64
static spear_lie32_vec3 p[N];static spear_lie32_quat q[N];static volatile double sink;
static double ns(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1e9+t.tv_nsec;}
int main(void){for(int i=0;i<N;i++){float a=2.9f*i/N,b=6.2831853f*((i*13)%N)/N;p[i]=(spear_lie32_vec3){a*cosf(b),a*sinf(b),0};q[i]=spear_vfast_exp_kernel(p[i]);}
 for(int mode=0;mode<6;mode++){double t=ns(),sum=0;unsigned bad=0;for(int r=0;r<R;r++)for(int i=0;i<N;i++){int j=(i+17*r)&(N-1);if(mode==0){spear_lie32_quat o=spear_vfast_exp_kernel(p[j]);sum+=o.w+o.x;}else if(mode==1){spear_lie32_quat o={0};bad+=(spear_vfast_exp(p[j],&o)!=SPEAR_V01_OK);sum+=o.w+o.x;}else if(mode==2){spear_lie32_quat o={0};bad+=(spear_v01_exp(p[j],&o)!=SPEAR_V01_OK);sum+=o.w+o.x;}else if(mode==3){spear_lie32_vec3 o=spear_vfast_log_kernel(q[j]);sum+=o.x+o.y;}else if(mode==4){spear_lie32_vec3 o={0};bad+=(spear_vfast_log(q[j],&o)!=SPEAR_V01_OK);sum+=o.x+o.y;}else{spear_lie32_vec3 o={0};bad+=(spear_v01_log(q[j],&o)!=SPEAR_V01_OK);sum+=o.x+o.y;}}double elapsed=(ns()-t)/(N*(double)R);sink+=sum;printf("%s %.6f failures=%u checksum=%.9g\n",(const char*[]){"fast_exp","validated_exp","reference_exp","fast_log","validated_log","reference_log"}[mode],elapsed,bad,sum);if(bad)return 1;}printf("sink %.9g\n",sink);return 0;}
