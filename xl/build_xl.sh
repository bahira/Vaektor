#!/usr/bin/env bash
set -euo pipefail

# Rebuilds the VÆKTOR XL v2.1.0 companion artifacts from a single source:
#   - docs/vaektor-xl-simd.wasm     (freestanding 0-import WASM32 SIMD128)
#   - xl/vaektor_swarm_f32.wgsl     (parallel WebGPU WGSL compute @workgroup_size(64))
#   - docs/vaektor-swarm-f32.wgsl   (GitHub Pages mirror)
#   - xl/vaektor_swarm_f32.facts.json
#
# Does NOT touch frozen release/vaektor.wasm or SHA256SUMS.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
XL_DIR="${XL_DIR:-$ROOT/../xeno-lang}"
SRC="$ROOT/xl/vaektor_swarm_f32.xl"

python3 - "$XL_DIR" "$SRC" "$ROOT" <<'PY'
import json
import os
import sys

xl_dir, src_path, root = sys.argv[1], sys.argv[2], sys.argv[3]
sys.path.insert(0, xl_dir)
import xlc
import xlc_gpu

with open(src_path, "r", encoding="utf-8") as f:
    src = f.read()

out_wasm = os.path.join(root, "docs", "vaektor-xl-simd.wasm")
info = xlc.compile_wasm_binary(src, out_wasm)
assert info["imports"] == 0, f"expected 0 imports, got {info['imports']}"
assert info["has_simd128"] is True, "expected SIMD128 opcodes"

wgsl, _ = xlc_gpu.compile_gpu_source(src, target="wgsl")
assert "@compute @workgroup_size(64)" in wgsl, "expected WGSL @compute @workgroup_size(64)"
assert "if (_gid.x > 0u)" not in wgsl, "unexpected WGSL serial fallback"
for rel in ("xl/vaektor_swarm_f32.wgsl", "docs/vaektor-swarm-f32.wgsl"):
    with open(os.path.join(root, rel), "w", encoding="utf-8") as f:
        f.write(wgsl)

_, _, facts = xlc.compile_source_with_facts(src, target="c")
with open(os.path.join(root, "xl", "vaektor_swarm_f32.facts.json"), "w", encoding="utf-8") as f:
    json.dump(facts, f, indent=2)

print(
    f"xl_build OK: wasm={info['bytes']} B imports={info['imports']} "
    f"simd128={info['has_simd128']} exports={info['exports']} wgsl={len(wgsl)} B"
)
PY
