#include "vaektor.h"
#include <assert.h>
#include <math.h>
int main(void) {
    double x[6] = {1.,0.,0.,0.,0.,acos(-1.)/2.}, p[7], y[6];
    assert(vaektor_se3_exp(x,p)==0);
    assert(fabs(p[4]-1./x[5])<1e-14 && fabs(p[5]-p[4])<1e-14);
    assert(vaektor_se3_log(p,y)==0);
    for(int i=0;i<6;i++) assert(fabs(y[i]-x[i])<1e-13);
    return 0;
}
