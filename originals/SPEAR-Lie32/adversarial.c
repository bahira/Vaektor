#define main original_main
#include "spear_lie32_test_suite.c"
#undef main
#include <float.h>
int main(void) {
  float angles[]={0.f,1e-12f,1e-6f,0.1f,3.14159265f,3.2f,6.2831853f,10.f};
  puts("angle_rad,exp_norm,roundtrip_error");
  for(unsigned i=0;i<sizeof(angles)/sizeof(angles[0]);i++) {
    float t=angles[i]; V p={t,0,0}; Q q=expq(p); V r=logq(q);
    printf("%.9g,%.9g,%.9g\n",t,sqrtf(q.w*q.w+q.x*q.x+q.y*q.y+q.z*q.z),fabsf(r.x-t));
  }
  printf("phi_NaN=%.9g phi_inf=%.9g D_NaN=%.9g\n",phi(NAN),phi(INFINITY),D(NAN));
  return 0;
}
