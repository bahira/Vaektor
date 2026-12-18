#include <stdio.h>
#include <stdint.h>
#include <math.h>
#include <float.h>
#include "spear_lie32_se3.h"
static uint32_t seed=0x5a17d00du;
static float rnd(void){seed^=seed<<13;seed^=seed>>17;seed^=seed<<5;return (seed>>8)*(1.0f/16777216.0f);}
static void reference(double p[3],double v[3],double out[3],int inverse){
 double t2=p[0]*p[0]+p[1]*p[1]+p[2]*p[2],t=sqrt(t2);
 double A,B,D;
 if(t<1e-4){double s=t2,s2=s*s,s3=s2*s;A=.5-s/24+s2/720-s3/40320;B=1./6-s/120+s2/5040-s3/362880;D=1./12+s/720+s2/30240+s3/1209600;}
 else {A=(1-cos(t))/t2;B=(t-sin(t))/(t2*t);D=(1-t*sin(t)/(2*(1-cos(t))))/t2;}
 double c[3]={p[1]*v[2]-p[2]*v[1],p[2]*v[0]-p[0]*v[2],p[0]*v[1]-p[1]*v[0]};
 double d[3]={p[1]*c[2]-p[2]*c[1],p[2]*c[0]-p[0]*c[2],p[0]*c[1]-p[1]*c[0]};
 for(int j=0;j<3;j++)out[j]=v[j]+(inverse?-.5:A)*c[j]+(inverse?D:B)*d[j];
}
static double diff(spear_vec3 a,double b[3]){double dx=(double)a.x-b[0],dy=(double)a.y-b[1],dz=(double)a.z-b[2];return sqrt(dx*dx+dy*dy+dz*dz);}
int main(void){const int n=100000;double max_rel_j=0,max_rel_inv=0,max_rel_round=0,max_abs_j=0,max_abs_round=0;int failures=0;for(int i=0;i<n;i++){
 float x=2*rnd()-1,y=2*rnd()-1,z=2*rnd()-1;double len=sqrt((double)x*x+(double)y*y+(double)z*z);if(len<1e-8){i--;continue;}
 double theta=(i%5==0)?3.1415924-1e-5*rnd():(i%5==1)?1e-6*rnd():3.1415924*rnd();spear_vec3 p={(float)(theta*x/len),(float)(theta*y/len),(float)(theta*z/len)};
 float scale=(i%4==0)?1e6f:(i%4==1)?1e3f:(i%4==2)?1.f:1e-3f;
 spear_vec3 v={scale*(2*rnd()-1),scale*(2*rnd()-1),scale*(2*rnd()-1)};
 double pd[3]={p.x,p.y,p.z},vd[3]={v.x,v.y,v.z},rj[3],ri[3];reference(pd,vd,rj,0);reference(pd,vd,ri,1);
 spear_vec3 j,inv,back;if(spear_so3_jl_apply(p,v,&j)!=SPEAR_OK||spear_so3_jli_apply(p,v,&inv)!=SPEAR_OK||spear_so3_jli_apply(p,j,&back)!=SPEAR_OK){failures++;continue;}
 double norm=sqrt(vd[0]*vd[0]+vd[1]*vd[1]+vd[2]*vd[2]);double ej=diff(j,rj),ei=diff(inv,ri),er=diff(back,vd);double den=fmax(norm,1e-20);
 if(ej>max_abs_j)max_abs_j=ej;
 if(er>max_abs_round)max_abs_round=er;
 if(ej/den>max_rel_j)max_rel_j=ej/den;
 if(ei/den>max_rel_inv)max_rel_inv=ei/den;
 if(er/den>max_rel_round)max_rel_round=er/den;
 }
 printf("samples=%d failures=%d max_rel_J=%.9g max_rel_Jinv=%.9g max_rel_roundtrip=%.9g max_abs_J=%.9g max_abs_roundtrip=%.9g\n",n,failures,max_rel_j,max_rel_inv,max_rel_round,max_abs_j,max_abs_round);
 return failures||max_rel_j>2e-6||max_rel_inv>2e-6||max_rel_round>2e-6;
}
