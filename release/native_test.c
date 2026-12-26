#include "vaektor.h"
#include <assert.h>
#include <math.h>
#include <float.h>

int main(void) {
    double x[6] = {1., 0., 0., 0., 0., acos(-1.) / 2.}, p[7], y[6];
    assert(vaektor_se3_exp(x, p) == 0);
    assert(fabs(p[4] - 1. / x[5]) < 1e-14 && fabs(p[5] - p[4]) < 1e-14);
    assert(vaektor_se3_log(p, y) == 0);
    for (int i = 0; i < 6; i++) assert(fabs(y[i] - x[i]) < 1e-13);

    /* 6x6 left Jacobian and inverse identity check */
    double j[36], ji[36];
    assert(vaektor_se3_jacobian(x, j) == 0);
    assert(vaektor_se3_jacobian_inv(x, ji) == 0);
    for (int r = 0; r < 6; r++) for (int c = 0; c < 6; c++) {
        double s = 0;
        for (int k = 0; k < 6; k++) s += j[6 * r + k] * ji[6 * k + c];
        assert(fabs(s - (r == c ? 1. : 0.)) < 1e-12);
    }
    assert(vaektor_se3_jacobian(0, j) == -1);
    assert(vaektor_se3_jacobian_inv(0, ji) == -1);

    /* Extreme-scale quaternion normalization parity (1e-300, 1.0, 1e300) */
    const double scales[3] = {1e-300, 1.0, 1e300};
    for (int si = 0; si < 3; si++) {
        double s = scales[si];
        double qpose[7] = {s, s, 0., 0., 0., 0., 0.}, tw[6];
        assert(vaektor_se3_log(qpose, tw) == 0);
        assert(fabs(tw[3] - acos(-1.) / 2.) < 1e-13);
        assert(fabs(tw[4]) < 1e-13 && fabs(tw[5]) < 1e-13);
    }

    /* Exact theta=pi canonical sign parity (q and -q produce identical twist) */
    double p_pos[7] = {0., 1., 0., 0., 1., 2., 3.};
    double p_neg[7] = {0., -1., 0., 0., 1., 2., 3.};
    double t_pos[6], t_neg[6];
    assert(vaektor_se3_log(p_pos, t_pos) == 0);
    assert(vaektor_se3_log(p_neg, t_neg) == 0);
    for (int i = 0; i < 6; i++) assert(fabs(t_pos[i] - t_neg[i]) < 1e-14);

    /* Batch exp/log round-trip */
    double twists[12] = {
        0.1, -0.2, 0.3, 0.05, -0.04, 0.08,
        -1.0, 0.5, 0.2, 0.0, 0.0, 0.0
    };
    double poses[14], twists_rt[12];
    assert(vaektor_se3_exp_batch(twists, poses, 2) == 0);
    assert(vaektor_se3_log_batch(poses, twists_rt, 2) == 0);
    for (int i = 0; i < 12; i++) assert(fabs(twists_rt[i] - twists[i]) < 1e-13);

    /* Singular Jacobian inverse rejection at theta = 2*pi */
    double sing[6] = {0., 0., 0., 0., 0., 2.0 * acos(-1.)};
    assert(vaektor_se3_jacobian_inv(sing, ji) == -2);
    /* Zero quaternion rejection */
    double zq[7] = {0., 0., 0., 0., 1., 2., 3.};
    assert(vaektor_se3_log(zq, y) == -2);

    return 0;
}
