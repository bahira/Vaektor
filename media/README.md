# Media

Assets for the README and demos.

| File | What |
|---|---|
| `vaektor-character.mp4` | 4 s, 1280×720, 30 fps – hovering robot, every joint driven by `exp()` |
| `vaektor-character.gif` | looping preview for the README |
| `vaektor-spritesheet.png` | 4×3 sheet of 12 key poses, 320×320 per cell |
| `vaektor-screw-motion.mp4` | 12 s SE(3) screw motion study (torus knot) |
| `render_character.mjs` | robot renderer with bloom; self-contained |
| `render_screw.mjs` | screw-motion renderer; every frame pose is `exp()` from `release/index.cjs` |
| `filters.txt` | ffmpeg drawtext overlay chain used for the screw-motion titles |
| `logo.gif` | original VÆKTOR orbit logo |
| `vaektor-animation.gif` | compact 240×80 logo animation |
| `logos/vaektor-logo.png` / `.webp` | 240×80 wordmark, PNG and WebP |

Benchmark charts are kept with the code they belong to, not duplicated here:
`originals/VAEKTOR/benchmark-v3.1…v3.4.png` and `release/benchmark-v3.7.png`.
The full asset history lives in `originals/`.

Regenerate the character demo:

```bash
node media/render_character.mjs --frames /tmp/vaektor-char-frames
ffmpeg -framerate 30 -i /tmp/vaektor-char-frames/c_%04d.ppm -c:v libx264 \
  -pix_fmt yuv420p -crf 17 -preset slow -movflags +faststart media/vaektor-character.mp4
node media/render_character.mjs --sheet /tmp/spritesheet.ppm
ffmpeg -i /tmp/spritesheet.ppm media/vaektor-spritesheet.png
```

Regenerate:

```bash
node media/render_screw.mjs --frames /tmp/vaektor-frames
ffmpeg -framerate 30 -i /tmp/vaektor-frames/f_%04d.ppm -filter_script:v media/filters.txt \
  -c:v libx264 -pix_fmt yuv420p -crf 17 -preset slow -movflags +faststart media/vaektor-screw-motion.mp4
```

The overlay fonts (Segoe UI, Consolas) are Windows system fonts and are not
distributed here; drop them into `media/fonts_tmp/` before encoding, or remove
the overlay filters.
