#include "vaektor.h"
#include "vaektor_s1_cert.h"
#include <math.h>
#include <stddef.h>

static void cross(const double a[3], const double b[3], double o[3]) {
    o[0] = a[1] * b[2] - a[2] * b[1];
    o[1] = a[2] * b[0] - a[0] * b[2];
    o[2] = a[0] * b[1] - a[1] * b[0];
}

static int finite_n(const double *x, int n) {
    for (int i = 0; i < n; i++) if (!isfinite(x[i])) return 0;
    return 1;
}

static double abs_d(double x) { return x < 0.0 ? -x : x; }

int vaektor_se3_exp(const double in[6], double out[7]) {
    if (!in || !out || !finite_n(in, 6)) return -1;
    const double *rho = in, *p = in + 3;
    const double th = hypot(hypot(p[0], p[1]), p[2]), s = th * th;
    double B, C, k, ch;
    if (th < 1e-4) {
        B = kf_s1_se3_B_1e2(th);
        C = kf_s1_se3_C_1e2(th);
        k = 0.5 * kf_s1_sinc_half_1e2(th);
        ch = 1.0 - 0.125 * s;
    } else {
        const double half = 0.5 * th;
        const double sh = sin(half);
        ch = cos(half);
        B = (2.0 * sh * sh) / s;
        C = (th - 2.0 * sh * ch) / (s * th);
        k = sh / th;
    }
    double a[3], b[3], tmp[7];
    cross(p, rho, a);
    cross(p, a, b);
    tmp[0] = ch;
    for (int i = 0; i < 3; i++) {
        tmp[i + 1] = p[i] * k;
        tmp[i + 4] = rho[i] + B * a[i] + C * b[i];
    }
    if (!finite_n(tmp, 7)) return -2;
    for (int i = 0; i < 7; i++) out[i] = tmp[i];
    return 0;
}

int vaektor_se3_log(const double in[7], double out[6]) {
    if (!in || !out || !finite_n(in, 7)) return -1;
    double mag = abs_d(in[0]);
    for (int i = 1; i < 4; i++) {
        double a = abs_d(in[i]);
        if (a > mag) mag = a;
    }
    if (!(mag > 0.0)) return -2;
    double w = in[0] / mag;
    double q[3] = { in[1] / mag, in[2] / mag, in[3] / mag };
    double n = hypot(hypot(w, q[0]), hypot(q[1], q[2]));
    if (!(n > 0.0)) return -2;
    w /= n;
    for (int i = 0; i < 3; i++) q[i] /= n;
    /* Canonical half-turn sign matching JS (first nonzero vector component >= 0). */
    if (w < 0.0 || (w == 0.0 && (q[0] < 0.0 || (q[0] == 0.0 && (q[1] < 0.0 || (q[1] == 0.0 && q[2] < 0.0)))))) {
        w = -w;
        for (int i = 0; i < 3; i++) q[i] = -q[i];
    }
    double v = hypot(hypot(q[0], q[1]), q[2]), th = 2.0 * atan2(v, w), s = th * th;
    double scale = v < 1e-8 ? 2.0 : th / v;
    double p[3], a[3], b[3], tmp[6];
    for (int i = 0; i < 3; i++) p[i] = q[i] * scale;
    double D = (th < 1e-2) ? kf_s1_inv_j_coef_05(th) : (1.0 - 0.5 * scale * w) / s;
    cross(p, in + 4, a);
    cross(p, a, b);
    for (int i = 0; i < 3; i++) {
        tmp[i] = in[i + 4] - 0.5 * a[i] + D * b[i];
        tmp[i + 3] = p[i];
    }
    if (!finite_n(tmp, 6)) return -2;
    for (int i = 0; i < 6; i++) out[i] = tmp[i];
    return 0;
}

int vaektor_se3_exp_batch(const double *a, double *b, unsigned long n) {
    if (!a || !b) return -1;
    for (unsigned long i = 0; i < n; i++) {
        int r = vaektor_se3_exp(a + 6 * i, b + 7 * i);
        if (r) return r;
    }
    return 0;
}

int vaektor_se3_log_batch(const double *a, double *b, unsigned long n) {
    if (!a || !b) return -1;
    for (unsigned long i = 0; i < n; i++) {
        int r = vaektor_se3_log(a + 7 * i, b + 6 * i);
        if (r) return r;
    }
    return 0;
}

static void jac_blocks(const double in[6], double J3[9], double Q[9]) {
    const double *r = in, *p = in + 3;
    const double th = hypot(hypot(p[0], p[1]), p[2]), s = th * th;
    double B, c, e, d, f, g;
    if (th < 0.1) {
        const double s2 = s * s, s3 = s2 * s, s4 = s2 * s2;
        B = 0.5 - s / 24.0 + s2 / 720.0 - s3 / 40320.0 + s4 / 3628800.0;
        c = 1.0 / 6.0 - s / 120.0 + s2 / 5040.0 - s3 / 362880.0 + s4 / 39916800.0;
        e = 1.0 / 24.0 - s / 720.0 + s2 / 40320.0 - s3 / 3628800.0 + s4 / 479001600.0;
        d = 1.0 / 24.0 - s / 360.0 + s2 / 13440.0 - s3 / 907200.0 + s4 / 95800320.0;
        f = 1.0 / 120.0 - s / 2520.0 + s2 / 120960.0 - s3 / 9979200.0 + s4 / 1245404160.0;
        g = 1.0 / 720.0 - s / 20160.0 + s2 / 1209600.0 - s3 / 119750400.0 + s4 / 17435658240.0;
    } else {
        const double half = 0.5 * th, sh = sin(half), ch = cos(half);
        const double cs = 1.0 - 2.0 * sh * sh, sn = 2.0 * sh * ch;
        B = (2.0 * sh * sh) / s;
        c = (th - sn) / (s * th);
        e = (s / 2.0 - 2.0 * sh * sh) / (s * s);
        d = (2.0 * sh * sh - 0.5 * th * sn) / (s * s);
        f = (th * cs + 2.0 * th - 3.0 * sn) / (2.0 * s * s * th);
        g = (s + th * sn - 8.0 * sh * sh) / (2.0 * s * s * s);
    }
    const double A[9] = {0.0, -p[2], p[1], p[2], 0.0, -p[0], -p[1], p[0], 0.0};
    const double C[9] = {0.0, -r[2], r[1], r[2], 0.0, -r[0], -r[1], r[0], 0.0};
    const double dot = p[0] * r[0] + p[1] * r[1] + p[2] * r[2];
    const double wx = -s * r[0] - dot * p[0], wy = -s * r[1] - dot * p[1], wz = -s * r[2] - dot * p[2];
    const double H[9] = {0.0, -wz, wy, wz, 0.0, -wx, -wy, wx, 0.0};
    const double inv = 0.5 - g * s * s, eQ = e - g * s;
    for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) {
        const int o = 3 * i + j;
        const double di = (i == j) ? 1.0 : 0.0;
        const double pp = p[i] * p[j], pr = p[i] * r[j] + r[i] * p[j];
        J3[o] = di + B * A[o] + c * (pp - s * di);
        Q[o] = inv * C[o] + c * (pr - 2.0 * dot * di) + eQ * H[o] - d * dot * A[o] - 2.0 * f * dot * (pp - s * di);
    }
}

static void jac_write(double out[36], const double J3[9], const double Q[9]) {
    for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) {
        out[6 * r + c] = J3[3 * r + c];
        out[6 * r + 3 + c] = Q[3 * r + c];
        out[6 * (r + 3) + c] = 0.0;
        out[6 * (r + 3) + 3 + c] = J3[3 * r + c];
    }
}

int vaektor_se3_jacobian(const double in[6], double out[36]) {
    if (!in || !out || !finite_n(in, 6)) return -1;
    double J3[9], Q[9];
    jac_blocks(in, J3, Q);
    for (int i = 0; i < 9; i++) if (!isfinite(J3[i]) || !isfinite(Q[i])) return -2;
    jac_write(out, J3, Q);
    return 0;
}

int vaektor_se3_jacobian_inv(const double in[6], double out[36]) {
    if (!in || !out || !finite_n(in, 6)) return -1;
    double J3[9], Q[9];
    jac_blocks(in, J3, Q);
    const double *p = in + 3, th = hypot(hypot(p[0], p[1]), p[2]), s = th * th;
    double D;
    if (th < 0.1) {
        const double s2 = s * s, s3 = s2 * s, s4 = s2 * s2;
        D = 1.0 / 12.0 + s / 720.0 + s2 / 30240.0 + s3 / 1209600.0 + s4 / 47900160.0;
    } else {
        const double half = 0.5 * th, sh = sin(half), ch = cos(half);
        if (abs_d(sh) < 1e-12) return -2;
        D = (1.0 - (half * ch) / sh) / s;
    }
    if (!isfinite(D)) return -2;
    const double A[9] = {0.0, -p[2], p[1], p[2], 0.0, -p[0], -p[1], p[0], 0.0};
    double Ji[9], M[9], T[9];
    for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) {
        const double di = (i == j) ? 1.0 : 0.0;
        Ji[3 * i + j] = di - 0.5 * A[3 * i + j] + D * (p[i] * p[j] - s * di);
    }
    for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) {
        double sum = 0.0;
        for (int k = 0; k < 3; k++) sum += Ji[3 * i + k] * Q[3 * k + j];
        M[3 * i + j] = sum;
    }
    for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) {
        double sum = 0.0;
        for (int k = 0; k < 3; k++) sum += M[3 * i + k] * Ji[3 * k + j];
        T[3 * i + j] = -sum;
    }
    for (int i = 0; i < 9; i++) if (!isfinite(Ji[i]) || !isfinite(T[i])) return -2;
    for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) {
        out[6 * r + c] = Ji[3 * r + c];
        out[6 * r + 3 + c] = T[3 * r + c];
        out[6 * (r + 3) + c] = 0.0;
        out[6 * (r + 3) + 3 + c] = Ji[3 * r + c];
    }
    return 0;
}
