# Media

Assets for the README and demos.

| File | What |
|---|---|
| `vaektor-screw-motion.mp4` | 12 s, 1280×720, 30 fps – SE(3) screw motion rendered with the engine |
| `vaektor-screw-motion.gif` | 4 s preview (560 px) |
| `vaektor-screw-motion.png` | poster frame |
| `render_screw.mjs` | software rasterizer; every frame pose is `exp()` from `release/index.cjs` |
| `filters.txt` | ffmpeg drawtext overlay chain used for the titles |
| `logo.gif` | original VÆKTOR orbit logo |
| `vaektor-animation.gif` | compact 240×80 logo animation |
| `logos/vaektor-logo.png` / `.webp` | 240×80 wordmark, PNG and WebP |

Benchmark charts are kept with the code they belong to, not duplicated here:
`originals/VAEKTOR/benchmark-v3.1…v3.4.png` and `release/benchmark-v3.7.png`.
The full asset history lives in `originals/`.

Regenerate:

```bash
node media/render_screw.mjs --frames /tmp/vaektor-frames
ffmpeg -framerate 30 -i /tmp/vaektor-frames/f_%04d.ppm -filter_script:v media/filters.txt \
  -c:v libx264 -pix_fmt yuv420p -crf 17 -preset slow -movflags +faststart media/vaektor-screw-motion.mp4
```

The overlay fonts (Segoe UI, Consolas) are Windows system fonts and are not
distributed here; drop them into `media/fonts_tmp/` before encoding, or remove
the overlay filters.
