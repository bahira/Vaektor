# VÆKTOR v1.0 Experimental — Safe WASM and batch API

## Implemented
- WASM batch exports for SE(3) Exp/Log, bounded pointers, overlap rejection, per-record statuses, and transactional per-record outputs.
- JavaScript SDK with private dynamically grown scratch memory; refreshes DataView after growth; validates input shapes; returns copies of results; independent WASM instance per SDK.
- Batched Exp/Log, plus scalar APIs. No mutable result buffer exposed to callers.

## Verified
- Clang and GCC C99 strict compile with `-Wall -Wextra -Werror`.
- Node.js batch/scalar exact parity: 20,000 Exp inputs and 19,998 Log inputs.
- Invalid pointer and overlap tests passed; two SDK instances agree.
- Native vs WASM historical binary audit remains unverified; browser execution and multithread stress remain outstanding.

## Known limitations
- WASM linear-memory pointer checks cannot protect against malicious direct calls with in-bounds pointers pointing into unrelated data; use the SDK for safe access.
- `expBatch`/`logBatch` perform a single WASM call per batch but still copy input and output arrays in JS.
- Not a stable ABI; not yet a production release.
