#!/usr/bin/env python3
"""
Generate 64 expressive, studio-mastered Japanese (ja-JP) voice-over MP3 clips
for CHRONO AETHER using edge-tts==7.4.3 + ffmpeg mastering chains.

Outputs:
  - docs/assets/voice/<id>.mp3  (mono 24kHz 40kbps MP3, loudnorm -16 LUFS)
  - docs/chrono-aether/voice-manifest.mjs  (frozen VOICE_MANIFEST + getVoiceEntry)
"""

import sys

sys.path.insert(
    0,
    r"C:\Users\Yuri\.gemini\antigravity\brain\0461ffba-ef8c-4959-90df-a2f8b129ff8d\scratch\py_edge",
)

import asyncio
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import edge_tts

ROOT = Path(r"c:\Users\Yuri\Documents\VAEKTOR")
OUT_DIR = ROOT / "docs" / "assets" / "voice"
MANIFEST_PATH = ROOT / "docs" / "chrono-aether" / "voice-manifest.mjs"
CONCURRENCY = 4
MIN_BYTES = 2048

# Character-specific edge-tts prosody + ffmpeg studio mastering chains.
# All inputs are normalized to 24000 Hz before asetrate formant/pitch tuning
# and loudness-normalized to -16 LUFS / -1.5 dBTP / LRA 11.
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
        # Gentle +1.6 semitone youthful timbre filter (2^(1.6/12) = 1.096825)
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
        # Low warm chest EQ + subtle veteran weight (-0.7 st) + slight room tone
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
        # Playful bright EQ + gentle +2.0 st Moogle sparkle (2^(2/12) = 1.12246)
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
        # Deep tragic god-architect: -1.5 st gravitas + bass boost + dual-tap cathedral echo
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

# All 64 expressive Japanese JRPG lines + poetic English subtitles.
LINES = [
    # 1. Combat — Cael (7)
    ("cael_gunblade_strike", "cael",
     "逃がさない……！閃け、ガンブレード！",
     "You won't escape...! Flash, Gunblade!"),
    ("cael_gunblade_crit", "cael",
     "今だ……！引き金を引けッ！",
     "Now...! Pull the trigger!"),
    ("cael_cyclone_slash", "cael",
     "切り裂け、時の旋風……！サイクロン・スラッシュ！",
     "Tear through them, gale of time...! Cyclone-Slash!"),
    ("cael_quick_hit", "cael",
     "遅い！この一瞬を制する！",
     "Too slow! I claim this instant!"),
    ("cael_omnislash_rift", "cael",
     "全ての時を超えて……刻め、オムニスラッシュ・リフトッ！",
     "Beyond all time... Carve the rift, Omnislash Rift!"),
    ("cael_hurt", "cael",
     "くっ……！まだ、倒れるわけにはいかない！",
     "Ngh...! I can't fall here—not yet!"),
    ("cael_victory", "cael",
     "これが……俺たちの選んだ未来だ。",
     "This... is the future we chose."),

    # 2. Combat — Lyra (7)
    ("lyra_staff_light", "lyra",
     "光の祈りよ……どうか、届いて！",
     "Prayer of light... please, reach them!"),
    ("lyra_hymn_lifestream", "lyra",
     "星々の命よ、傷ついた翼を癒やして……！",
     "Life of the stars, mend these wounded wings...!"),
    ("lyra_holy_flare", "lyra",
     "聖なる裁きを……ホーリーフレア！",
     "Receive sacred judgment... Holy Flare!"),
    ("lyra_esper_trance", "lyra",
     "この胸の記憶、全て光に変えて……召喚します！",
     "Every memory in my heart, turn to light...! I summon you!"),
    ("lyra_bahamut_call", "lyra",
     "星と記憶の龍王よ……今ここに、メガフレアを！",
     "Dragon King of stars and memory... unleash Megaflare here and now!"),
    ("lyra_hurt", "lyra",
     "きゃっ……！大丈夫、まだ歌えるから……！",
     "Ah...! I'm okay, I can still sing...!"),
    ("lyra_victory", "lyra",
     "みんなが、無事でよかった……本当に。",
     "I'm so glad everyone is safe... truly."),

    # 3. Combat — Vivi (6)
    ("vivi_flare_bolt", "vivi",
     "えいっ！僕の炎、当たれーっ！",
     "Take this! Hit them, my spark!"),
    ("vivi_double_black", "vivi",
     "二つ重ねて……ダブルブラック！いくよっ！",
     "Layer two together... Double Black! Here goes!"),
    ("vivi_time_warp", "vivi",
     "針よ、急いで！みんなの時間を加速させて！",
     "Hurry, clock hands! Speed up everyone's time!"),
    ("vivi_flare_star", "vivi",
     "怖くなんかない……燃え上がれ、フレアスター！",
     "I'm not scared anymore... Burn bright, Flare Star!"),
    ("vivi_hurt", "vivi",
     "うわっ……！あたた……帽子が飛ばされちゃうよ……！",
     "Whoa...! Ouch... My hat's gonna blow off...!"),
    ("vivi_victory", "vivi",
     "や、やったよ……！僕も、みんなの役に立てたんだね！",
     "W-we did it...! I really helped everyone!"),

    # 4. Combat — Garnet (6)
    ("garnet_mug_relic", "garnet",
     "いただきだぜ！お宝も、その隙もな！",
     "I'll be taking that! Both the treasure and your guard!"),
    ("garnet_delay_buster", "garnet",
     "おいおい、順番は守ってもらおうか！",
     "Hey now, wait your turn in the timeline!"),
    ("garnet_armor_break", "garnet",
     "硬い鎧も、継ぎ目さえ見抜けば一撃だ！",
     "Even the thickest armor shatters once you spot the seam!"),
    ("garnet_grand_lethal", "garnet",
     "空を駆け抜ける双刃……受け取れ、グランドリーサル！",
     "Twin blades soaring through the sky... Take this, Grand Lethal!"),
    ("garnet_hurt", "garnet",
     "ちっ、やるじゃねぇか……！だが、まだ飛べる！",
     "Tch, not bad...! But I can still fly!"),
    ("garnet_victory", "garnet",
     "ふぅっ、いい風だな。次のお宝はどこだ？",
     "Whew, nice breeze. Where's the next treasure?"),

    # 5. Dual & Triple Techs (3)
    ("tech_x_lumina", "lyra",
     "交差する光よ、闇を照らせ！エックス・ルミナ！",
     "Crossing lights, pierce the dark! X-Lumina Slash!"),
    ("tech_pyro_renzo", "vivi",
     "カエル、僕の炎を剣に！パイロ・レンゾクケン！",
     "Cael, take my fire on your blade! Pyro-Renzokuken!"),
    ("tech_chrono_ultima", "cael",
     "七つの結晶よ、未来を照らせ！クロノ・アルティマッ！",
     "Seven crystals, illuminate our future! Chrono Ultima!"),

    # 6. Lavos-Sin Boss Combat (5)
    ("lavos_intro", "lavos",
     "よくぞ辿り着いた、忘却の子らよ。時の終焉は、すぐそこだ。",
     "Well done reaching this place, children of forgetting. The end of time is at hand."),
    ("lavos_wing_break", "lavos",
     "馬鹿な……この神の翼を、人の刃が砕くというのか……！",
     "Impossible... A mortal blade shatters the wings of a god...!"),
    ("lavos_ruin_phase", "lavos",
     "記憶は呪いだ……ならば世界ごと、静寂へ還してやろう。",
     "Memory is a curse... Then I shall return the entire world to silence."),
    ("lavos_ultimate", "lavos",
     "全ての時代よ、燃え尽きよ！絶望の光、メガフレア・ルイン！",
     "Burn to ash, every era! Light of despair—Megaflare Ruin!"),
    ("lavos_defeat", "lavos",
     "何故だ……痛みも、涙も……消せば楽になれたはずなのに……。",
     "Why...? The pain, the tears... erasing them would have brought peace..."),

    # 7. Main Story Cutscenes, Philosophical Debates & NPCs (20)
    ("story_ch1_cael_oath", "cael",
     "俺は誓う。たとえ世界が何度書き換わっても、みんなの明日を必ず守り抜く。",
     "I swear it. No matter how many times the world is rewritten, I will protect everyone's tomorrow."),
    ("story_ch1_melchior_gate", "melchior",
     "七つの結晶が軋んでおる……。時の扉の向こうで、大いなる悲鳴が聞こえるぞ。",
     "The seven crystals are groaning... Beyond the Chrono-Gate, I can hear a great lament."),
    ("story_ch1_lyra_dream", "lyra",
     "昨夜も、知らないはずの人の声を夢で見ました……。あたたかくて、胸が張り裂けそうなほど懐かしい声。",
     "Last night I dreamed again of a voice I shouldn't know... So warm, and achingly familiar."),
    ("story_ch2_garnet_sky", "garnet",
     "見ろよ、カエル！エポックの帆に光が満ちたぞ！雲の向こうまで、ひとっ飛びだ！",
     "Look at that, Cael! The Epoch's sails are brimming with light! Beyond the clouds in a single leap!"),
    ("story_ch2_cael_horizon", "cael",
     "あの水平線の先に、失われた時代が待っている。……行こう、俺たちの空へ。",
     "Beyond that horizon wait the lost eras. ...Let's go, into our sky."),
    ("story_ch3_mist_arrival", "lyra",
     "なんて深い霧……まるで、この村じゅうから音が消えてしまったみたい。",
     "What a deep mist... It's as if every sound vanished from this whole village."),
    ("story_ch3_lyra_forgetting", "lyra",
     "ねえ、聞いて……この村の人たち、愛していたはずの家族の名前さえ、思い出せないの……。",
     "Listen to me... The people of this village can't even remember the names of the families they loved..."),
    ("story_ch3_vivi_stars", "vivi",
     "僕の時間が止まっても、みんなと見た空は消えないよね……？",
     "Even when my time stops... the sky we watched together won't disappear, right?"),
    ("story_ch4_esper_truth", "lyra",
     "幻獣たちは眠っていたんじゃない……誰かが忘れてしまった想いを、結晶の中で抱き続けていたのね。",
     "The Espers weren't sleeping... They were cradling the memories someone had forgotten inside the crystal."),
    ("story_ch4_cael_remnant", "cael",
     "俺が……消された記憶から生まれた残響だって？……それでも、この鼓動は本物だ。",
     "I'm a Chrono-Remnant born from erased memories? ...Even so, this heartbeat is real."),
    ("story_ch5_midgar_ash", "garnet",
     "空が鉄の煙で覆われてる……。これが、誰かの明日を搾り取った世界の末路かよ。",
     "The sky's choked with iron smoke... So this is where a world ends when it steals tomorrow."),
    ("story_ch5_melchior_regret", "melchior",
     "すまん、カエル……。お前のその刃を鍛えたのは、ワシの取り返しのつかない過ちだったのかもしれん。",
     "Forgive me, Cael... Forging that blade of yours may have been my one unforgivable mistake."),
    ("story_ch5_garnet_vow", "garnet",
     "奪われた時代を取り戻す。空を飛ぶ自由は、誰にも譲らねぇ！",
     "We're taking back every stolen era. I won't surrender the freedom of the skies to anyone!"),
    ("story_ch6_farplane_camp", "cael",
     "焚き火の明かりの下だと、みんな変わらないな。……明日、どんな結末が待っていても、今を忘れたくない。",
     "Under the campfire's glow, none of us have changed. ...Whatever awaits tomorrow, I don't want to forget tonight."),
    ("story_ch6_lyra_answer", "lyra",
     "痛みを消すことが救いじゃない。傷ついて、泣いて、それでも誰かを愛した記憶こそが、生きる証なんだから！",
     "Erasing pain isn't salvation. Remembering how we hurt, cried, and still loved one another—that is proof we lived!"),
    ("story_ch6_lavos_mercy", "lavos",
     "嘆きを忘れた魂に、涙はない。記憶を奪うことは滅びではない……それは、神が与えうる最大の慈悲なのだ。",
     "A soul that forgets sorrow sheds no tears. Stripping away memory is not ruin... it is the greatest mercy a god can bestow."),
    ("story_epilogue_cael", "cael",
     "風が、変わったな。……さあ、帰ろう。俺たちの、新しい明日へ。",
     "The wind has changed. ...Come on, let's go home. To our brand new tomorrow."),
    ("npc_melchior_greet", "melchior",
     "おお、来たか。ガンブレードの調子はどうだ？時の扉はいつでもお前たちを待っておるぞ。",
     "Ah, there you are. How's the Gunblade holding up? The Chrono-Gate awaits whenever you're ready."),
    ("npc_mog_greet", "mog",
     "ようこそクポ！マテリアとジャンクションの準備はバッチリかクポ？",
     "Welcome, kupo! Are your Materia and Junctions all tuned up, kupo?"),
    ("npc_mog_hint", "mog",
     "ボスに挑む前に、光のドローポイントとスフィア盤を忘れないでねクポ！",
     "Before challenging the boss, don't forget the glowing Draw Points and the Sphere Grid, kupo!"),

    # 8. 4 Emotional Side Quests (10)
    ("sq_letter_start", "lyra",
     "霧の中に落ちていた、届かなかった手紙……書いてある名前はかすれてるけど、想いはまだ温かいわ。",
     "An unsent letter left in the mist... The name has faded, yet the feeling inside is still warm."),
    ("sq_letter_end", "lyra",
     "もう誰が書いたかもわからない。でも……ありがとうって、確かに届いた気がするの。",
     "Nobody remembers who wrote it anymore. Still... I feel certain that 'thank you' finally arrived."),
    ("sq_furnace_start", "vivi",
     "あの灰の炉の奥に、まだ小さく震えている火があるんだ……。放っておけないよ。",
     "Deep inside that ash furnace, there's a tiny flame still trembling... I can't just leave it behind."),
    ("sq_furnace_end", "vivi",
     "見て、灯が笑顔みたいに揺れてる。どんなに短くても、燃えた時間は消えないんだね。",
     "Look, the flame dances like it's smiling. No matter how brief, the time it burned will never fade."),
    ("sq_skies_start", "garnet",
     "七つの空域を全部地図に刻むぜ！誰にも見つけられなかった景色が、俺たちを待ってる！",
     "Let's chart all seven skies! Sights no one else has ever found are waiting for us!"),
    ("sq_skies_end", "garnet",
     "七つ目の空、見届けたぜ……。へへっ、これぞ空賊の最高の名誉だ！",
     "We beheld the seventh sky... Heh, now that's the finest honor a sky-pirate could ask for!"),
    ("sq_trigger_start", "melchior",
     "初めて引き金に刃を刻んだあの日……ワシは、お前を戦わせるつもりじゃなかったんだ。",
     "The day I first forged a trigger onto that blade... I never meant to send you into war."),
    ("sq_trigger_end", "cael",
     "メルキオール、もう悔やまないでくれ。この引き金は、誰かを奪うためじゃない……明日を守るために引く。",
     "Don't regret it anymore, Melchior. I don't pull this trigger to take—I pull it to protect tomorrow."),
    ("sky_discovery_ping", "garnet",
     "おっ！すげぇ、新しい空の発見だぜ！地図に書き込まなきゃな！",
     "Whoa! Amazing, a brand new sky discovery! Gotta mark it on the chart!"),
    ("chest_rare", "mog",
     "やったークポ！ピッカピカのレアなお宝を見つけたクポ！",
     "Hooray, kupo! You found a shiny rare treasure, kupo!"),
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


def write_manifest() -> None:
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "// Auto-generated by scripts/generate-jp-voices.py — do not edit by hand.",
        "// Studio-mastered ja-JP voice-over manifest for CHRONO AETHER.",
        "",
        "export const VOICE_MANIFEST = Object.freeze({",
    ]
    for vid, speaker, jp, en in LINES:
        entry = {
            "id": vid,
            "speaker": speaker,
            "url": f"./assets/voice/{vid}.mp3",
            "jp": jp,
            "en": en,
        }
        lines.append(f"  {json.dumps(vid)}: Object.freeze({json.dumps(entry, ensure_ascii=False)}),")
    lines.extend([
        "});",
        "",
        "export function getVoiceEntry(id) {",
        "  if (!id || typeof id !== 'string') return null;",
        "  return Object.prototype.hasOwnProperty.call(VOICE_MANIFEST, id) ? VOICE_MANIFEST[id] : null;",
        "}",
        "",
    ])
    MANIFEST_PATH.write_text("\n".join(lines), encoding="utf-8")


async def main() -> int:
    if not shutil.which("ffmpeg"):
        print("ERROR: ffmpeg not found on PATH", file=sys.stderr)
        return 1

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # Verify unique IDs
    ids = [row[0] for row in LINES]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate voice IDs detected!")

    sem = asyncio.Semaphore(CONCURRENCY)
    tmp_dir = Path(tempfile.mkdtemp(prefix="ca_jp_vo_"))
    print(f"Synthesizing {len(LINES)} Japanese voice-over clips (concurrency={CONCURRENCY})...")
    results: list[tuple[str, int]] = []
    failures: list[tuple[str, str]] = []

    try:
        tasks = [
            synthesize_one(sem, tmp_dir, vid, speaker, jp)
            for vid, speaker, jp, _ in LINES
        ]
        for coro in asyncio.as_completed(tasks):
            try:
                vid, size = await coro
                results.append((vid, size))
                print(f"  [OK {len(results):2d}/{len(LINES)}] {vid}.mp3 ({size:,} bytes)")
            except Exception as exc:
                failures.append(("unknown", str(exc)))
                print(f"  [FAIL] {exc}", file=sys.stderr)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    # Final verification of every expected MP3 > 2 KB
    verified = []
    missing_or_small = []
    total_bytes = 0
    for vid, speaker, _, _ in LINES:
        p = OUT_DIR / f"{vid}.mp3"
        if p.exists() and p.stat().st_size > MIN_BYTES:
            sz = p.stat().st_size
            verified.append((vid, speaker, sz))
            total_bytes += sz
        else:
            sz = p.stat().st_size if p.exists() else -1
            missing_or_small.append((vid, sz))

    write_manifest()

    print("\n=== SUMMARY ===")
    print(f"Total expected:  {len(LINES)}")
    print(f"Total verified:  {len(verified)} (all > {MIN_BYTES} bytes)")
    print(f"Total size:      {total_bytes:,} bytes ({total_bytes / (1024 * 1024):.2f} MB)")
    if verified:
        sizes = [s for _, _, s in verified]
        print(f"Min / Avg / Max: {min(sizes):,} / {int(sum(sizes) / len(sizes)):,} / {max(sizes):,} bytes")
    print(f"Manifest:        {MANIFEST_PATH} ({MANIFEST_PATH.stat().st_size:,} bytes)")
    if missing_or_small or failures:
        print(f"Failures:        {len(failures)} task errors, {len(missing_or_small)} missing/small: {missing_or_small}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
