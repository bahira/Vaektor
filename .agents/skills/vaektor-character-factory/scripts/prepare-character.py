#!/usr/bin/env python3
"""Standalone character cutout, sole-alignment, and dark-checkerboard QA sheet helper for VÆKTOR RigMesh-3D.

Dependencies: numpy, Pillow (zero scipy requirement).
"""

import argparse
import os
from collections import deque

import numpy as np
from PIL import Image, ImageDraw


def parse_size(size_str: str) -> tuple[int, int]:
    parts = size_str.lower().split("x")
    if len(parts) != 2:
        raise argparse.ArgumentTypeError(f"Invalid --size '{size_str}', expected WxH (e.g. 384x512)")
    w, h = int(parts[0]), int(parts[1])
    if w <= 0 or h <= 0:
        raise argparse.ArgumentTypeError(f"Dimensions must be positive: '{size_str}'")
    return w, h


def dilate_4n(mask: np.ndarray) -> np.ndarray:
    """1px 4-neighbor boolean dilation using pure NumPy slicing."""
    out = mask.copy()
    out[:-1, :] |= mask[1:, :]
    out[1:, :] |= mask[:-1, :]
    out[:, :-1] |= mask[:, 1:]
    out[:, 1:] |= mask[:, :-1]
    return out


def cutout_white_bg(
    img_path: str,
    canvas_w: int = 384,
    canvas_h: int = 512,
    pad_x_frac: float = 0.05,
    pad_y_frac: float = 0.04,
    thr_low: int = 205,
    max_sat: int = 26,
    allow_inner_white: bool = True,
) -> Image.Image:
    im = Image.open(img_path).convert("RGBA")
    arr = np.array(im, dtype=np.uint8)
    h, w, _ = arr.shape
    rgb = arr[:, :, :3].astype(np.int16)
    max_c = rgb.max(axis=2)
    min_c = rgb.min(axis=2)
    sat = max_c - min_c

    # Border-seeded 4-connected BFS flood-fill over near-white low-saturation pixels
    bg_cand = (min_c >= thr_low) & (sat <= max_sat)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        if bg_cand[0, x] and not visited[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if bg_cand[h - 1, x] and not visited[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if bg_cand[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if bg_cand[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        y, x = q.popleft()
        if x > 0 and not visited[y, x - 1] and bg_cand[y, x - 1]:
            visited[y, x - 1] = True
            q.append((y, x - 1))
        if x + 1 < w and not visited[y, x + 1] and bg_cand[y, x + 1]:
            visited[y, x + 1] = True
            q.append((y, x + 1))
        if y > 0 and not visited[y - 1, x] and bg_cand[y - 1, x]:
            visited[y - 1, x] = True
            q.append((y - 1, x))
        if y + 1 < h and not visited[y + 1, x] and bg_cand[y + 1, x]:
            visited[y + 1, x] = True
            q.append((y + 1, x))

    # Optionally clear obvious enclosed pure-white gaps (disable with --no-inner-white for white fur / ivory!)
    if allow_inner_white:
        inner_white = (min_c >= 246) & (sat <= 12)
        bg_mask = visited | inner_white
    else:
        bg_mask = visited

    alpha = np.where(bg_mask, 0, 255).astype(np.uint8)

    # 1px soft anti-aliased feather strictly on foreground boundary touching background
    edge = dilate_4n(bg_mask) & (~bg_mask)
    edge_soft = np.clip((250 - min_c) / float(250 - 185), 0.0, 1.0)
    alpha[edge] = np.where((min_c[edge] >= 210) & (sat[edge] <= 24), (edge_soft[edge] * 255).astype(np.uint8), 255)

    # Strip white color spill via un-premultiplication on semi-transparent fringe pixels
    semi = (alpha > 0) & (alpha < 255)
    if np.any(semi):
        a_f = alpha[semi].astype(np.float32)[:, None] / 255.0
        col = (arr[:, :, :3][semi].astype(np.float32) - 255.0 * (1.0 - a_f)) / np.maximum(a_f, 0.25)
        arr[:, :, :3][semi] = np.clip(col, 0, 255).astype(np.uint8)

    arr[:, :, 3] = alpha

    # Tight bounding-box crop & sole-aligned normalization inside WxH canvas
    ys, xs = np.where(alpha > 40)
    if len(ys) == 0:
        return Image.fromarray(arr)
    y0, y1 = int(ys.min()), int(ys.max())
    x0, x1 = int(xs.min()), int(xs.max())
    crop = Image.fromarray(arr[y0 : y1 + 1, x0 : x1 + 1])
    cw, ch = crop.size
    pad_y = int(round(canvas_h * pad_y_frac))
    pad_x = int(round(canvas_w * pad_x_frac))
    scale = min((canvas_w - 2 * pad_x) / max(1, cw), (canvas_h - 2 * pad_y) / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    ox = (canvas_w - nw) // 2
    oy = canvas_h - pad_y - nh  # Align boot soles cleanly at bottom
    out.paste(resized, (ox, max(pad_y, oy)), resized)
    return out


def save_contact_sheet(items: list[tuple[str, Image.Image]], sheet_path: str, cell_w: int, cell_h: int) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(sheet_path)), exist_ok=True)
    cols = len(items)
    sheet_w = cell_w * cols
    sheet_h = cell_h
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (28, 36, 56, 255))
    draw = ImageDraw.Draw(sheet)
    tile = 32
    for y in range(0, sheet_h, tile):
        for x in range(0, sheet_w, tile):
            if ((x // tile) + (y // tile)) % 2 == 0:
                draw.rectangle([x, y, x + tile - 1, y + tile - 1], fill=(42, 54, 82, 255))
    for i, (label, img) in enumerate(items):
        ox = i * cell_w
        sheet.paste(img, (ox, 0), img)
        draw.rectangle([ox + 4, 4, ox + min(cell_w - 4, 240), 28], fill=(0, 0, 0, 190))
        draw.text((ox + 10, 10), label, fill=(255, 240, 140, 255))
    sheet.convert("RGB").save(sheet_path, "PNG")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Prepare dual-view front/back A-pose character RGBA PNGs for VÆKTOR RigMesh-3D."
    )
    parser.add_argument("--front", required=True, help="Input front-view image path")
    parser.add_argument("--back", default=None, help="Optional input back-view image path")
    parser.add_argument("--out-prefix", required=True, help="Output prefix (writes <prefix>-front.png and optional -back.png)")
    parser.add_argument("--size", type=parse_size, default=(384, 512), help="Target WxH canvas size (default: 384x512)")
    parser.add_argument("--pad-x", type=float, default=0.05, help="Horizontal margin fraction (default: 0.05)")
    parser.add_argument("--pad-y", type=float, default=0.04, help="Bottom/top margin fraction (default: 0.04)")
    parser.add_argument("--thr-low", type=int, default=None, help="Minimum RGB channel threshold (default: 240 w/ --no-inner-white else 205)")
    parser.add_argument("--max-sat", type=int, default=None, help="Maximum RGB channel spread (default: 9 w/ --no-inner-white else 26)")
    parser.add_argument(
        "--no-inner-white",
        action="store_true",
        help="Disable interior white-hole removal (mandatory for white-fur, ivory, or silver characters)",
    )
    parser.add_argument("--contact-sheet", default=None, help="Optional output PNG path for dark-checkerboard QA contact sheet")
    args = parser.parse_args()

    canvas_w, canvas_h = args.size
    thr_low = args.thr_low if args.thr_low is not None else (240 if args.no_inner_white else 205)
    max_sat = args.max_sat if args.max_sat is not None else (9 if args.no_inner_white else 26)
    allow_inner = not args.no_inner_white

    out_dir = os.path.dirname(os.path.abspath(args.out_prefix))
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    rendered: list[tuple[str, Image.Image]] = []
    for view, src in (("front", args.front), ("back", args.back)):
        if src is None:
            continue
        out_img = cutout_white_bg(
            src,
            canvas_w=canvas_w,
            canvas_h=canvas_h,
            pad_x_frac=args.pad_x,
            pad_y_frac=args.pad_y,
            thr_low=thr_low,
            max_sat=max_sat,
            allow_inner_white=allow_inner,
        )
        dst = f"{args.out_prefix}-{view}.png"
        out_img.save(dst, "PNG", optimize=True)
        sz_kb = os.path.getsize(dst) / 1024.0
        print(f"OK {view}: {dst} ({out_img.size[0]}x{out_img.size[1]}, {sz_kb:.1f} KB)")
        rendered.append((f"{os.path.basename(args.out_prefix)}-{view}.png", out_img))

    if args.contact_sheet and rendered:
        save_contact_sheet(rendered, args.contact_sheet, canvas_w, canvas_h)
        print(f"OK contact-sheet: {args.contact_sheet}")


if __name__ == "__main__":
    main()
