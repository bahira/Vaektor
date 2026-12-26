#include "math.h"

/* Zero-division FP64 freestanding math for vaektor.wasm (zero external imports).
 * - sin/cos: Cody-Waite 2-part PI/2 reduction + degree-17/16 Horner on [-PI/4, PI/4].
 * - atan2: 3-region reduction into |u| <= tan(PI/12) + degree-23 odd Horner polynomial.
 * - hypot: overflow/underflow-safe scaling with __builtin_sqrt.
 */

static const double PI      = 3.14159265358979323846264338327950288;
static const double HALF_PI = 1.57079632679489661923132169163975144;
static const double PI_6    = 0.52359877559829887307710723054658381;
static const double SQRT3   = 1.73205080756887729352744634150587237;
static const double TAN_P12 = 0.26794919243112270647255365849412763; /* 2 - sqrt(3) */

static const double INV_PIO2 = 6.36619772367581343076e-01;
static const double PIO2_1   = 1.57079632673412561417e+00;
static const double PIO2_1T  = 6.07710050650619224932e-11;
static const double PIO2_2   = 6.07710050630396597660e-11;
static const double PIO2_2T  = 2.02226624879595063154e-21;

static double ab(double x) { return x < 0.0 ? -x : x; }

double hypot(double x, double y) {
    if (!__builtin_isfinite(x) || !__builtin_isfinite(y)) {
        if (x == (1.0 / 0.0) || x == (-1.0 / 0.0) || y == (1.0 / 0.0) || y == (-1.0 / 0.0))
            return 1.0 / 0.0;
        return x + y;
    }
    x = ab(x);
    y = ab(y);
    if (x < y) { double t = x; x = y; y = t; }
    if (x == 0.0) return 0.0;
    double z = y / x;
    return x * __builtin_sqrt(1.0 + z * z);
}

static double sin_poly(double r) {
    double z = r * r;
    double hi = -1.66666666666666666667e-01
              + z * ( 8.33333333333333333333e-03
              + z * (-1.98412698412698412698e-04
              + z * ( 2.75573192239858906526e-06
              + z * (-2.50521083854417187751e-08
              + z * ( 1.60590438368216145994e-10
              + z * (-7.64716373181981647590e-13
              + z *   2.81145725434552076320e-15))))));
    return r + r * z * hi;
}

static double cos_poly(double r) {
    double z = r * r;
    double p =  1.38888888888888888889e-03
             + z * (-2.48015873015873015873e-05
             + z * ( 2.75573192239858906526e-07
             + z * (-2.08767569878680989792e-09
             + z * ( 1.14707455977297247139e-11
             + z * (-4.77947733238738529743e-14
             + z *   1.56192069685862264622e-16)))));
    return 1.0 - 0.5 * z + z * z * (4.16666666666666666667e-02 - z * p);
}

static double reduce_pio2(double x, int *quad) {
    /* Accurate Cody-Waite reduction for bounded SE(3) inputs; huge angles remain experimental. */
    double fn = __builtin_nearbyint(x * INV_PIO2);
    long long q = (long long)fn;
    double t = x - fn * PIO2_1;
    double w = fn * PIO2_2;
    double r = t - w;
    if (ab(r) < 1e-6 * ab(x) && ab(fn) > 0.0) {
        double y = (t - r) - w;
        r -= (fn * PIO2_2T - y);
    }
    *quad = (int)(q & 3LL);
    return r;
}

double sin(double x) {
    int q = 0;
    double r = reduce_pio2(x, &q);
    switch (q) {
        case 0:  return  sin_poly(r);
        case 1:  return  cos_poly(r);
        case 2:  return -sin_poly(r);
        default: return -cos_poly(r);
    }
}

double cos(double x) {
    int q = 0;
    double r = reduce_pio2(x, &q);
    switch (q) {
        case 0:  return  cos_poly(r);
        case 1:  return -sin_poly(r);
        case 2:  return -cos_poly(r);
        default: return  sin_poly(r);
    }
}

static double atan_small(double u) {
    /* |u| <= tan(PI/12) ~= 0.26795 => u^2 <= 0.0718; 12-term odd Horner < 3e-16 err. */
    double z = u * u;
    double p = -1.0 / 23.0;
    p = p * z + ( 1.0 / 21.0);
    p = p * z + (-1.0 / 19.0);
    p = p * z + ( 1.0 / 17.0);
    p = p * z + (-1.0 / 15.0);
    p = p * z + ( 1.0 / 13.0);
    p = p * z + (-1.0 / 11.0);
    p = p * z + ( 1.0 /  9.0);
    p = p * z + (-1.0 /  7.0);
    p = p * z + ( 1.0 /  5.0);
    p = p * z + (-1.0 /  3.0);
    return u + u * z * p;
}

static double atan_pos(double x) {
    if (x > 1.0) {
        double ix = 1.0 / x;
        if (ix > TAN_P12) {
            return HALF_PI - (PI_6 + atan_small((ix * SQRT3 - 1.0) / (SQRT3 + ix)));
        }
        return HALF_PI - atan_small(ix);
    }
    if (x > TAN_P12) {
        return PI_6 + atan_small((x * SQRT3 - 1.0) / (SQRT3 + x));
    }
    return atan_small(x);
}

double atan2(double y, double x) {
    if (x > 0.0) return y >= 0.0 ? atan_pos(y / x) : -atan_pos(-y / x);
    if (x < 0.0) return y >= 0.0 ? PI - atan_pos(-y / -x) : -PI + atan_pos(-y / -x);
    if (y > 0.0) return HALF_PI;
    if (y < 0.0) return -HALF_PI;
    return 0.0;
}
