#ifndef SPEAR_LIE32_CHECKED_V01_H
#define SPEAR_LIE32_CHECKED_V01_H
/* Experimental v0.1 checked API. Reference (double) implementation, NOT fast kernel. */
#include "spear_lie32_checked_ops.h"
typedef enum {
 SPEAR_V01_OK=0,
 SPEAR_V01_NULL_OUTPUT=1,
 SPEAR_V01_NONFINITE=2,
 SPEAR_V01_OUT_OF_DOMAIN=3,
 SPEAR_V01_NONUNIT=4
} spear_v01_status;
static inline const char *spear_v01_status_string(spear_v01_status s){
 switch(s){case SPEAR_V01_OK:return "OK";case SPEAR_V01_NULL_OUTPUT:return "NULL_OUTPUT";case SPEAR_V01_NONFINITE:return "NONFINITE";case SPEAR_V01_OUT_OF_DOMAIN:return "OUT_OF_DOMAIN";case SPEAR_V01_NONUNIT:return "NONUNIT";default:return "UNKNOWN";}
}
static inline spear_v01_status spear_v01_map(spear_lie32_status s){
 switch(s){case SPEAR_LIE32_OK:return SPEAR_V01_OK;case SPEAR_LIE32_NONFINITE:return SPEAR_V01_NONFINITE;case SPEAR_LIE32_OUT_OF_DOMAIN:return SPEAR_V01_OUT_OF_DOMAIN;case SPEAR_LIE32_NONUNIT:return SPEAR_V01_NONUNIT;default:return SPEAR_V01_OUT_OF_DOMAIN;}
}
static inline spear_v01_status spear_v01_exp(spear_lie32_vec3 p,spear_lie32_quat *out){
 if(!out)return SPEAR_V01_NULL_OUTPUT;
 return spear_v01_map(spear_lie32_exp_checked(p,out));
}
static inline spear_v01_status spear_v01_log(spear_lie32_quat q,spear_lie32_vec3 *out){
 if(!out)return SPEAR_V01_NULL_OUTPUT;
 return spear_v01_map(spear_lie32_log_checked(q,out));
}
#endif
