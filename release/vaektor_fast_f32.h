/*
 * Opt-in FP32 CSE mono-pass SE(3) coefficients & fast exponential map.
 * Adapted under MIT from bahira/superspear include/usecases/spear_se3_fused.h
 * (UC5 SE(3) CSE mono-pass fusion, |theta| <= 1 rad, ops_saved=10, 24B->16B).
 *
 * HONEST LIMIT: NOT a drop-in replacement for the certified FP64 ABI (vaektor.h).
 * Accuracy on |theta| <= 1 rad is ~1e-5..1e-6 (FP32 polynomial truncation).
 * Outside |theta| <= 1 rad, vaektor_se3_exp_fast_f32 falls back to FP32 trig.
 */
#ifndef VAEKTOR_FAST_F32_H
#define VAEKTOR_FAST_F32_H

#include <math.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

static inline void vaektor_se3_coeffs_fused_f32(
    const float *in_theta,
    float *out_b,
    float *out_c,
    float *out_d,
    size_t n
) {
    for (size_t i = 0; i < n; ++i) {
        const float t2 = in_theta[i] * in_theta[i];
        const float t4 = t2 * t2;
        out_b[i] = (0.5f - t2 * (1.0f / 24.0f)) + t4 * (1.0f / 720.0f);
        out_c[i] = ((1.0f / 6.0f) - t2 * (1.0f / 120.0f)) + t4 * (1.0f / 5040.0f);
        out_d[i] = ((1.0f / 12.0f) + t2 * (1.0f / 720.0f)) + t4 * (1.0f / 30240.0f);
    }
}

static inline void vaektor_se3_exp_fast_f32(const float twist[6], float pose[7]) {
    const float rx = twist[0], ry = twist[1], rz = twist[2];
    const float px = twist[3], py = twist[4], pz = twist[5];
    const float s = px * px + py * py + pz * pz;
    const float th = sqrtf(s);
    float B, C, k, ch;
    if (th <= 0.5f) {
        const float s2 = s * s;
        B  = (0.5f - s * (1.0f / 24.0f)) + s2 * (1.0f / 720.0f);
        C  = ((1.0f / 6.0f) - s * (1.0f / 120.0f)) + s2 * (1.0f / 5040.0f);
        k  = (0.5f - s * (1.0f / 48.0f)) + s2 * (1.0f / 3840.0f);
        ch = (1.0f - s * 0.125f) + s2 * (1.0f / 384.0f);
    } else {
        const float half = 0.5f * th;
        const float sh = sinf(half);
        ch = cosf(half);
        B  = (2.0f * sh * sh) / s;
        C  = (th - 2.0f * sh * ch) / (s * th);
        k  = sh / th;
    }
    const float ax = py * rz - pz * ry;
    const float ay = pz * rx - px * rz;
    const float az = px * ry - py * rx;
    const float bx = py * az - pz * ay;
    const float by = pz * ax - px * az;
    const float bz = px * ay - py * ax;
    pose[0] = ch;
    pose[1] = px * k;
    pose[2] = py * k;
    pose[3] = pz * k;
    pose[4] = rx + B * ax + C * bx;
    pose[5] = ry + B * ay + C * by;
    pose[6] = rz + B * az + C * bz;
}

#ifdef __cplusplus
}
#endif

#endif /* VAEKTOR_FAST_F32_H */
