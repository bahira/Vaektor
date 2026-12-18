#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
clang --target=wasm32 -O3 -ffreestanding -fno-builtin -nostdlib -I. -Wl,--no-entry -Wl,--export-all -Wl,--export-memory -Wl,--initial-memory=4194304 -o vaektor.wasm vaektor.c standalone_math.c
node validate_bench.cjs
