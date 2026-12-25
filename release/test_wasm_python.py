"""Non-Node runtime test for Vaektor: WASM header/zero-import audit + C99 ctypes cross-check (#10)."""
from __future__ import annotations

import ctypes
import math
import shutil
import subprocess
import tempfile
from pathlib import Path

REL = Path(__file__).resolve().parent


def test_wasm_magic_and_zero_imports():
    data = (REL / "vaektor.wasm").read_bytes()
    assert data[:4] == b"\x00asm", "invalid WASM magic"
    assert int.from_bytes(data[4:8], "little") == 1, "expected WASM version 1"
    # Scan section IDs: id == 2 is the Import section; zero-import WASM omits it or has count 0.
    i = 8
    while i < len(data):
        sec_id = data[i]
        i += 1
        # LEB128 section size
        size = 0
        shift = 0
        while True:
            b = data[i]
            i += 1
            size |= (b & 0x7F) << shift
            if not (b & 0x80):
                break
            shift += 7
        if sec_id == 2:
            assert data[i] == 0, "vaektor.wasm must have 0 imports"
        i += size


def test_non_node_ctypes_se3_roundtrip():
    cc = shutil.which("cc") or shutil.which("gcc")
    assert cc is not None
    with tempfile.TemporaryDirectory() as td:
        so = Path(td) / "libvaektor.so"
        subprocess.run(
            [cc, "-std=c99", "-O3", "-shared", "-fPIC", str(REL / "vaektor.c"), "-lm", "-o", str(so)],
            check=True,
        )
        lib = ctypes.CDLL(str(so))
        d6 = ctypes.c_double * 6
        d7 = ctypes.c_double * 7
        twist = d6(0.3, -0.5, 0.2, 0.1, -0.2, 0.15)
        pose = d7()
        rt = d6()
        assert lib.vaektor_se3_exp(twist, pose) == 0
        assert lib.vaektor_se3_log(pose, rt) == 0
        max_err = max(abs(rt[k] - twist[k]) for k in range(6))
        assert math.isfinite(max_err) and max_err < 1e-12
    print(f"PASS non-Node Python ctypes + WASM zero-import (max_err={max_err:.3e})")


if __name__ == "__main__":
    test_wasm_magic_and_zero_imports()
    test_non_node_ctypes_se3_roundtrip()
