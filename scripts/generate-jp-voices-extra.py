#!/usr/bin/env python3
"""
Generate 16 additional expressive, studio-mastered Japanese (ja-JP) voice-over
MP3 clips for CHRONO AETHER using edge-tts==7.4.3 + ffmpeg mastering chains,
bringing the full cast manifest from 64 to 80 total clips.

Outputs:
  - docs/assets/voice/<id>.mp3  (mono 24kHz 40kbps MP3, loudnorm -16 LUFS)
  - docs/chrono-aether/voice-manifest.mjs  (appends 16 entries, keeping existing 64 intact & frozen)
"""

import sys

sys.path.insert(
    0,
    r"C:\Users\Yuri\.gemini\antigravity\brain\0461ffba-ef8c-4959-90df-a2f8b129ff8d\scratch\py_edge",
)

import asyncio
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "docs" / "assets" / "voice"
MANIFEST_PATH = ROOT / "docs" / "chrono-aether" / "voice-manifest.mjs"
CONCURRENCY = 4
MIN_BYTES = 2048

# Exact same character-specific prosody + ffmpeg studio mastering chains as scripts/generate-jp-voices.py
SPEAKER_PROFILES = {
    "cael": {
        "voice": "ja-JP-KeitaNeural",
        "pitch": "+2Hz",
        "rate": "+6%",
        "af": (
            "aresample=24000,"
            "highpass=f=80,"
            "equalizer=f=220:width_type=o:width=1.2:g=1.2,"
            "equalizer=f=3200:width_type=o:width=1.4:g=2.5,"
            "aecho=0.8:0.88:18:0.12,"
            "apad=pad_dur=0.08,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
    "lyra": {
        "voice": "ja-JP-NanamiNeural",
        "pitch": "+1Hz",
        "rate": "-6%",
        "af": (
            "aresample=24000,"
            "highpass=f=90,"
            "equalizer=f=320:width_type=o:width=1.2:g=1.5,"
            "equalizer=f=4500:width_type=o:width=1.5:g=1.8,"
            "aecho=0.8:0.88:28|52:0.18|0.10,"
            "apad=pad_dur=0.14,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
    "vivi": {
        "voice": "ja-JP-NanamiNeural",
        "pitch": "+14Hz",
        "rate": "+2%",
        "af": (
            "aresample=24000,"
            "asetrate=26323,aresample=24000,atempo=0.9117,"
            "highpass=f=110,"
            "equalizer=f=2800:width_type=o:width=1.4:g=2.0,"
            "aecho=0.8:0.86:20:0.14,"
            "apad=pad_dur=0.10,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
    "garnet": {
        "voice": "ja-JP-KeitaNeural",
        "pitch": "+7Hz",
        "rate": "+12%",
        "af": (
            "aresample=24000,"
            "highpass=f=100,"
            "equalizer=f=3800:width_type=o:width=1.4:g=3.2,"
            "treble=g=2.2:f=6500,"
            "aecho=0.8:0.86:14:0.09,"
            "apad=pad_dur=0.06,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
    "melchior": {
        "voice": "ja-JP-KeitaNeural",
        "pitch": "-14Hz",
        "rate": "-9%",
        "af": (
            "aresample=24000,"
            "asetrate=23048,aresample=24000,atempo=1.0413,"
            "highpass=f=60,"
            "equalizer=f=150:width_type=o:width=1.2:g=4.0,"
            "equalizer=f=2400:width_type=o:width=1.5:g=1.4,"
            "aecho=0.8:0.88:24:0.15,"
            "apad=pad_dur=0.10,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
    "mog": {
        "voice": "ja-JP-NanamiNeural",
        "pitch": "+18Hz",
        "rate": "+12%",
        "af": (
            "aresample=24000,"
            "asetrate=26939,aresample=24000,atempo=0.8909,"
            "highpass=f=140,"
            "equalizer=f=4200:width_type=o:width=1.3:g=3.5,"
            "treble=g=2.5:f=6800,"
            "aecho=0.8:0.85:16:0.10,"
            "apad=pad_dur=0.06,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
    "lavos": {
        "voice": "ja-JP-KeitaNeural",
        "pitch": "-18Hz",
        "rate": "-16%",
        "af": (
            "aresample=24000,"
            "asetrate=22008,aresample=24000,atempo=1.0905,"
            "apad=pad_dur=0.42,"
            "equalizer=f=95:width_type=o:width=1.1:g=5.5,"
            "equalizer=f=220:width_type=o:width=1.2:g=2.8,"
            "treble=g=1.8:f=5200,"
            "aecho=0.8:0.86:55|115:0.42|0.26,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
}

# 16 new expressive Japanese JRPG lines + poetic English subtitles.
EXTRA_LINES = [
    # Parry, Item, Stagger, Revive
    ("cael_parry", "cael",
     "甘いぞ！弾き返す……今だ、反撃するッ！",
     "Too reckless! Deflected—now I counter!"),
    ("lyra_item", "lyra",
     "これで少し楽になるはずよ……受け取って！",
     "This should ease your pain... please take it!"),
    ("vivi_stagger", "vivi",
     "やったっ！敵の防御が崩れたよ……今がチャンスだーっ！",
     "Yes! Their guard shattered... now's our chance!"),
    ("garnet_parry", "garnet",
     "へっ、見切ったぜ！空賊の刃をなめるなよ！",
     "Heh, saw it coming! Don't underestimate a sky-pirate's blade!"),
    ("battle_phoenix_down", "lyra",
     "まだ終わりじゃない……不死鳥の翼よ、もう一度その瞳に光を！",
     "It's not over yet... Wings of the Phoenix, return light to those eyes!"),

    # Campfire vignettes
    ("camp_cael_lyra", "cael",
     "ライラ……お前が隣で笑ってくれるなら、どんな夜も越えていける気がするんだ。",
     "Lyra... as long as you're smiling beside me, I feel like we can cross any night."),
    ("camp_vivi_stars", "vivi",
     "ねえ、焚き火の火の粉って、空の星みたいだね……消えても、ちゃんと誰かの記憶に残るかな。",
     "Hey, the embers rising from the fire look just like stars... even when they fade, will someone remember them?"),
    ("camp_garnet_sky", "garnet",
     "戦いが終わったら、一番でっかい帆を張ってさ……誰も見たことない雲の海へ出ようぜ！",
     "When this fight's over, let's raise our biggest sail... and fly out to a sea of clouds no one's ever seen!"),
    ("camp_melchior_oath", "melchior",
     "鋼は炎と槌で鍛えられるが……本当に刃を強くするのは、守りたいと願う心だ。忘れんじゃないぞ。",
     "Steel is tempered by flame and hammer... yet it is the heart wishing to protect that truly strengthens a blade. Don't forget that."),

    # Shop & Forge
    ("shop_mog_welcome", "mog",
     "いらっしゃいませクポ！旅のお供にとびっきりの装備とポーションを揃えてるクポ！",
     "Welcome, kupo! I've stocked the finest gear and potions for your journey, kupo!"),
    ("forge_melchior_craft", "melchior",
     "よし、いい火花だ……！この結晶の力を刃に宿せば、時代を切り拓く一振りになるぞ！",
     "Aye, fine sparks...! Bind this crystal's power to the steel, and it will cleave open a new era!"),

    # Superboss Omega
    ("omega_intro", "lavos",
     "時の観測者よ……究極の兵器、オメガの前に跪け。全ての記憶を、塵へと還す。",
     "Observers of time... kneel before Omega, the ultimate weapon. I shall return all memory to dust."),
    ("omega_defeat", "lavos",
     "ありえぬ……究極の演算すら、人の儚い絆に敗れるというのか……。",
     "Impossible... even supreme calculation defeated by the fragile bond of mortals..."),

    # True Dawn Ending, New Game+, Limit Break Ready
    ("ending_true_dawn", "lyra",
     "見て、夜が明けるわ……私たちが忘れずに抱きしめた明日が、今、光になって広がっていく！",
     "Look, dawn is breaking... the tomorrow we held fast to is blooming into light!"),
    ("ngplus_echo", "cael",
     "この感覚……もう一度、あの場所へ戻ってきたのか？……なら今度は、誰一人失わずに守り抜く。",
     "This feeling... have we returned to that place once more? ...Then this time, I'll protect everyone without losing a single soul."),
    ("limit_ready", "cael",
     "結晶が共鳴している……限界突破、準備完了だ！一気に決めるぞッ！",
     "The crystal is resonating... Limit Break ready! Let's finish this in one strike!"),
]


def master_audio(raw_path: Path, out_path: Path, af: str) -> None:
    """Apply ffmpeg studio mastering chain and encode to mono 24kHz 40kbps MP3."""
    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel", "error",
        "-i", str(raw_path),
        "-af", af,
        "-ac", "1",
        "-ar", "24000",
        "-c:a", "libmp3lame",
        "-b:a", "40k",
        "-write_xing", "1",
        "-id3v2_version", "0",
        str(out_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg failed for {out_path.name}: {res.stderr.strip()}")


async def synthesize_one(
    sem: asyncio.Semaphore,
    tmp_dir: Path,
    vid: str,
    speaker: str,
    jp: str,
) -> tuple[str, int]:
    profile = SPEAKER_PROFILES[speaker]
    raw_path = tmp_dir / f"{vid}.raw.mp3"
    out_path = OUT_DIR / f"{vid}.mp3"

    async with sem:
        last_err = None
        for attempt in range(1, 4):
            try:
                comm = edge_tts.Communicate(
                    text=jp,
                    voice=profile["voice"],
                    rate=profile["rate"],
                    pitch=profile["pitch"],
                )
                await comm.save(str(raw_path))
                if not raw_path.exists() or raw_path.stat().st_size < 512:
                    raise RuntimeError(f"Raw TTS output too small for {vid}")
                await asyncio.to_thread(master_audio, raw_path, out_path, profile["af"])
                size = out_path.stat().st_size if out_path.exists() else 0
                if size <= MIN_BYTES:
                    raise RuntimeError(f"Mastered clip too small ({size} bytes) for {vid}")
                return vid, size
            except Exception as exc:
                last_err = exc
                if raw_path.exists():
                    raw_path.unlink(missing_ok=True)
                await asyncio.sleep(0.8 * attempt)
        raise RuntimeError(f"Failed {vid} after 3 attempts: {last_err}")


def append_manifest_entries() -> int:
    """Preserve all existing entries verbatim and append the 16 new entries cleanly."""
    if not MANIFEST_PATH.exists():
        raise FileNotFoundError(f"Existing manifest not found: {MANIFEST_PATH}")

    text = MANIFEST_PATH.read_text(encoding="utf-8")
    entry_re = re.compile(r'^\s*"([^"]+)":\s*Object\.freeze\(', re.MULTILINE)
    existing_ids = set(entry_re.findall(text))

    new_lines = []
    for vid, speaker, jp, en in EXTRA_LINES:
        if vid in existing_ids:
            continue
        entry = {
            "id": vid,
            "speaker": speaker,
            "url": f"./assets/voice/{vid}.mp3",
            "jp": jp,
            "en": en,
        }
        new_lines.append(f"  {json.dumps(vid)}: Object.freeze({json.dumps(entry, ensure_ascii=False)}),")

    if not new_lines:
        print("Manifest already contains all 16 extra entries; no changes needed.")
        return len(existing_ids)

    marker = "\n});"
    idx = text.rfind(marker)
    if idx == -1:
        # Handle CRLF normalized or tight ending
        idx = text.rfind("});")
        if idx == -1:
            raise ValueError("Could not find closing '});' in voice-manifest.mjs")
        updated = text[:idx].rstrip() + "\n" + "\n".join(new_lines) + "\n" + text[idx:]
    else:
        updated = text[:idx] + "\n" + "\n".join(new_lines) + text[idx:]

    # Update header comment to mention both generator scripts cleanly
    updated = updated.replace(
        "// Auto-generated by scripts/generate-jp-voices.py — do not edit by hand.",
        "// Auto-generated by scripts/generate-jp-voices.py & scripts/generate-jp-voices-extra.py — do not edit by hand.",
    )

    MANIFEST_PATH.write_text(updated, encoding="utf-8")
    return len(existing_ids) + len(new_lines)


async def main() -> int:
    if not shutil.which("ffmpeg"):
        print("ERROR: ffmpeg not found on PATH", file=sys.stderr)
        return 1

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    ids = [row[0] for row in EXTRA_LINES]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate voice IDs detected in EXTRA_LINES!")

    sem = asyncio.Semaphore(CONCURRENCY)
    tmp_dir = Path(tempfile.mkdtemp(prefix="ca_jp_vo_extra_"))
    print(f"Synthesizing {len(EXTRA_LINES)} extra Japanese voice-over clips (concurrency={CONCURRENCY})...")
    results: list[tuple[str, int]] = []
    failures: list[tuple[str, str]] = []

    try:
        tasks = [
            synthesize_one(sem, tmp_dir, vid, speaker, jp)
            for vid, speaker, jp, _ in EXTRA_LINES
        ]
        for coro in asyncio.as_completed(tasks):
            try:
                vid, size = await coro
                results.append((vid, size))
                print(f"  [OK {len(results):2d}/{len(EXTRA_LINES)}] {vid}.mp3 ({size:,} bytes)")
            except Exception as exc:
                failures.append(("unknown", str(exc)))
                print(f"  [FAIL] {exc}", file=sys.stderr)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    verified = []
    missing_or_small = []
    extra_bytes = 0
    for vid, speaker, _, _ in EXTRA_LINES:
        p = OUT_DIR / f"{vid}.mp3"
        if p.exists() and p.stat().st_size > MIN_BYTES:
            sz = p.stat().st_size
            verified.append((vid, speaker, sz))
            extra_bytes += sz
        else:
            sz = p.stat().st_size if p.exists() else -1
            missing_or_small.append((vid, sz))

    total_manifest = append_manifest_entries()
    all_mp3s = list(OUT_DIR.glob("*.mp3"))
    total_dir_bytes = sum(p.stat().st_size for p in all_mp3s)

    print("\n=== EXTRA VO SUMMARY ===")
    print(f"Extra expected:  {len(EXTRA_LINES)}")
    print(f"Extra verified:  {len(verified)} (all > {MIN_BYTES} bytes)")
    print(f"Extra size:      {extra_bytes:,} bytes ({extra_bytes / 1024:.1f} KB)")
    if verified:
        sizes = [s for _, _, s in verified]
        print(f"Min / Avg / Max: {min(sizes):,} / {int(sum(sizes) / len(sizes)):,} / {max(sizes):,} bytes")
    print(f"Total MP3 files: {len(all_mp3s)} ({total_dir_bytes:,} bytes / {total_dir_bytes / (1024 * 1024):.2f} MB)")
    print(f"Manifest count:  {total_manifest} ({MANIFEST_PATH.stat().st_size:,} bytes)")

    if missing_or_small or failures or total_manifest != 80:
        print(
            f"Failures: {len(failures)} task errors, missing/small={missing_or_small}, total_manifest={total_manifest}",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
