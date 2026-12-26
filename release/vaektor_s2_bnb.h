/*
 * S2 VAEKTOR-OMEGA: Header-only C99 exact SE(3) nearest-pose branch-and-bound
 * with XPv4-ADAPTIVE (< 12.5% pruning) flat fallback. Zero heap allocation.
 *
 * Lower bound proof per super-page:
 *   - Translation: Euclidean distance from query tq to AABB [tMin, tMax] <= ||t_i - tq||_2.
 *   - Rotation: geodesic angle theta(q_i, qq) = 2 * acos(|<q_i, qq>|).
 *     By triangle inequality on RP^3 = S^3 / {+-1}:
 *       theta(q_i, qq) >= max(0, theta(qc, qq) - rot_radius).
 *   - Total: lb = d_trans_lb + rot_weight * d_rot_lb <= d_exact(pose_i, query).
 */
#ifndef VAEKTOR_S2_BNB_H
#define VAEKTOR_S2_BNB_H

#include "vaektor.h"
#include <math.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    size_t start;
    size_t end;
    double t_min[3];
    double t_max[3];
    double qc[4];
    double rot_radius;
} vaektor_s2_page_t;

typedef struct {
    size_t index;
    double distance;
    size_t log_calls;
    size_t pages_pruned;
    size_t total_pages;
    int used_flat_fallback;
} vaektor_s2_result_t;

static inline double vaektor_s2_quat_angle(const double q[4], const double p[4]) {
    double dot = q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3];
    if (dot < 0.0) dot = -dot;
    if (dot > 1.0) dot = 1.0;
    return 2.0 * acos(dot);
}

static inline double vaektor_s2_geodesic_dist(
    const double query[7],
    const double target[7],
    double rot_weight
) {
    /* Relative pose a^{-1} * b */
    const double aw = query[0], ax = -query[1], ay = -query[2], az = -query[3];
    const double bw = target[0], bx = target[1], by = target[2], bz = target[3];
    const double dx = target[4] - query[4];
    const double dy = target[5] - query[5];
    const double dz = target[6] - query[6];
    const double cx = 2.0 * (ay * dz - az * dy);
    const double cy = 2.0 * (az * dx - ax * dz);
    const double cz = 2.0 * (ax * dy - ay * dx);
    double rel[7] = {
        aw * bw - ax * bx - ay * by - az * bz,
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        dx + aw * cx + (ay * cz - az * cy),
        dy + aw * cy + (az * cx - ax * cz),
        dz + aw * cz + (ax * cy - ay * cx)
    };
    double twist[6] = {0};
    (void)vaektor_se3_log(rel, twist);
    const double rot_norm = hypot(hypot(twist[3], twist[4]), twist[5]);
    return hypot(hypot(dx, dy), dz) + rot_weight * rot_norm;
}

static inline size_t vaektor_s2_build_pages(
    const double *poses,
    size_t count,
    size_t page_size,
    vaektor_s2_page_t *pages,
    size_t max_pages
) {
    if (!poses || !pages || page_size == 0 || count == 0) return 0;
    size_t npages = (count + page_size - 1) / page_size;
    if (npages > max_pages) return 0;
    for (size_t p = 0; p < npages; ++p) {
        size_t start = p * page_size;
        size_t end = start + page_size;
        if (end > count) end = count;
        vaektor_s2_page_t *pg = &pages[p];
        pg->start = start;
        pg->end = end;
        const double *p0 = poses + start * 7;
        for (int k = 0; k < 4; ++k) pg->qc[k] = p0[k];
        double qn = hypot(hypot(pg->qc[0], pg->qc[1]), hypot(pg->qc[2], pg->qc[3]));
        if (qn > 0.0) {
            for (int k = 0; k < 4; ++k) pg->qc[k] /= qn;
        }
        for (int k = 0; k < 3; ++k) {
            pg->t_min[k] = p0[4 + k];
            pg->t_max[k] = p0[4 + k];
        }
        double max_r = 0.0;
        for (size_t i = start; i < end; ++i) {
            const double *pi = poses + i * 7;
            for (int k = 0; k < 3; ++k) {
                if (pi[4 + k] < pg->t_min[k]) pg->t_min[k] = pi[4 + k];
                if (pi[4 + k] > pg->t_max[k]) pg->t_max[k] = pi[4 + k];
            }
            double q[4] = { pi[0], pi[1], pi[2], pi[3] };
            double n = hypot(hypot(q[0], q[1]), hypot(q[2], q[3]));
            if (n > 0.0) {
                for (int k = 0; k < 4; ++k) q[k] /= n;
            }
            double ang = vaektor_s2_quat_angle(pg->qc, q);
            if (ang > max_r) max_r = ang;
        }
        pg->rot_radius = max_r;
    }
    return npages;
}

static inline double vaektor_s2_page_lb(
    const vaektor_s2_page_t *pg,
    const double query[7],
    double rot_weight
) {
    double dx = query[4] < pg->t_min[0] ? pg->t_min[0] - query[4]
              : (query[4] > pg->t_max[0] ? query[4] - pg->t_max[0] : 0.0);
    double dy = query[5] < pg->t_min[1] ? pg->t_min[1] - query[5]
              : (query[5] > pg->t_max[1] ? query[5] - pg->t_max[1] : 0.0);
    double dz = query[6] < pg->t_min[2] ? pg->t_min[2] - query[6]
              : (query[6] > pg->t_max[2] ? query[6] - pg->t_max[2] : 0.0);
    double d_trans = hypot(hypot(dx, dy), dz);
    double qn = hypot(hypot(query[0], query[1]), hypot(query[2], query[3]));
    double qq[4] = { query[0], query[1], query[2], query[3] };
    if (qn > 0.0) {
        for (int k = 0; k < 4; ++k) qq[k] /= qn;
    }
    double theta_c = vaektor_s2_quat_angle(pg->qc, qq);
    double d_rot = theta_c - pg->rot_radius;
    if (d_rot < 0.0) d_rot = 0.0;
    return d_trans + rot_weight * d_rot;
}

static inline vaektor_s2_result_t vaektor_s2_nearest_pose(
    const double *poses,
    size_t count,
    const vaektor_s2_page_t *pages,
    size_t npages,
    const double query[7],
    double rot_weight,
    int adaptive
) {
    vaektor_s2_result_t res = {0, INFINITY, 0, 0, npages, 0};
    if (!poses || !query || count == 0) return res;

    if (!pages || npages == 0) {
        for (size_t i = 0; i < count; ++i) {
            double d = vaektor_s2_geodesic_dist(query, poses + i * 7, rot_weight);
            res.log_calls++;
            if (d < res.distance) { res.distance = d; res.index = i; }
        }
        return res;
    }

    /* Evaluate page 0 first to seed a tight incumbent, then branch-and-bound with
       optional XPv4-ADAPTIVE probe: if after inspecting the first half of pages
       pruning stays below 12.5%, fall back to a straight flat scan. */
    size_t probe_pages = npages >= 8 ? npages / 2 : npages;
    for (size_t step = 0; step < npages; ++step) {
        const vaektor_s2_page_t *pg = &pages[step];
        double lb = vaektor_s2_page_lb(pg, query, rot_weight);
        if (lb > res.distance + 1e-12) {
            res.pages_pruned++;
            continue;
        }
        for (size_t i = pg->start; i < pg->end; ++i) {
            double d = vaektor_s2_geodesic_dist(query, poses + i * 7, rot_weight);
            res.log_calls++;
            if (d < res.distance || (d == res.distance && i < res.index)) {
                res.distance = d;
                res.index = i;
            }
        }
        if (adaptive && step + 1 == probe_pages && npages >= 8) {
            if ((double)res.pages_pruned < 0.125 * (double)(step + 1)) {
                res.used_flat_fallback = 1;
                for (size_t rem = step + 1; rem < npages; ++rem) {
                    const vaektor_s2_page_t *rpg = &pages[rem];
                    for (size_t i = rpg->start; i < rpg->end; ++i) {
                        double d = vaektor_s2_geodesic_dist(query, poses + i * 7, rot_weight);
                        res.log_calls++;
                        if (d < res.distance || (d == res.distance && i < res.index)) {
                            res.distance = d;
                            res.index = i;
                        }
                    }
                }
                break;
            }
        }
    }
    return res;
}

#ifdef __cplusplus
}
#endif

#endif /* VAEKTOR_S2_BNB_H */
