#ifndef SPEAR_LIE32_CHECKED_H
#define SPEAR_LIE32_CHECKED_H
#include <math.h>
#define SPEAR_LIE32_PI 3.14159265358979323846f
typedef struct { float w,x,y,z; } spear_lie32_quat;
typedef struct { float x,y,z; } spear_lie32_vec3;
typedef enum { SPEAR_LIE32_OK=0, SPEAR_LIE32_NONFINITE=1, SPEAR_LIE32_OUT_OF_DOMAIN=2, SPEAR_LIE32_NONUNIT=3 } spear_lie32_status;
static inline spear_lie32_status spear_lie32_validate_vec(spear_lie32_vec3 p) {
 if(!isfinite(p.x)||!isfinite(p.y)||!isfinite(p.z))return SPEAR_LIE32_NONFINITE;
 double s=(double)p.x*p.x+(double)p.y*p.y+(double)p.z*p.z;
 return s>(double)SPEAR_LIE32_PI*SPEAR_LIE32_PI ? SPEAR_LIE32_OUT_OF_DOMAIN:SPEAR_LIE32_OK;
}
static inline spear_lie32_status spear_lie32_validate_quat(spear_lie32_quat q) {
 if(!isfinite(q.w)||!isfinite(q.x)||!isfinite(q.y)||!isfinite(q.z))return SPEAR_LIE32_NONFINITE;
 double n=(double)q.w*q.w+(double)q.x*q.x+(double)q.y*q.y+(double)q.z*q.z;
 return fabs(n-1.)>1e-5?SPEAR_LIE32_NONUNIT:SPEAR_LIE32_OK;
}
#endif
