#ifndef SPEAR_LIE32_CHECKED_OPS_H
#define SPEAR_LIE32_CHECKED_OPS_H
#include "spear_lie32_checked.h"
/* Checked operations are separate from the unchecked fast polynomial kernel.
   No output is modified on failure. Boundary is measured in double precision. */
static inline spear_lie32_status spear_lie32_exp_checked(spear_lie32_vec3 p, spear_lie32_quat *out) {
 if (!out) return SPEAR_LIE32_OUT_OF_DOMAIN;
 spear_lie32_status st=spear_lie32_validate_vec(p);
 if(st!=SPEAR_LIE32_OK) return st;
 double s=(double)p.x*p.x+(double)p.y*p.y+(double)p.z*p.z;
 double t=sqrt(s), h=0.5*t;
 double k=t<1e-8?0.5-s/48.0+s*s/3840.0:sin(h)/t;
 spear_lie32_quat q={(float)cos(h),(float)(k*p.x),(float)(k*p.y),(float)(k*p.z)};
 *out=q; return SPEAR_LIE32_OK;
}
static inline spear_lie32_status spear_lie32_log_checked(spear_lie32_quat q,spear_lie32_vec3 *out) {
 if (!out) return SPEAR_LIE32_OUT_OF_DOMAIN;
 spear_lie32_status st=spear_lie32_validate_quat(q);
 if(st!=SPEAR_LIE32_OK)return st;
 double v=sqrt((double)q.x*q.x+(double)q.y*q.y+(double)q.z*q.z);
 double theta=2.0*atan2(v,fabs((double)q.w));
 double k=v<1e-12?2.0:theta/v;
 if(q.w<0)k=-k;
 *out=(spear_lie32_vec3){(float)(k*q.x),(float)(k*q.y),(float)(k*q.z)};
 return SPEAR_LIE32_OK;
}
#endif
