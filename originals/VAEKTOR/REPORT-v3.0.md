# VÆKTOR v3.0 — offline verification checkpoint

The v2.9 source archive was unpacked and the 20,000 deterministic numerical tests rerun successfully. Both JavaScript benchmark programs were rerun against the same generated 16,384-input dataset; their JSON outputs are included. They use different aggregation methods (median vs mean), so comparisons are exploratory, not a definitive performance ranking.

An attempt to compile the unchanged C99 kernel to WebAssembly with local clang 17 failed because the WASI C library/sysroot (math.h) is not installed. No WebAssembly performance claims are made. Next requirement: install/provide WASI SDK or an equivalent sysroot and math runtime, then implement a single warmed-up harness including WASM memory-copy costs and native C timing.
