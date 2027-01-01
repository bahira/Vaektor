import os
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ART_DIR = r"C:\Users\Yuri\.gemini\antigravity\brain\0461ffba-ef8c-4959-90df-a2f8b129ff8d"
OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs", "assets"))
SCRATCH = os.path.join(ART_DIR, "scratch")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(SCRATCH, exist_ok=True)

SCENES = {
    "ca-scene-zeal-plaza.jpg": "ca_scene_zeal_plaza_sevenfold_1798831301588.jpg",
    "ca-scene-epoch-deck.jpg": "ca_scene_epoch_deck_1798831223251.jpg",
    "ca-scene-mist-village.jpg": "ca_scene_mist_village_1798831225918.jpg",
    "ca-scene-esper-sanctuary.jpg": "ca_scene_esper_sanctuary_1798831226248.jpg",
    "ca-scene-midgar-slums.jpg": "ca_scene_midgar_slums_1798831236056.jpg",
    "ca-scene-mako-core.jpg": "ca_scene_mako_core_1798831261779.jpg",
    "ca-scene-farplane-steps.jpg": "ca_scene_farplane_steps_1798831229902.jpg",
}

CHARS = {
    "ca-melchior-front.png": "ca_melchior_front_1798831260194.jpg",
    "ca-melchior-back.png": "ca_melchior_back_1798831263364.jpg",
    "ca-mog-front.png": "ca_mog_front_1798831264018.jpg",
    "ca-mog-back.png": "ca_mog_back_1798831289150.jpg",
    "ca-sentinel-front.png": "ca_sentinel_front_v3_1798831316912.jpg",
    "ca-sentinel-back.png": "ca_sentinel_back_3d_1798831313323.jpg",
    "ca-wraith-front.png": "ca_wraith_front_v2_1798831299569.jpg",
    "ca-wraith-back.png": "ca_wraith_back_1798831284638.jpg",
}


def cutout_white_bg(img_path, target_h=512, thr_high=240, thr_low=205, allow_inner_white=True, max_sat=26):
    im = Image.open(img_path).convert("RGBA")
    arr = np.array(im, dtype=np.uint8)
    h, w, _ = arr.shape
    rgb = arr[:, :, :3].astype(np.int16)
    max_c = rgb.max(axis=2)
    min_c = rgb.min(axis=2)
    sat = max_c - min_c
    # Candidate background pixels: very bright AND very low saturation
    bg_cand = (min_c >= thr_low) & (sat <= max_sat)
    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if bg_cand[0, x]:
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
            visited[y, x - 1] = True; q.append((y, x - 1))
        if x + 1 < w and not visited[y, x + 1] and bg_cand[y, x + 1]:
            visited[y, x + 1] = True; q.append((y, x + 1))
        if y > 0 and not visited[y - 1, x] and bg_cand[y - 1, x]:
            visited[y - 1, x] = True; q.append((y - 1, x))
        if y + 1 < h and not visited[y + 1, x] and bg_cand[y + 1, x]:
            visited[y + 1, x] = True; q.append((y + 1, x))

    # Also clear obvious pure-white enclosed gaps between arms & waist / legs (disabled for white-fur characters like MOG-IX!)
    if allow_inner_white:
        inner_white = (min_c >= 246) & (sat <= 12)
        bg_mask = visited | inner_white
    else:
        bg_mask = visited

    alpha = np.where(bg_mask, 0, 255).astype(np.uint8)
    # Soft anti-aliased feather ONLY on 1px boundary touching background
    from scipy.ndimage import binary_dilation
    edge = binary_dilation(bg_mask, iterations=1) & (~bg_mask)
    edge_soft = np.clip((250 - min_c) / float(250 - 185), 0.0, 1.0)
    alpha[edge] = np.where((min_c[edge] >= 210) & (sat[edge] <= 24), (edge_soft[edge] * 255).astype(np.uint8), 255)
    # Remove white color spill on semi-transparent fringe pixels
    semi = (alpha > 0) & (alpha < 255)
    if np.any(semi):
        a_f = alpha[semi].astype(np.float32)[:, None] / 255.0
        col = (arr[:, :, :3][semi].astype(np.float32) - 255.0 * (1.0 - a_f)) / np.maximum(a_f, 0.25)
        arr[:, :, :3][semi] = np.clip(col, 0, 255).astype(np.uint8)

    arr[:, :, 3] = alpha

    # Despeckle tiny isolated alpha blobs & fit cleanly to uniform portrait frame (384x512)
    ys, xs = np.where(alpha > 40)
    if len(ys) == 0:
        return Image.fromarray(arr)
    y0, y1 = int(ys.min()), int(ys.max())
    x0, x1 = int(xs.min()), int(xs.max())
    crop = Image.fromarray(arr[y0:y1 + 1, x0:x1 + 1])
    cw, ch = crop.size
    canvas_w = int(round(target_h * 0.75))  # 384x512 matching existing cast!
    canvas_h = target_h
    pad_y = int(round(canvas_h * 0.04))
    pad_x = int(round(canvas_w * 0.05))
    scale = min((canvas_w - 2 * pad_x) / max(1, cw), (canvas_h - 2 * pad_y) / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    ox = (canvas_w - nw) // 2
    oy = (canvas_h - pad_y - nh)  # Align boot soles cleanly at bottom!
    out.paste(resized, (ox, max(pad_y, oy)), resized)
    return out


def process_scene(src_path, dst_path, w=1280, h=720):
    im = Image.open(src_path).convert("RGB")
    sw, sh = im.size
    # Center-crop cleanly to 16:9 if slightly different aspect
    target_asp = w / h
    cur_asp = sw / max(1, sh)
    if cur_asp > target_asp * 1.01:
        nw = int(round(sh * target_asp))
        x0 = (sw - nw) // 2
        im = im.crop((x0, 0, x0 + nw, sh))
    elif cur_asp < target_asp * 0.99:
        nh = int(round(sw / target_asp))
        y0 = (sh - nh) // 2
        im = im.crop((0, y0, sw, y0 + nh))
    im = im.resize((w, h), Image.Resampling.LANCZOS)
    im.save(dst_path, "JPEG", quality=84, optimize=True)
    return os.path.getsize(dst_path)


def main():
    total_scenes = 0
    for dst_name, src_name in SCENES.items():
        sz = process_scene(os.path.join(ART_DIR, src_name), os.path.join(OUT_DIR, dst_name))
        total_scenes += sz
        print(f"SCENE {dst_name}: {sz // 1024} KB")

    char_imgs = []
    total_chars = 0
    for dst_name, src_name in CHARS.items():
        if "mog" in dst_name:
            out = cutout_white_bg(os.path.join(ART_DIR, src_name), target_h=512, thr_low=240, allow_inner_white=False, max_sat=9)
        else:
            out = cutout_white_bg(os.path.join(ART_DIR, src_name), target_h=512)
        fp = os.path.join(OUT_DIR, dst_name)
        out.save(fp, "PNG", optimize=True)
        sz = os.path.getsize(fp)
        total_chars += sz
        print(f"CHAR {dst_name}: {out.size[0]}x{out.size[1]} ({sz // 1024} KB)")
        char_imgs.append((dst_name, out))

    # Build visual QA contact sheet for characters on dark slate checkerboard so white halos pop out!
    sheet_w, sheet_h = 384 * 4, 512 * 2
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (28, 36, 56, 255))
    draw = ImageDraw.Draw(sheet)
    for y in range(0, sheet_h, 32):
        for x in range(0, sheet_w, 32):
            if ((x // 32) + (y // 32)) % 2 == 0:
                draw.rectangle([x, y, x + 31, y + 31], fill=(42, 54, 82, 255))
    for i, (name, cim) in enumerate(char_imgs):
        cx = (i % 4) * 384
        cy = (i // 4) * 512
        sheet.paste(cim, (cx, cy), cim)
        draw.rectangle([cx + 4, cy + 4, cx + 220, cy + 28], fill=(0, 0, 0, 180))
        draw.text((cx + 10, cy + 10), name, fill=(255, 240, 140, 255))
    cs_path = os.path.join(SCRATCH, "new-chars-contact.png")
    sheet.convert("RGB").save(cs_path, "PNG")

    # Build visual QA contact sheet for all 7 scenes
    s_sheet = Image.new("RGB", (640 * 4, 360 * 2), (10, 14, 24))
    sd = ImageDraw.Draw(s_sheet)
    for i, dst_name in enumerate(SCENES.keys()):
        sim = Image.open(os.path.join(OUT_DIR, dst_name)).resize((640, 360), Image.Resampling.LANCZOS)
        sx = (i % 4) * 640
        sy = (i // 4) * 360
        s_sheet.paste(sim, (sx, sy))
        sd.rectangle([sx + 4, sy + 4, sx + 260, sy + 28], fill=(0, 0, 0))
        sd.text((sx + 10, sy + 10), dst_name, fill=(255, 240, 140))
    ss_path = os.path.join(SCRATCH, "new-scenes-contact.jpg")
    s_sheet.save(ss_path, "JPEG", quality=88)

    print(f"TOTAL NEW SCENES: {total_scenes / 1024:.1f} KB")
    print(f"TOTAL NEW CHARS: {total_chars / 1024:.1f} KB")
    print(f"CONTACT CHARS: {cs_path}")
    print(f"CONTACT SCENES: {ss_path}")


if __name__ == "__main__":
    main()
