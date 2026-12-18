#ifndef SPEAR_LIE32_PUBLIC_H
#define SPEAR_LIE32_PUBLIC_H
/* SPEAR-Lie32 experimental v0.1 public API. C99, header-only.
   Angles in radians, principal rotation vector norm <= pi.
   Quaternion order: w,x,y,z. Not a stable binary ABI. */
#include "spear_lie32_validated_fast.h"
#ifdef __cplusplus
extern "C" {
#endif
typedef spear_lie32_vec3 spear_vec3;
typedef spear_lie32_quat spear_quat;
typedef spear_v01_status spear_status;
#define SPEAR_OK SPEAR_V01_OK
#define SPEAR_NULL_OUTPUT SPEAR_V01_NULL_OUTPUT
#define SPEAR_NONFINITE SPEAR_V01_NONFINITE
#define SPEAR_OUT_OF_DOMAIN SPEAR_V01_OUT_OF_DOMAIN
#define SPEAR_NONUNIT SPEAR_V01_NONUNIT
static inline const char *spear_status_string(spear_status s){return spear_v01_status_string(s);}
/* Unsafe: caller must validate domain and quaternion normalization. */
static inline spear_quat spear_exp_fast(spear_vec3 p){return spear_vfast_exp_kernel(p);}
static inline spear_vec3 spear_log_fast(spear_quat q){return spear_vfast_log_kernel(q);}
/* Validated polynomial, preserves *out on error. */
static inline spear_status spear_exp(spear_vec3 p,spear_quat *out){return spear_vfast_exp(p,out);}
static inline spear_status spear_log(spear_quat q,spear_vec3 *out){return spear_vfast_log(q,out);}
/* Independent double-precision transcendental reference. */
static inline spear_status spear_exp_reference(spear_vec3 p,spear_quat *out){return spear_v01_exp(p,out);}
static inline spear_status spear_log_reference(spear_quat q,spear_vec3 *out){return spear_v01_log(q,out);}
#ifdef __cplusplus
}
#endif
#endif
