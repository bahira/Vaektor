#include <stdio.h>
#include <stdint.h>
#include <math.h>
#include "spear_lie32_se3.h"
static uint32_t seed=0x93ad5271u;
static float rnd(void){seed^=seed<<13;seed^=seed>>17;seed^=seed<<5;return (seed>>8)*(1.0f/16777216.0f);}
static double err(spear_vec3 a,spear_vec3 b){double x=(double)a.x-b.x,y=(double)a.y-b.y,z=(double)a.z-b.z;return sqrt(x*x+y*y+z*z);}
int main(void){double max_j=0,max_rho=0,max_phi=0;int n=100000;for(int i=0;i<n;i++){float x=2*rnd()-1,y=2*rnd()-1,z=2*rnd()-1;double len=sqrt((double)x*x+(double)y*y+(double)z*z);if(len<1e-8){i--;continue;}double theta=(i%5==0)?3.1415924-1e-5*rnd():(i%5==1)?1e-6*rnd():3.1415924*rnd();spear_vec3 p={(float)(theta*x/len),(float)(theta*y/len),(float)(theta*z/len)};spear_vec3 v={2*rnd()-1,2*rnd()-1,2*rnd()-1};spear_vec3 j,inv; if(spear_so3_jl_apply(p,v,&j)!=SPEAR_OK||spear_so3_jli_apply(p,j,&inv)!=SPEAR_OK)return 2;double e=err(v,inv);if(e>max_j)max_j=e;spear_se3_pose pose;spear_vec3 rho,phi;if(spear_se3_exp(v,p,&pose)!=SPEAR_OK||spear_se3_log(pose,&rho,&phi)!=SPEAR_OK)return 3;e=err(v,rho);if(e>max_rho)max_rho=e;e=err(p,phi);if(e>max_phi)max_phi=e;}spear_vec3 out={11,12,13};spear_vec3 bad={NAN,0,0};if(spear_so3_jl_apply(bad,(spear_vec3){1,2,3},&out)!=SPEAR_NONFINITE||out.x!=11)return 4;printf("n=%d max_Jinverse_J=%.9g max_SE3_rho_roundtrip=%.9g max_SE3_phi_roundtrip=%.9g\n",n,max_j,max_rho,max_phi);return max_j<2e-6&&max_rho<2e-6&&max_phi<2e-6?0:1;}
