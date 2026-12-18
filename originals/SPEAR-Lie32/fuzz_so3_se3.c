#include "spear_lie32_se3.h"
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
static void invariant(int x){if(!x)abort();}
int LLVMFuzzerTestOneInput(const uint8_t *data,size_t size){if(size<24)return 0;float a[6];memcpy(a,data,24);spear_vec3 p={a[0],a[1],a[2]},v={a[3],a[4],a[5]};spear_vec3 o={19,23,29},i={31,37,41};spear_status st=spear_so3_jl_apply(p,v,&o);if(st==SPEAR_OK){invariant(isfinite(o.x)&&isfinite(o.y)&&isfinite(o.z));spear_status st2=spear_so3_jli_apply(p,o,&i);if(st2==SPEAR_OK){invariant(isfinite(i.x)&&isfinite(i.y)&&isfinite(i.z));}}else invariant(o.x==19&&o.y==23&&o.z==29);spear_se3_pose pose;st=spear_se3_exp(v,p,&pose);if(st==SPEAR_OK){spear_vec3 rho,phi;spear_status ls=spear_se3_log(pose,&rho,&phi);if(ls==SPEAR_OK)invariant(isfinite(rho.x)&&isfinite(phi.z));}return 0;}
