#define _POSIX_C_SOURCE 199309L
#include <stdio.h>
#include <stdint.h>
#include <math.h>
#include <time.h>
#include "spear_lie32_checked_v01.h"
#define N 4096
#define R 200
static spear_lie32_vec3 p[N];
static spear_lie32_quat q[N];
static volatile double sink;
static double now_ns(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return (double)t.tv_sec*1e9+t.tv_nsec;}
static inline spear_lie32_quat fast_exp(spear_lie32_vec3 p){float s=fmaf(p.x,p.x,fmaf(p.y,p.y,p.z*p.z));s=fminf(s,9.869604401089358f);float s2=s*s,s4=s2*s2;float w=fmaf(fmaf(-2.54405053e-10f,s,9.67192761e-8f),s4,fmaf(fmaf(-2.17005636e-5f,s,.00260416465f),s2,fmaf(-.125f,s,1.f)));float k=fmaf(5.08821518e-9f,s4,fmaf(fmaf(-1.54758175e-6f,s,.000260407833f),s2,fmaf(-.0208333228f,s,.5f)));return (spear_lie32_quat){w,k*p.x,k*p.y,k*p.z};}
static inline float fast_phi(float w){float u=fminf(1.f,fmaxf(0.f,1.f-fabsf(w))),u2=u*u,u4=u2*u2;float a=fmaf(.267221570f,u,.666648388f),b=fmaf(.0790528208f,u,.108558923f),c=fmaf(.124410942f,u,-.0525327735f),d=fmaf(.0355573930f,u,-.0873248056f);return fmaf(fmaf(fmaf(d,u2,c),u4,fmaf(b,u2,a)),u,2.f);}
static inline spear_lie32_vec3 fast_log(spear_lie32_quat q){float k=copysignf(fast_phi(q.w),q.w);return (spear_lie32_vec3){k*q.x,k*q.y,k*q.z};}
int main(void){for(int i=0;i<N;i++){float a=(float)i/N*3.0f, b=(float)((i*13)%N)/N*6.2831853f;p[i]=(spear_lie32_vec3){a*cosf(b),a*sinf(b),0.01f*a};q[i]=fast_exp(p[i]);}for(int mode=0;mode<4;mode++){double t=now_ns(),sum=0;unsigned bad=0;for(int r=0;r<R;r++){for(int i=0;i<N;i++){int j=(i+17*r)&(N-1);if(mode==0){spear_lie32_quat o=fast_exp(p[j]);sum+=o.w+o.x;}else if(mode==1){spear_lie32_quat o;bad+=(unsigned)(spear_v01_exp(p[j],&o)!=SPEAR_V01_OK);sum+=o.w+o.x;}else if(mode==2){spear_lie32_vec3 o=fast_log(q[j]);sum+=o.x+o.y;}else{spear_lie32_vec3 o;bad+=(unsigned)(spear_v01_log(q[j],&o)!=SPEAR_V01_OK);sum+=o.x+o.y;}}}double elapsed=(now_ns()-t)/(N*(double)R);sink+=sum;printf("%s %.4f ns/op failures=%u checksum=%.9g\n",mode==0?"fast_exp":mode==1?"checked_exp":mode==2?"fast_log":"checked_log",elapsed,bad,sum);if(bad)return 1;}printf("sink %.9g\n",sink);return 0;}
