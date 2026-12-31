#!/usr/bin/env bash
set -euo pipefail

# Rebuilds the VÆKTOR HoloStack-3D XL multi-target artifacts from a single source:
#   - docs/vaektor-xl-holostack.wasm     (freestanding 0-import WASM32 SIMD128)
#   - xl/vaektor_holostack.wgsl          (parallel WebGPU WGSL compute @workgroup_size(64))
#   - docs/vaektor-holostack.wgsl        (GitHub Pages mirror)
#   - xl/vaektor_holostack.facts.json
# Also verifies zero-warning C99 compilation strictly outside the repository.
# Does NOT touch frozen release/vaektor.wasm or SHA256SUMS.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
XL_DIR="${XL_DIR:-$ROOT/../xeno-lang}"
SRC="$ROOT/xl/vaektor_holostack.xl"

python3 - "$XL_DIR" "$SRC" "$ROOT" <<'PY'
import json
import os
import subprocess
import sys
import tempfile

xl_dir, src_path, root = sys.argv[1], sys.argv[2], sys.argv[3]
sys.path.insert(0, xl_dir)
import xlc
import xlc_gpu

with open(src_path, "r", encoding="utf-8") as f:
    src = f.read()

out_wasm = os.path.join(root, "docs", "vaektor-xl-holostack.wasm")
info = xlc.compile_wasm_binary(src, out_wasm)
assert info["imports"] == 0, f"expected 0 imports, got {info['imports']}"
assert info["has_simd128"] is True, "expected SIMD128 opcodes"

required = [
    "memory",
    "xl_wasm_reset",
    "xl_wasm_alloc",
    "xl_holostack_pbr_maps_u32",
    "xl_holostack_tomo_scan_f32",
    "xl_holostack_tomo_smooth_v_f32",
    "xl_holostack_voxel_fill_u32",
    "xl_holostack_voxel_cull6_u32",
]
for sym in required:
    assert sym in info["exports"], f"missing export {sym} (got {info['exports']})"

wgsl, _ = xlc_gpu.compile_gpu_source(src, target="wgsl")
assert "@compute @workgroup_size(64)" in wgsl, "expected WGSL @compute @workgroup_size(64)"
assert "if (_gid.x > 0u)" not in wgsl, "unexpected WGSL serial fallback"
for sym in required[3:]:
    assert f"fn {sym}" in wgsl, f"missing WGSL entry point {sym}"

for rel in ("xl/vaektor_holostack.wgsl", "docs/vaektor-holostack.wgsl"):
    with open(os.path.join(root, rel), "w", encoding="utf-8") as f:
        f.write(wgsl)

c_src, _, facts = xlc.compile_source_with_facts(src, target="c")
with open(os.path.join(root, "xl", "vaektor_holostack.facts.json"), "w", encoding="utf-8") as f:
    json.dump(facts, f, indent=2)

# Strictly out-of-repo zero-warning C99 verification
with tempfile.TemporaryDirectory() as tmp:
    c_path = os.path.join(tmp, "vaektor_holostack.c")
    so_path = os.path.join(tmp, "vaektor_holostack.so")
    with open(c_path, "w", encoding="utf-8") as f:
        f.write(c_src)
    subprocess.run(
        [
            "gcc", "-O2", "-shared", "-fPIC", "-Wall", "-Wextra", "-Werror",
            f"-I{os.path.join(xl_dir, 'runtime')}",
            c_path, "-o", so_path, "-lm",
        ],
        check=True,
    )

print(
    f"xl_holostack_build OK: wasm={info['bytes']} B imports={info['imports']} "
    f"simd128={info['has_simd128']} exports={len(info['exports'])} wgsl={len(wgsl)} B c99=0_warnings"
)
PY
