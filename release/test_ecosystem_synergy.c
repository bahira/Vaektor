#include "vaektor.h"
#include "vaektor_fast_f32.h"
#include "vaektor_s2_bnb.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>

static unsigned long long rng_st = 0xD1B54A32D192ED03ULL;
static double rand_u(void) {
    unsigned long long z = (rng_st += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return (double)((z ^ (z >> 31)) >> 11) * (1.0 / 9007199254740992.0);
}

int main(void) {
    /* 1. Test vaektor_fast_f32.h (SuperSPEAR UC5 CSE mono-pass adaptation) */
    const size_t NF = 512;
    float thetas[512], b_out[512], c_out[512], d_out[512];
    for (size_t i = 0; i < NF; ++i) {
        thetas[i] = (i == 0) ? 0.0f : (float)(rand_u() * 2.0 - 1.0);
    }
    vaektor_se3_coeffs_fused_f32(thetas, b_out, c_out, d_out, NF);
    double max_f32_coeff_err = 0.0;
    for (size_t i = 0; i < NF; ++i) {
        double th = (double)thetas[i];
        double s = th * th;
        double br = (fabs(th) < 1e-4) ? (0.5 - s / 24.0) : (1.0 - cos(th)) / s;
        double cr = (fabs(th) < 1e-4) ? (1.0 / 6.0 - s / 120.0) : (th - sin(th)) / (s * th);
        double dr = (fabs(th) < 1e-3) ? (1.0 / 12.0 + s / 720.0) : (1.0 - th * sin(th) / (2.0 * (1.0 - cos(th)))) / s;
        double eb = fabs((double)b_out[i] - br);
        double ec = fabs((double)c_out[i] - cr);
        double ed = fabs((double)d_out[i] - dr);
        if (eb > max_f32_coeff_err) max_f32_coeff_err = eb;
        if (ec > max_f32_coeff_err) max_f32_coeff_err = ec;
        if (ed > max_f32_coeff_err) max_f32_coeff_err = ed;
        assert(isfinite(b_out[i]) && isfinite(c_out[i]) && isfinite(d_out[i]));
    }
    /* Degree-4 truncation at |theta|=1 is ~2.5e-5; require < 1e-4 */
    assert(max_f32_coeff_err < 1e-4);

    double max_exp_f32_err = 0.0;
    for (size_t i = 0; i < 200; ++i) {
        double tw64[6] = {
            rand_u() * 2.0 - 1.0, rand_u() * 2.0 - 1.0, rand_u() * 2.0 - 1.0,
            (rand_u() - 0.5) * 2.5, (rand_u() - 0.5) * 2.5, (rand_u() - 0.5) * 2.5
        };
        float tw32[6], p32[7];
        for (int k = 0; k < 6; ++k) tw32[k] = (float)tw64[k];
        double p64[7];
        assert(vaektor_se3_exp(tw64, p64) == 0);
        vaektor_se3_exp_fast_f32(tw32, p32);
        for (int k = 0; k < 7; ++k) {
            double e = fabs((double)p32[k] - p64[k]);
            if (e > max_exp_f32_err) max_exp_f32_err = e;
            assert(isfinite(p32[k]));
        }
    }
    assert(max_exp_f32_err < 1e-4);

    /* 2. Test vaektor_s2_bnb.h (S2 VAEKTOR-OMEGA + XPv4-ADAPTIVE fallback) */
    const size_t N = 1024, PS = 32, NP = N / PS;
    static double clustered[1024 * 7];
    static double uniform[1024 * 7];
    static vaektor_s2_page_t pages[32];

    for (size_t p = 0; p < NP; ++p) {
        double cx = (double)p * 5.0;
        double cy = (double)(p % 4) * 5.0;
        for (size_t j = 0; j < PS; ++j) {
            size_t idx = p * PS + j;
            double tw[6] = {
                cx + (rand_u() - 0.5) * 0.2,
                cy + (rand_u() - 0.5) * 0.2,
                (rand_u() - 0.5) * 0.2,
                0.05 * (double)(p % 5) + (rand_u() - 0.5) * 0.02,
                (rand_u() - 0.5) * 0.02,
                (rand_u() - 0.5) * 0.02
            };
            assert(vaektor_se3_exp(tw, clustered + idx * 7) == 0);
        }
    }
    size_t built = vaektor_s2_build_pages(clustered, N, PS, pages, NP);
    assert(built == NP);
    double q_clust[7];
    double qt[6] = {0.01, -0.02, 0.01, 0.01, 0.0, 0.0};
    assert(vaektor_se3_exp(qt, q_clust) == 0);

    vaektor_s2_result_t bf = vaektor_s2_nearest_pose(clustered, N, NULL, 0, q_clust, 1.0, 0);
    vaektor_s2_result_t s2 = vaektor_s2_nearest_pose(clustered, N, pages, built, q_clust, 1.0, 1);
    assert(s2.index == bf.index);
    assert(fabs(s2.distance - bf.distance) < 1e-12);
    assert(s2.pages_pruned >= 29); /* >= 90% pruned */

    /* Uniform unstructured cloud -> adaptive flat fallback, 0 recall misses */
    for (size_t i = 0; i < N; ++i) {
        double tw[6] = {
            (rand_u() - 0.5) * 20.0,
            (rand_u() - 0.5) * 20.0,
            (rand_u() - 0.5) * 20.0,
            (rand_u() - 0.5) * 3.0,
            (rand_u() - 0.5) * 3.0,
            (rand_u() - 0.5) * 3.0
        };
        assert(vaektor_se3_exp(tw, uniform + i * 7) == 0);
    }
    built = vaektor_s2_build_pages(uniform, N, PS, pages, NP);
    assert(built == NP);
    vaektor_s2_result_t bfu = vaektor_s2_nearest_pose(uniform, N, NULL, 0, q_clust, 1.0, 0);
    vaektor_s2_result_t s2u = vaektor_s2_nearest_pose(uniform, N, pages, built, q_clust, 1.0, 1);
    assert(s2u.index == bfu.index);
    assert(fabs(s2u.distance - bfu.distance) < 1e-12);

    printf("{\"fast_f32_max_coeff_err\":%.3e,\"fast_f32_max_exp_err\":%.3e,"
           "\"s2_clustered_pruned_pages\":%zu,\"s2_clustered_total_pages\":%zu,"
           "\"s2_clustered_log_calls\":%zu,\"s2_uniform_fallback\":%d,\"status\":\"PASS\"}\n",
           max_f32_coeff_err, max_exp_f32_err,
           s2.pages_pruned, s2.total_pages, s2.log_calls, s2u.used_flat_fallback);
    return 0;
}
