#ifndef VAEKTOR_WASM_MATH_H
#define VAEKTOR_WASM_MATH_H
double sin(double); double cos(double); double atan2(double,double); double hypot(double,double);
#define isfinite(x) __builtin_isfinite(x)
#endif
