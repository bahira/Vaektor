#!/usr/bin/env bash
set -euo pipefail

# Builds the VÆKTOR Physics XL WASM32 SIMD128 runtime companion:
#   - docs/vaektor-physics-xl.wasm      (freestanding 0-import WASM32 SIMD128)
#   - xl/vaektor_physics_xl.wgsl        (optional parallel WebGPU WGSL compute)
#   - docs/vaektor-physics-xl.wgsl      (GitHub Pages mirror)
#   - xl/vaektor_physics_xl.facts.json
#
# Does NOT touch frozen release/vaektor.wasm, SHA256SUMS, or xl/vaektor_se3_batch.*.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
XL_DIR="${XL_DIR:-$ROOT/../xeno-lang}"
SRC="$ROOT/xl/vaektor_physics_xl.xl"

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

out_wasm = os.path.join(root, "docs", "vaektor-physics-xl.wasm")
info = xlc.compile_wasm_binary(src, out_wasm)
assert info["imports"] == 0, f"expected 0 imports, got {info['imports']}"
assert info["has_simd128"] is True, "expected SIMD128 opcodes"

wgsl_len = 0
try:
    wgsl, _ = xlc_gpu.compile_gpu_source(src, target="wgsl")
    if "@compute @workgroup_size(64)" in wgsl and "if (_gid.x > 0u)" not in wgsl:
        for rel in ("xl/vaektor_physics_xl.wgsl", "docs/vaektor-physics-xl.wgsl"):
            with open(os.path.join(root, rel), "w", encoding="utf-8") as f:
                f.write(wgsl)
        wgsl_len = len(wgsl)
    else:
        print("WARN: WGSL emitted fallback or unexpected header; skipping WGSL emit")
except Exception as exc:
    print(f"WARN: WGSL emit skipped: {exc}")

_, _, facts = xlc.compile_source_with_facts(src, target="c")
with open(os.path.join(root, "xl", "vaektor_physics_xl.facts.json"), "w", encoding="utf-8") as f:
    json.dump(facts, f, indent=2)

print(
    f"physics_xl_build OK: wasm={info['bytes']} B imports={info['imports']} "
    f"simd128={info['has_simd128']} exports={info['exports']} wgsl={wgsl_len} B"
)
PY
