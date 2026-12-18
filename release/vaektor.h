#ifndef VAEKTOR_H
#define VAEKTOR_H
#ifdef __cplusplus
extern "C" {
#endif
#if defined(_WIN32)
#define VAEKTOR_API __declspec(dllexport)
#else
#define VAEKTOR_API __attribute__((visibility("default")))
#endif
/* Input twist [rho_x,rho_y,rho_z,phi_x,phi_y,phi_z].
   Output pose [qw,qx,qy,qz,tx,ty,tz]. Radians; right-handed. */
VAEKTOR_API int vaektor_se3_exp(const double twist[6], double pose[7]);
/* Input pose [qw,qx,qy,qz,tx,ty,tz]. Output twist [rho,phi].
   Principal logarithm (rotation magnitude <= pi). */
VAEKTOR_API int vaektor_se3_log(const double pose[7], double twist[6]);
VAEKTOR_API int vaektor_se3_exp_batch(const double *twists, double *poses, unsigned long count);
VAEKTOR_API int vaektor_se3_log_batch(const double *poses, double *twists, unsigned long count);
/* Left Jacobian J_l(xi) and its inverse, row-major 6x6 over (rho, phi). */
VAEKTOR_API int vaektor_se3_jacobian(const double twist[6], double jacobian[36]);
VAEKTOR_API int vaektor_se3_jacobian_inv(const double twist[6], double inverse[36]);
#ifdef __cplusplus
}
#endif
#endif
