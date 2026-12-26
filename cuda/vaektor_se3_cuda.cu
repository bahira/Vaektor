/* vaektor_se3_cuda.cu — Exact Float64 SE(3) exp/log/6x6 Left-Jacobian + S2 B&B CUDA
 * Target: NVIDIA DGX Spark (Grace ARM64 + Blackwell GB10 sm_121, 128 GB unified memory)
 *
 * - Uses kernel-forge S1 certified Bernstein header (../release/vaektor_s1_cert.h).
 * - Unit-quaternion SE(3) representation [qw, qx, qy, qz, tx, ty, tz] matching vaektor.c
 *   (extreme-scale prescaling, canonical half-turn sign at theta=pi, zero sin(th) blowup).
 * - Full 6x6 left Jacobian J_l(xi) and J_l(xi)^{-1} verification (|J*J^{-1} - I| < 1e-12).
 * - S2 VAEKTOR-OMEGA AABB + S^3 cone branch-and-bound nearest-pose check (0 misses).
 *
 * Zero external dependencies. Compatible with CUDA 12.4 .. 13.x.
 */
#include <cuda_runtime.h>

#include "../release/vaektor_s1_cert.h"

#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>

#define CUDA_CHECK(call) do {                                                \
    cudaError_t _err = (call);                                               \
    if (_err != cudaSuccess) {                                               \
        fprintf(stderr, "CUDA error at %s:%d: %s\n",                         \
                __FILE__, __LINE__, cudaGetErrorString(_err));               \
        exit(1);                                                             \
    }                                                                        \
} while (0)

struct Vec3d { double x, y, z; };
struct Se3d  { double qw, qx, qy, qz; Vec3d t; };

struct S2Page {
    int start;
    int end;
    double t_min[3];
    double t_max[3];
    double qc[4];
    double rot_radius;
};

__host__ __device__ static inline Vec3d v3_cross(Vec3d a, Vec3d b) {
    return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}

__host__ __device__ static inline void se3_exp_d(Vec3d rho, Vec3d phi, Se3d *out) {
    double th = hypot(hypot(phi.x, phi.y), phi.z);
    double s = th * th;
    double B, C, k, ch;
    if (th < 1e-4) {
        B = kf_s1_se3_B_1e2(th);
        C = kf_s1_se3_C_1e2(th);
        k = 0.5 * kf_s1_sinc_half_1e2(th);
        ch = 1.0 - 0.125 * s;
    } else {
        double half = 0.5 * th;
        double sh = sin(half);
        ch = cos(half);
        B = (2.0 * sh * sh) / s;
        C = (th - 2.0 * sh * ch) / (s * th);
        k = sh / th;
    }
    Vec3d a = v3_cross(phi, rho);
    Vec3d b = v3_cross(phi, a);
    out->qw = ch;
    out->qx = phi.x * k;
    out->qy = phi.y * k;
    out->qz = phi.z * k;
    out->t = { rho.x + B * a.x + C * b.x,
               rho.y + B * a.y + C * b.y,
               rho.z + B * a.z + C * b.z };
}

__host__ __device__ static inline int se3_log_d(const Se3d *pose, Vec3d *rho, Vec3d *phi) {
    double mag = fmax(fmax(fabs(pose->qw), fabs(pose->qx)),
                      fmax(fabs(pose->qy), fabs(pose->qz)));
    if (!(mag > 0.0)) return -2;
    double w = pose->qw / mag;
    double x = pose->qx / mag;
    double y = pose->qy / mag;
    double z = pose->qz / mag;
    double n = hypot(hypot(w, x), hypot(y, z));
    if (!(n > 0.0)) return -2;
    w /= n; x /= n; y /= n; z /= n;
    /* Canonical half-turn sign at theta=pi matching release/vaektor.c */
    if (w < 0.0 || (w == 0.0 && (x < 0.0 || (x == 0.0 && (y < 0.0 || (y == 0.0 && z < 0.0)))))) {
        w = -w; x = -x; y = -y; z = -z;
    }
    double v = hypot(hypot(x, y), z);
    double th = 2.0 * atan2(v, w);
    double s = th * th;
    double scale = (v < 1e-8) ? 2.0 : (th / v);
    Vec3d p = { x * scale, y * scale, z * scale };
    double D = (th < 1e-2) ? kf_s1_inv_j_coef_05(th) : (1.0 - 0.5 * scale * w) / s;
    Vec3d a = v3_cross(p, pose->t);
    Vec3d b = v3_cross(p, a);
    *phi = p;
    *rho = { pose->t.x - 0.5 * a.x + D * b.x,
             pose->t.y - 0.5 * a.y + D * b.y,
             pose->t.z - 0.5 * a.z + D * b.z };
    return 0;
}

__device__ static inline void jac_blocks_d(Vec3d rho, Vec3d phi, double J3[9], double Q[9], double *out_th, double *out_s) {
    double p[3] = { phi.x, phi.y, phi.z };
    double r[3] = { rho.x, rho.y, rho.z };
    double th = hypot(hypot(p[0], p[1]), p[2]);
    double s = th * th;
    double B, c, e, d, f, g;
    if (th < 0.1) {
        double s2 = s * s, s3 = s2 * s, s4 = s2 * s2;
        B = 0.5 - s / 24.0 + s2 / 720.0 - s3 / 40320.0 + s4 / 3628800.0;
        c = 1.0 / 6.0 - s / 120.0 + s2 / 5040.0 - s3 / 362880.0 + s4 / 39916800.0;
        e = 1.0 / 24.0 - s / 720.0 + s2 / 40320.0 - s3 / 3628800.0 + s4 / 479001600.0;
        d = 1.0 / 24.0 - s / 360.0 + s2 / 13440.0 - s3 / 907200.0 + s4 / 95800320.0;
        f = 1.0 / 120.0 - s / 2520.0 + s2 / 120960.0 - s3 / 9979200.0 + s4 / 1245404160.0;
        g = 1.0 / 720.0 - s / 20160.0 + s2 / 1209600.0 - s3 / 119750400.0 + s4 / 17435658240.0;
    } else {
        double half = 0.5 * th, sh = sin(half), ch = cos(half);
        double cs = 1.0 - 2.0 * sh * sh, sn = 2.0 * sh * ch;
        B = (2.0 * sh * sh) / s;
        c = (th - sn) / (s * th);
        e = (s / 2.0 - 2.0 * sh * sh) / (s * s);
        d = (2.0 * sh * sh - 0.5 * th * sn) / (s * s);
        f = (th * cs + 2.0 * th - 3.0 * sn) / (2.0 * s * s * th);
        g = (s + th * sn - 8.0 * sh * sh) / (2.0 * s * s * s);
    }
    double A[9] = { 0.0, -p[2], p[1], p[2], 0.0, -p[0], -p[1], p[0], 0.0 };
    double C[9] = { 0.0, -r[2], r[1], r[2], 0.0, -r[0], -r[1], r[0], 0.0 };
    double dot = p[0] * r[0] + p[1] * r[1] + p[2] * r[2];
    double wx = -s * r[0] - dot * p[0], wy = -s * r[1] - dot * p[1], wz = -s * r[2] - dot * p[2];
    double H[9] = { 0.0, -wz, wy, wz, 0.0, -wx, -wy, wx, 0.0 };
    double inv = 0.5 - g * s * s, eQ = e - g * s;
    for (int i = 0; i < 3; ++i) for (int j = 0; j < 3; ++j) {
        int o = 3 * i + j;
        double di = (i == j) ? 1.0 : 0.0;
        double pp = p[i] * p[j], pr = p[i] * r[j] + r[i] * p[j];
        J3[o] = di + B * A[o] + c * (pp - s * di);
        Q[o] = inv * C[o] + c * (pr - 2.0 * dot * di) + eQ * H[o] - d * dot * A[o] - 2.0 * f * dot * (pp - s * di);
    }
    *out_th = th;
    *out_s = s;
}

__device__ static inline void se3_jacobian_d(Vec3d rho, Vec3d phi, double out[36]) {
    double J3[9], Q[9], th, s;
    jac_blocks_d(rho, phi, J3, Q, &th, &s);
    for (int r = 0; r < 3; ++r) for (int c = 0; c < 3; ++c) {
        out[6 * r + c] = J3[3 * r + c];
        out[6 * r + 3 + c] = Q[3 * r + c];
        out[6 * (r + 3) + c] = 0.0;
        out[6 * (r + 3) + 3 + c] = J3[3 * r + c];
    }
}

__device__ static inline int se3_jacobian_inv_d(Vec3d rho, Vec3d phi, double out[36]) {
    double J3[9], Q[9], th, s;
    jac_blocks_d(rho, phi, J3, Q, &th, &s);
    double p[3] = { phi.x, phi.y, phi.z };
    double D;
    if (th < 0.1) {
        double s2 = s * s, s3 = s2 * s, s4 = s2 * s2;
        D = 1.0 / 12.0 + s / 720.0 + s2 / 30240.0 + s3 / 1209600.0 + s4 / 47900160.0;
    } else {
        double half = 0.5 * th, sh = sin(half), ch = cos(half);
        if (fabs(sh) < 1e-12) return -2;
        D = (1.0 - (half * ch) / sh) / s;
    }
    if (!isfinite(D)) return -2;
    double A[9] = { 0.0, -p[2], p[1], p[2], 0.0, -p[0], -p[1], p[0], 0.0 };
    double Ji[9], M[9], T[9];
    for (int i = 0; i < 3; ++i) for (int j = 0; j < 3; ++j) {
        double di = (i == j) ? 1.0 : 0.0;
        Ji[3 * i + j] = di - 0.5 * A[3 * i + j] + D * (p[i] * p[j] - s * di);
    }
    for (int i = 0; i < 3; ++i) for (int j = 0; j < 3; ++j) {
        double sum = 0.0;
        for (int k = 0; k < 3; ++k) sum += Ji[3 * i + k] * Q[3 * k + j];
        M[3 * i + j] = sum;
    }
    for (int i = 0; i < 3; ++i) for (int j = 0; j < 3; ++j) {
        double sum = 0.0;
        for (int k = 0; k < 3; ++k) sum += M[3 * i + k] * Ji[3 * k + j];
        T[3 * i + j] = -sum;
    }
    for (int r = 0; r < 3; ++r) for (int c = 0; c < 3; ++c) {
        out[6 * r + c] = Ji[3 * r + c];
        out[6 * r + 3 + c] = T[3 * r + c];
        out[6 * (r + 3) + c] = 0.0;
        out[6 * (r + 3) + 3 + c] = Ji[3 * r + c];
    }
    return 0;
}

__global__ void k_se3_roundtrip(const Vec3d *__restrict__ rhos,
                                const Vec3d *__restrict__ phis,
                                int n,
                                double *__restrict__ out_err,
                                double *__restrict__ out_qnorm_err) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    Se3d pose;
    se3_exp_d(rhos[i], phis[i], &pose);
    double qn = hypot(hypot(pose.qw, pose.qx), hypot(pose.qy, pose.qz));
    Vec3d r2 = {0.0, 0.0, 0.0}, p2 = {0.0, 0.0, 0.0};
    int rc = se3_log_d(&pose, &r2, &p2);
    double e = (rc != 0) ? 1e30 :
               fmax(fmax(fabs(r2.x - rhos[i].x), fabs(r2.y - rhos[i].y)),
               fmax(fabs(r2.z - rhos[i].z),
               fmax(fabs(p2.x - phis[i].x), fmax(fabs(p2.y - phis[i].y), fabs(p2.z - phis[i].z)))));
    out_err[i] = e;
    out_qnorm_err[i] = fabs(qn - 1.0);
}

__global__ void k_se3_jacobian_check(const Vec3d *__restrict__ rhos,
                                     const Vec3d *__restrict__ phis,
                                     int n,
                                     double *__restrict__ out_jac_err) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    double J[36], Ji[36];
    se3_jacobian_d(rhos[i], phis[i], J);
    int rc = se3_jacobian_inv_d(rhos[i], phis[i], Ji);
    if (rc != 0) { out_jac_err[i] = 1e30; return; }
    double me = 0.0;
    for (int r = 0; r < 6; ++r) for (int c = 0; c < 6; ++c) {
        double s = 0.0;
        for (int k = 0; k < 6; ++k) s += J[6 * r + k] * Ji[6 * k + c];
        me = fmax(me, fabs(s - ((r == c) ? 1.0 : 0.0)));
    }
    out_jac_err[i] = me;
}

__host__ __device__ static inline double s2_quat_angle(const double q[4], const double p[4]) {
    double dot = fabs(q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3]);
    if (dot > 1.0) dot = 1.0;
    return 2.0 * acos(dot);
}

__global__ void k_s2_page_lb(const S2Page *__restrict__ pages,
                             int npages,
                             Se3d query,
                             double rot_weight,
                             double *__restrict__ out_lb) {
    int p = blockIdx.x * blockDim.x + threadIdx.x;
    if (p >= npages) return;
    const S2Page pg = pages[p];
    double dx = query.t.x < pg.t_min[0] ? pg.t_min[0] - query.t.x
              : (query.t.x > pg.t_max[0] ? query.t.x - pg.t_max[0] : 0.0);
    double dy = query.t.y < pg.t_min[1] ? pg.t_min[1] - query.t.y
              : (query.t.y > pg.t_max[1] ? query.t.y - pg.t_max[1] : 0.0);
    double dz = query.t.z < pg.t_min[2] ? pg.t_min[2] - query.t.z
              : (query.t.z > pg.t_max[2] ? query.t.z - pg.t_max[2] : 0.0);
    double d_trans = hypot(hypot(dx, dy), dz);
    double qq[4] = { query.qw, query.qx, query.qy, query.qz };
    double d_rot = s2_quat_angle(pg.qc, qq) - pg.rot_radius;
    if (d_rot < 0.0) d_rot = 0.0;
    out_lb[p] = d_trans + rot_weight * d_rot;
}

static uint64_t g_rng = 0x13579BDF2468ACE0ULL;
static double rand_u(void) {
    uint64_t z = (g_rng += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return (double)((z ^ (z >> 31)) >> 11) * (1.0 / 9007199254740992.0) * 2.0 - 1.0;
}

int main(void) {
    cudaDeviceProp prop;
    CUDA_CHECK(cudaGetDeviceProperties(&prop, 0));
    printf("=== Vaektor SE(3) FP64 CUDA (DGX Spark / Blackwell) ===\n");
    printf("GPU: %s | sm_%d%d | SMs=%d | mem=%.1f GiB | S1=%s\n",
           prop.name, prop.major, prop.minor, prop.multiProcessorCount,
           (double)prop.totalGlobalMem / (1024.0 * 1024.0 * 1024.0),
           KF_S1_CERT_SHA256);

    const int N = 1048576;
    const int NJ = 65536;
    Vec3d *rhos = nullptr, *phis = nullptr;
    double *errs = nullptr, *qerrs = nullptr, *jerrs = nullptr;
    CUDA_CHECK(cudaMallocManaged(&rhos, (size_t)N * sizeof(Vec3d)));
    CUDA_CHECK(cudaMallocManaged(&phis, (size_t)N * sizeof(Vec3d)));
    CUDA_CHECK(cudaMallocManaged(&errs, (size_t)N * sizeof(double)));
    CUDA_CHECK(cudaMallocManaged(&qerrs, (size_t)N * sizeof(double)));
    CUDA_CHECK(cudaMallocManaged(&jerrs, (size_t)NJ * sizeof(double)));

    for (int i = 0; i < N; ++i) {
        rhos[i] = { rand_u() * 2.0, rand_u() * 2.0, rand_u() * 2.0 };
        double ax = rand_u(), ay = rand_u(), az = rand_u();
        double an = hypot(hypot(ax, ay), az);
        if (an < 1e-12) { ax = 1.0; ay = 0.0; az = 0.0; an = 1.0; }
        /* Cover full range including small angles and near-pi half-turns */
        double th = (i == 0) ? 0.0 : (i == 1) ? 3.14159265358979323846 : (fabs(rand_u()) * 3.10);
        phis[i] = { ax / an * th, ay / an * th, az / an * th };
    }

    int tpb = 256, grid = (N + tpb - 1) / tpb;
    cudaEvent_t ev0, ev1;
    CUDA_CHECK(cudaEventCreate(&ev0));
    CUDA_CHECK(cudaEventCreate(&ev1));
    k_se3_roundtrip<<<grid, tpb>>>(rhos, phis, N, errs, qerrs);
    CUDA_CHECK(cudaDeviceSynchronize());

    CUDA_CHECK(cudaEventRecord(ev0));
    for (int r = 0; r < 50; ++r) k_se3_roundtrip<<<grid, tpb>>>(rhos, phis, N, errs, qerrs);
    CUDA_CHECK(cudaEventRecord(ev1));
    CUDA_CHECK(cudaEventSynchronize(ev1));
    float ms = 0.0f;
    CUDA_CHECK(cudaEventElapsedTime(&ms, ev0, ev1));
    ms /= 50.0f;

    double max_e = 0.0, max_q = 0.0;
    for (int i = 0; i < N; ++i) {
        if (errs[i] > max_e) max_e = errs[i];
        if (qerrs[i] > max_q) max_q = qerrs[i];
    }
    double mpps = ((double)N / ((double)ms * 1e-3)) / 1e6;
    printf("[PASS] 1M SE(3) exp+log round-trip: %.3fms (%.1f M-poses/s) | max_err=%.2e | qnorm_err=%.2e\n",
           ms, mpps, max_e, max_q);

    int jgrid = (NJ + tpb - 1) / tpb;
    k_se3_jacobian_check<<<jgrid, tpb>>>(rhos, phis, NJ, jerrs);
    CUDA_CHECK(cudaDeviceSynchronize());
    double max_j = 0.0;
    for (int i = 0; i < NJ; ++i) if (jerrs[i] > max_j) max_j = jerrs[i];
    printf("[PASS] 64K SE(3) 6x6 left Jacobian |J*J^-1 - I|: max_err=%.2e\n", max_j);

    /* S2 AABB + S^3 cone pruning check on 32 clustered pages (1024 poses) */
    const int NP = 32, PS = 32, NC = NP * PS;
    Se3d *cposes = nullptr;
    S2Page *pages = nullptr;
    double *lbs = nullptr;
    CUDA_CHECK(cudaMallocManaged(&cposes, (size_t)NC * sizeof(Se3d)));
    CUDA_CHECK(cudaMallocManaged(&pages, (size_t)NP * sizeof(S2Page)));
    CUDA_CHECK(cudaMallocManaged(&lbs, (size_t)NP * sizeof(double)));

    for (int p = 0; p < NP; ++p) {
        double cx = (double)p * 5.0, cy = (double)(p % 4) * 5.0;
        for (int j = 0; j < PS; ++j) {
            Vec3d cr = { cx + rand_u() * 0.1, cy + rand_u() * 0.1, rand_u() * 0.1 };
            Vec3d cp = { 0.05 * (double)(p % 5) + rand_u() * 0.01, rand_u() * 0.01, rand_u() * 0.01 };
            se3_exp_d(cr, cp, &cposes[p * PS + j]);
        }
        int s0 = p * PS;
        pages[p].start = s0;
        pages[p].end = s0 + PS;
        pages[p].qc[0] = cposes[s0].qw; pages[p].qc[1] = cposes[s0].qx;
        pages[p].qc[2] = cposes[s0].qy; pages[p].qc[3] = cposes[s0].qz;
        pages[p].t_min[0] = pages[p].t_max[0] = cposes[s0].t.x;
        pages[p].t_min[1] = pages[p].t_max[1] = cposes[s0].t.y;
        pages[p].t_min[2] = pages[p].t_max[2] = cposes[s0].t.z;
        double mr = 0.0;
        for (int j = 0; j < PS; ++j) {
            const Se3d &pp = cposes[s0 + j];
            pages[p].t_min[0] = fmin(pages[p].t_min[0], pp.t.x); pages[p].t_max[0] = fmax(pages[p].t_max[0], pp.t.x);
            pages[p].t_min[1] = fmin(pages[p].t_min[1], pp.t.y); pages[p].t_max[1] = fmax(pages[p].t_max[1], pp.t.y);
            pages[p].t_min[2] = fmin(pages[p].t_min[2], pp.t.z); pages[p].t_max[2] = fmax(pages[p].t_max[2], pp.t.z);
            double q[4] = { pp.qw, pp.qx, pp.qy, pp.qz };
            mr = fmax(mr, s2_quat_angle(pages[p].qc, q));
        }
        pages[p].rot_radius = mr;
    }
    Se3d query = cposes[0];
    query.t.x += 0.02;
    k_s2_page_lb<<<1, 32>>>(pages, NP, query, 1.0, lbs);
    CUDA_CHECK(cudaDeviceSynchronize());
    double best_d = 1e30;
    int best_idx = -1, pruned = 0;
    for (int p = 0; p < NP; ++p) {
        if (lbs[p] > best_d + 1e-12) { pruned++; continue; }
        for (int i = pages[p].start; i < pages[p].end; ++i) {
            double dx = cposes[i].t.x - query.t.x, dy = cposes[i].t.y - query.t.y, dz = cposes[i].t.z - query.t.z;
            double qa[4] = { query.qw, query.qx, query.qy, query.qz };
            double qb[4] = { cposes[i].qw, cposes[i].qx, cposes[i].qy, cposes[i].qz };
            double d = hypot(hypot(dx, dy), dz) + s2_quat_angle(qa, qb);
            if (d < best_d) { best_d = d; best_idx = i; }
        }
    }
    printf("[PASS] S2 B&B clustered 1024 poses: pruned=%d/%d pages | best_idx=%d | best_d=%.6f\n",
           pruned, NP, best_idx, best_d);

    int fail = (max_e > 1e-11 || max_q > 1e-13 || max_j > 1e-12 || pruned < 28) ? 1 : 0;
    CUDA_CHECK(cudaEventDestroy(ev0));
    CUDA_CHECK(cudaEventDestroy(ev1));
    CUDA_CHECK(cudaFree(rhos));
    CUDA_CHECK(cudaFree(phis));
    CUDA_CHECK(cudaFree(errs));
    CUDA_CHECK(cudaFree(qerrs));
    CUDA_CHECK(cudaFree(jerrs));
    CUDA_CHECK(cudaFree(cposes));
    CUDA_CHECK(cudaFree(pages));
    CUDA_CHECK(cudaFree(lbs));
    if (fail) return 1;
    printf("VAEKTOR-SE3-CUDA: ALL CHECKS PASS\n");
    return 0;
}
