#define _POSIX_C_SOURCE 199309L
#include "vaektor.h"
#include "vaektor_s1_cert.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static double now_ns(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (double)ts.tv_sec * 1e9 + (double)ts.tv_nsec;
}

static unsigned long long rng_state = 0x9E3779B97F4A7C15ULL;
static double next_u(void) {
    unsigned long long x = rng_state;
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    rng_state = x;
    return (double)(x * 2685821657736338717ULL >> 11) * (1.0 / 9007199254740992.0);
}

int main(void) {
    const int N = 50000;
    int violations = 0;
    double max_sinc_err = 0.0, max_b_err = 0.0, max_c_err = 0.0, max_exp_log_err = 0.0;

    for (int i = 0; i < N; i++) {
        double theta = (i < N / 2)
            ? (1e-6 + (0.01 - 1e-6) * next_u())
            : (0.01 + (0.5 - 0.01) * next_u());
        double ux = next_u() - 0.5, uy = next_u() - 0.5, uz = next_u() - 0.5;
        double un = sqrt(ux * ux + uy * uy + uz * uz);
        if (un < 1e-12) { ux = 1.0; uy = 0.0; uz = 0.0; un = 1.0; }
        ux /= un; uy /= un; uz /= un;

        double twist[6] = {
            (next_u() - 0.5) * 2.0,
            (next_u() - 0.5) * 2.0,
            (next_u() - 0.5) * 2.0,
            ux * theta, uy * theta, uz * theta
        };
        double pose[7], twist_rt[6];
        if (vaektor_se3_exp(twist, pose) != 0 || vaektor_se3_log(pose, twist_rt) != 0) {
            violations++;
            continue;
        }
        double rt_err = 0.0;
        for (int k = 0; k < 6; k++) {
            double d = fabs(twist_rt[k] - twist[k]);
            if (d > rt_err) rt_err = d;
        }
        if (rt_err > max_exp_log_err) max_exp_log_err = rt_err;
        if (rt_err > 1e-10) violations++;

        if (theta <= 0.01) {
            double qv = sqrt(pose[1] * pose[1] + pose[2] * pose[2] + pose[3] * pose[3]);
            double sinc_v = qv / (0.5 * theta);
            double e_sinc = fabs(sinc_v - kf_s1_sinc_half_1e2(theta));
            if (e_sinc > max_sinc_err) max_sinc_err = e_sinc;
            if (e_sinc > KF_S1_SINC_HALF_1E2_BOUND + 1e-10) violations++;
            double s = theta * theta;
            double d_ref = 1.0 / 12.0 + s / 720.0 + (s * s) / 30240.0 + (s * s * s) / 1209600.0;
            double e_d = fabs(kf_s1_inv_j_coef_1e2(theta) - d_ref);
            if (e_d > KF_S1_INV_J_COEF_1E2_BOUND + 1e-12) violations++;
        } else {
            double e_b = fabs(kf_s1_se3_B_05(theta) - (1.0 - cos(theta)) / (theta * theta));
            double e_c = fabs(kf_s1_se3_C_05(theta) - (theta - sin(theta)) / (theta * theta * theta));
            double half = 0.5 * theta;
            double d_ref = (1.0 - (half * cos(half)) / sin(half)) / (theta * theta);
            double e_d = fabs(kf_s1_inv_j_coef_05(theta) - d_ref);
            if (e_b > max_b_err) max_b_err = e_b;
            if (e_c > max_c_err) max_c_err = e_c;
            if (e_b > KF_S1_SE3_B_05_BOUND + 1e-10) violations++;
            if (e_c > KF_S1_SE3_C_05_BOUND + 1e-9) violations++;
            if (e_d > KF_S1_INV_J_COEF_05_BOUND + 1e-9) violations++;
        }
    }

    const int B = 200000;
    double tw[6] = {0.3, -0.2, 0.5, 0.12, -0.07, 0.09};
    double po[7], out[6], jac[36];
    volatile double sink = 0.0;

    double t0 = now_ns();
    for (int i = 0; i < B; i++) { tw[0] += 1e-9; vaektor_se3_exp(tw, po); sink += po[4]; }
    double exp_ns = (now_ns() - t0) / (double)B;

    t0 = now_ns();
    for (int i = 0; i < B; i++) { po[4] += 1e-9; vaektor_se3_log(po, out); sink += out[0]; }
    double log_ns = (now_ns() - t0) / (double)B;

    t0 = now_ns();
    for (int i = 0; i < B; i++) { tw[3] += 1e-9; vaektor_se3_jacobian(tw, jac); sink += jac[0]; }
    double jac_ns = (now_ns() - t0) / (double)B;

    (void)sink;
    printf("{\"repo\":\"Vaektor\",\"s1_sha256\":\"%s\",\"twists\":%d,\"violations\":%d,"
           "\"max_exp_log_err\":%.3e,\"max_sinc_1e2_err\":%.3e,\"max_b_05_err\":%.3e,\"max_c_05_err\":%.3e,"
           "\"c99_exp_ns\":%.2f,\"c99_log_ns\":%.2f,\"c99_jac_ns\":%.2f}\n",
           KF_S1_CERT_SHA256, N, violations, max_exp_log_err, max_sinc_err, max_b_err, max_c_err,
           exp_ns, log_ns, jac_ns);
    return violations == 0 ? 0 : 1;
}
