#include "vaektor.h"
#include <assert.h>
#include <math.h>
int main(void) {
    double x[6] = {1.,0.,0.,0.,0.,acos(-1.)/2.}, p[7], y[6];
    assert(vaektor_se3_exp(x,p)==0);
    assert(fabs(p[4]-1./x[5])<1e-14 && fabs(p[5]-p[4])<1e-14);
    assert(vaektor_se3_log(p,y)==0);
    for(int i=0;i<6;i++) assert(fabs(y[i]-x[i])<1e-13);
    double j[36], ji[36];
    assert(vaektor_se3_jacobian(x,j)==0);
    assert(vaektor_se3_jacobian_inv(x,ji)==0);
    for(int r=0;r<6;r++)for(int c=0;c<6;c++){
        double s=0;for(int k=0;k<6;k++)s+=j[6*r+k]*ji[6*k+c];
        assert(fabs(s-(r==c?1.:0.))<1e-12);
    }
    assert(vaektor_se3_jacobian(0,j)==-1);
    assert(vaektor_se3_jacobian_inv(0,ji)==-1);
    return 0;
}
