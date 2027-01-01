#!/usr/bin/env python3
"""
CHRONO AETHER — Original Symphonic Soundtrack Synthesizer
=========================================================
Generates 8 rich, expressive, seamless-looping stereo orchestral MP3 tracks
anchored by the unifying 6-note "Sevenfold Crystal" leitmotif:
  Intervals from tonic: [0, +7, +5, +3/+4, +2, +7]
    - Minor (D minor):            D  - A  - G  - F  - E  - A
    - Lydian (C Lydian):          C  - G  - F# - E  - D  - G
    - Major (G major):            G  - D  - C  - B  - A  - D
    - Dorian (A Dorian):          A  - E  - D  - C  - B  - E
    - Noir Minor (C# minor):      C# - G# - F# - E  - D# - G#
    - Phrygian Dom (D Phryg Dom): D  - A  - G  - F# - Eb - A

Outputs (44.1 kHz, stereo, 96 kbps MP3 via ffmpeg):
  c:/Users/Yuri/Documents/VAEKTOR/docs/assets/ost/
    01-prelude-sevenfold.mp3   (~52s, seamless loop)
    02-zeal-lindblum.mp3       (~56s, seamless loop)
    03-epoch-sky-sea.mp3       (~56s, seamless loop)
    04-mist-elegy.mp3          (~58s, seamless loop)
    05-mako-ash.mp3            (~52s, seamless loop)
    06-clash-of-eras.mp3       (~54s, seamless loop)
    07-hollow-architect.mp3    (~60s, seamless loop)
    08-victory-dawn.mp3        (~44s, natural resolved ending)
"""

from __future__ import annotations

import math
import os
import subprocess
import sys
import tempfile
import time
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
OUT_DIR = Path("c:/Users/Yuri/Documents/VAEKTOR/docs/assets/ost")

# ---------------------------------------------------------------------------
# Pitch & Timing Utilities
# ---------------------------------------------------------------------------

NOTE_OFFSETS = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3,
    "E": 4, "Fb": 4, "E#": 5, "F": 5, "F#": 6, "Gb": 6,
    "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10,
    "B": 11, "Cb": 11, "B#": 0,
}


def n2m(note: str | int | float) -> float:
    """Convert note name like 'D4', 'F#5', 'Bb2' (or numeric MIDI) to MIDI pitch."""
    if isinstance(note, (int, float)):
        return float(note)
    name = note.strip()
    if len(name) >= 2 and name[1] in ("#", "b"):
        pc = name[:2]
        octv = int(name[2:])
    else:
        pc = name[:1]
        octv = int(name[1:])
    return float(12 * (octv + 1) + NOTE_OFFSETS[pc])


def m2f(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def note_freq(note: str | int | float) -> float:
    return m2f(n2m(note))


def pan_gains(pan: float) -> tuple[float, float]:
    """Equal-power stereo panning for pan in [-1, 1]."""
    p = float(np.clip(pan, -1.0, 1.0))
    angle = (p + 1.0) * (math.pi * 0.25)
    return math.cos(angle), math.sin(angle)


def sos_lp(cutoff: float, order: int = 2) -> np.ndarray:
    c = float(np.clip(cutoff, 25.0, SR * 0.46))
    return butter(order, c / (SR * 0.5), btype="lowpass", output="sos")


def sos_hp(cutoff: float, order: int = 2) -> np.ndarray:
    c = float(np.clip(cutoff, 20.0, SR * 0.45))
    return butter(order, c / (SR * 0.5), btype="highpass", output="sos")


def sos_bp(lo: float, hi: float, order: int = 2) -> np.ndarray:
    l = float(np.clip(lo, 20.0, SR * 0.44))
    h = float(np.clip(hi, l + 20.0, SR * 0.47))
    return butter(order, [l / (SR * 0.5), h / (SR * 0.5)], btype="bandpass", output="sos")


def resonant_bp(center: float, q: float) -> np.ndarray:
    """Second-order constant-peak-gain bandpass biquad formatted as SOS."""
    w0 = 2.0 * math.pi * float(np.clip(center, 40.0, SR * 0.45)) / SR
    alpha = math.sin(w0) / (2.0 * max(q, 0.5))
    cosw = math.cos(w0)
    b0 = alpha
    b1 = 0.0
    b2 = -alpha
    a0 = 1.0 + alpha
    a1 = -2.0 * cosw
    a2 = 1.0 - alpha
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)


# ---------------------------------------------------------------------------
# Stereo Mix Buffer with Exact Wrap-Around Support for Seamless Loops
# ---------------------------------------------------------------------------

class StereoTrack:
    def __init__(self, duration_sec: float, loop: bool = True, seed: int = 42):
        self.duration_sec = float(duration_sec)
        self.n_samples = int(round(duration_sec * SR))
        self.loop = loop
        self.rng = np.random.default_rng(seed)
        # Dry mix + separate reverb send bus so percussion stays punchy & winds/strings soar
        self.dry = np.zeros((self.n_samples, 2), dtype=np.float64)
        self.rev_send = np.zeros((self.n_samples, 2), dtype=np.float64)
        # Extra overflow buffer for non-looping tail (track 8)
        self.tail_extra = int(round(5.0 * SR)) if not loop else 0
        if self.tail_extra:
            self.dry = np.zeros((self.n_samples + self.tail_extra, 2), dtype=np.float64)
            self.rev_send = np.zeros((self.n_samples + self.tail_extra, 2), dtype=np.float64)

    def add_stereo(self, sig_l: np.ndarray, sig_r: np.ndarray, start_sec: float,
                   gain: float = 1.0, rev: float = 0.45) -> None:
        n = len(sig_l)
        if n == 0 or gain == 0.0:
            return
        s = int(round(start_sec * SR))
        sl = sig_l * gain
        sr_sig = sig_r * gain
        if self.loop:
            L = self.n_samples
            s %= L
            if s + n <= L:
                self.dry[s:s + n, 0] += sl
                self.dry[s:s + n, 1] += sr_sig
                if rev > 0.0:
                    self.rev_send[s:s + n, 0] += sl * rev
                    self.rev_send[s:s + n, 1] += sr_sig * rev
            else:
                # Wrap cleanly across loop boundary (handles tails > loop too)
                idx = (np.arange(n) + s) % L
                np.add.at(self.dry[:, 0], idx, sl)
                np.add.at(self.dry[:, 1], idx, sr_sig)
                if rev > 0.0:
                    np.add.at(self.rev_send[:, 0], idx, sl * rev)
                    np.add.at(self.rev_send[:, 1], idx, sr_sig * rev)
        else:
            L = len(self.dry)
            if s < 0:
                sl = sl[-s:]
                sr_sig = sr_sig[-s:]
                n = len(sl)
                s = 0
            if s >= L or n <= 0:
                return
            end = min(L, s + n)
            k = end - s
            self.dry[s:end, 0] += sl[:k]
            self.dry[s:end, 1] += sr_sig[:k]
            if rev > 0.0:
                self.rev_send[s:end, 0] += sl[:k] * rev
                self.rev_send[s:end, 1] += sr_sig[:k] * rev

    def add_mono(self, sig: np.ndarray, start_sec: float, gain: float = 1.0,
                 pan: float = 0.0, rev: float = 0.45) -> None:
        gl, gr = pan_gains(pan)
        self.add_stereo(sig * gl, sig * gr, start_sec, gain=gain, rev=rev)


# ---------------------------------------------------------------------------
# Band-Limited Harmonic Additive Helper
# ---------------------------------------------------------------------------

_LUT_SIZE = 2048
_LUT_MASK = _LUT_SIZE - 1
_LUT_SCALE = _LUT_SIZE / (2.0 * math.pi)
_LUT_X = np.linspace(0.0, 2.0 * math.pi, _LUT_SIZE, endpoint=False)


def _build_bandlimited_lut(amps: list[float] | np.ndarray, f0_max: float,
                           phase_offsets: list[float] | None = None) -> np.ndarray:
    """Build a 2048-sample L1-cache-friendly band-limited wavetable (float32)."""
    lut = np.zeros(_LUT_SIZE, dtype=np.float64)
    nyq_limit = SR * 0.44
    for i, a in enumerate(amps):
        k = i + 1
        if a == 0.0 or k * f0_max >= nyq_limit:
            continue
        po = phase_offsets[i] if phase_offsets is not None else 0.0
        taper = 1.0
        if k * f0_max > SR * 0.34:
            taper = max(0.0, (nyq_limit - k * f0_max) / (SR * 0.10))
        lut += (a * taper) * np.sin(k * _LUT_X + po)
    return lut.astype(np.float32)


def _sample_lut(lut: np.ndarray, phase: np.ndarray) -> np.ndarray:
    """Fast linearly interpolated wavetable lookup."""
    pos = (phase * _LUT_SCALE).astype(np.float32) % _LUT_SIZE
    i0 = pos.astype(np.int32)
    frac = pos - i0
    v0 = lut[i0]
    return v0 + frac * (lut[(i0 + 1) & _LUT_MASK] - v0)


def additive_wave(phase: np.ndarray, amps: list[float] | np.ndarray,
                  f0_max: float, phase_offsets: list[float] | None = None) -> np.ndarray:
    """Ultra-fast band-limited harmonic synthesis via interpolated wavetable."""
    return _sample_lut(_build_bandlimited_lut(amps, f0_max, phase_offsets), phase).astype(np.float64)


def env_ad_exp(t: np.ndarray, attack: float, decay: float, shape: float = 1.0) -> np.ndarray:
    a = max(attack, 0.0008)
    att = np.clip(t / a, 0.0, 1.0) ** 0.75
    dec = np.exp(-np.maximum(t - a, 0.0) / max(decay, 0.005) * shape)
    return np.where(t < a, att, dec)


def env_bow(t: np.ndarray, dur: float, attack: float = 0.14, release: float = 0.28,
            swell: float = 0.18) -> np.ndarray:
    total = dur + release
    a = min(attack, max(0.02, dur * 0.55))
    # Raised-cosine bow attack for silky string entrance
    att = np.where(t < a, 0.5 - 0.5 * np.cos(math.pi * np.clip(t / a, 0.0, 1.0)), 1.0)
    # Musical mid-phrase swell
    body_frac = np.clip((t - a) / max(dur - a, 0.05), 0.0, 1.0)
    express = 1.0 + swell * np.sin(math.pi * body_frac)
    # Smooth exponential release tail
    rel_t = np.maximum(t - dur, 0.0)
    rel = np.where(t <= dur, 1.0, np.exp(-rel_t / max(release * 0.38, 0.02)))
    fade_end = np.clip((total - t) / 0.04, 0.0, 1.0)
    return att * express * rel * fade_end


# ---------------------------------------------------------------------------
# Expressive Orchestral Instruments
# ---------------------------------------------------------------------------

def synth_strings(track: StereoTrack, note: str | float, start: float, dur: float,
                  vel: float = 0.7, pan: float = 0.0, width: float = 0.55,
                  attack: float = 0.18, release: float = 0.42,
                  spiccato: bool = False, rev: float = 0.65,
                  bright: float = 1.0) -> None:
    """6-voice stereo bowed string ensemble with warm resonant LP & vibrato."""
    f0 = note_freq(note)
    if spiccato:
        attack = 0.014
        release = min(release, 0.14)
        dur = min(dur, 0.16)
    total = dur + release
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR

    # Classic rich bowed string spectral rolloff (warm, singing, non-buzzy)
    n_harm = min(20, max(5, int((SR * 0.42) / f0)))
    base_amps = np.array([1.0 / (k ** 1.08) for k in range(1, n_harm + 1)])
    # Subtle warm body dip on very high partials
    base_amps *= np.exp(-np.arange(n_harm) / (9.5 * max(bright, 0.4)))

    # 6 voices (3L / 3R) with musical chorus detuning and independent vibrato phase
    cents_offsets = (-10.5, -5.8, -1.9, 1.9, 5.8, 10.5)
    pan_offsets = (-width, -width * 0.55, -width * 0.15, width * 0.15, width * 0.55, width)
    vib_depth = 0.0 if spiccato else (0.0048 if f0 > 180 else 0.0028)
    vib_delay = np.clip((t - 0.14) / 0.28, 0.0, 1.0)

    out_l = np.zeros(n, dtype=np.float64)
    out_r = np.zeros(n, dtype=np.float64)

    # Build single L1-cache LUT once for all 6 string voices (huge speedup!)
    lut = _build_bandlimited_lut(base_amps, f0 * 1.015)

    for c_off, p_off in zip(cents_offsets, pan_offsets):
        ratio = 2.0 ** (c_off / 1200.0)
        fv = f0 * ratio
        vib_rate = float(track.rng.uniform(4.85, 5.55))
        vib_ph0 = float(track.rng.uniform(0.0, 2.0 * math.pi))
        ph0 = float(track.rng.uniform(0.0, 2.0 * math.pi))
        # Analytic phase integration (avoids expensive np.cumsum!)
        vib_mod = (fv * vib_depth / vib_rate) * vib_delay * (
            -np.cos(2.0 * math.pi * vib_rate * t + vib_ph0)
        )
        ph = (2.0 * math.pi * fv) * t + vib_mod + ph0
        voice = _sample_lut(lut, ph)
        gl, gr = pan_gains(pan + p_off)
        out_l += voice * gl
        out_r += voice * gr

    out_l *= 1.0 / 6.0
    out_r *= 1.0 / 6.0

    # Gentle bow rosin noise on attack
    if spiccato or attack < 0.08:
        rn = track.rng.standard_normal(n)
        rn = sosfilt(sos_bp(max(500.0, f0 * 1.5), min(4500.0, f0 * 5.0)), rn)
        rn_env = env_ad_exp(t, 0.004, 0.032 if spiccato else 0.055)
        rosin = rn * rn_env * (0.055 if spiccato else 0.025)
        gl, gr = pan_gains(pan)
        out_l += rosin * gl
        out_r += rosin * gr

    if spiccato:
        env = env_ad_exp(t, attack, max(0.055, dur * 0.65), shape=1.35)
        env *= np.clip((total - t) / 0.02, 0.0, 1.0)
    else:
        env = env_bow(t, dur, attack=attack, release=release, swell=0.16)

    # Warm orchestral low-pass smoothing shaped by pitch & velocity
    cutoff = min(5600.0, max(720.0, f0 * (4.2 + 2.8 * vel) * bright))
    lp = sos_lp(cutoff, order=2)
    out_l = sosfilt(lp, out_l) * env
    out_r = sosfilt(lp, out_r) * env

    # Normalize gently by register so basses don't muddy and violins sing
    reg_scale = 0.24 if f0 < 150 else (0.20 if f0 < 400 else 0.17)
    track.add_stereo(out_l, out_r, start, gain=vel * reg_scale, rev=rev)


def synth_piano(track: StereoTrack, note: str | float, start: float, dur: float,
                vel: float = 0.72, pan: float | None = None, rev: float = 0.50) -> None:
    """Concert grand piano with realistic string inharmonicity, dual-string detune,
    velocity-sensitive brightness, wooden decay, and soft felt hammer transient."""
    midi = n2m(note)
    f0 = m2f(midi)
    if pan is None:
        # Natural player perspective: bass left, treble right
        pan = float(np.clip((midi - 62.0) / 34.0 * 0.55, -0.58, 0.58))

    # Decay times scale musically from booming bass to sparkling treble
    base_decay = float(np.clip(2.6 * (2.0 ** (-(midi - 48.0) / 28.0)), 0.55, 4.4))
    release = min(1.2, max(0.28, base_decay * 0.45))
    total = min(dur + release, base_decay * 2.8)
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR

    # Piano string inharmonicity coefficient B rises in higher octaves
    B = 0.00014 * (2.0 ** ((midi - 60.0) / 20.0))
    B = min(B, 0.0018)
    n_harm = min(14, max(4, int((SR * 0.42) / f0)))

    # 3-band decayed wavetable piano model (warm low, singing mid, crisp hammer high)
    bright_exp = 1.65 - 0.65 * float(np.clip(vel, 0.15, 1.0))
    amps_all = []
    for k in range(1, n_harm + 1):
        a = 1.0 / (k ** bright_exp)
        if k == 7:
            a *= 0.45
        amps_all.append(a)
    lo_a = amps_all[:2] + [0.0] * max(0, len(amps_all) - 2)
    mid_a = [0.0, 0.0] + amps_all[2:5] + [0.0] * max(0, len(amps_all) - 5)
    hi_a = [0.0] * 5 + amps_all[5:]
    # Slight inharmonic stretch per band + dual-string unison detune
    det = 0.00045 if midi >= 36 else 0.00022
    ph0 = float(track.rng.uniform(0.0, 2.0 * math.pi))
    ph_main = (2.0 * math.pi * f0) * t + ph0
    ph_det = (2.0 * math.pi * f0 * (1.0 + det)) * t + ph0 + 0.4

    lut_lo = _build_bandlimited_lut(lo_a, f0 * 1.01)
    lut_mid = _build_bandlimited_lut(mid_a, f0 * 1.01) if len(amps_all) > 2 else None
    lut_hi = _build_bandlimited_lut(hi_a, f0 * 1.02) if len(amps_all) > 5 else None

    w_lo = 0.55 * _sample_lut(lut_lo, ph_main) + 0.45 * _sample_lut(lut_lo, ph_det)
    sig = w_lo * np.exp(-t / base_decay)
    if lut_mid is not None:
        w_mid = 0.55 * _sample_lut(lut_mid, ph_main * (1.0 + 0.5 * B * 12.0)) + 0.45 * _sample_lut(lut_mid, ph_det * (1.0 + 0.5 * B * 12.0))
        sig += w_mid * np.exp(-t / (base_decay * 0.46))
    if lut_hi is not None:
        w_hi = _sample_lut(lut_hi, ph_main * (1.0 + 0.5 * B * 49.0))
        sig += w_hi * np.exp(-t / (base_decay * 0.21))

    # Fast soft felt hammer attack + subtle damper release
    att = 1.0 - np.exp(-t / 0.0032)
    damper = np.where(t <= dur, 1.0, np.exp(-(t - dur) / max(0.18, release * 0.35)))
    fade = np.clip((total - t) / 0.025, 0.0, 1.0)
    sig *= att * damper * fade

    # Felt hammer thud transient
    hm = track.rng.standard_normal(min(n, int(0.028 * SR)))
    hm = sosfilt(sos_bp(max(180.0, f0 * 0.8), min(3200.0, f0 * 4.5 + 900.0)), hm)
    hm_env = env_ad_exp(t[:len(hm)], 0.0012, 0.0065)
    sig[:len(hm)] += hm * hm_env * (0.045 * vel)

    # Warm wooden soundboard low-pass
    lp_cut = min(6800.0, max(1200.0, f0 * (4.0 + 4.8 * vel)))
    sig = sosfilt(sos_lp(lp_cut, order=1), sig)

    track.add_mono(sig, start, gain=vel * 0.27, pan=pan, rev=rev)


def synth_brass(track: StereoTrack, note: str | float, start: float, dur: float,
                vel: float = 0.78, pan: float = 0.0, kind: str = "horn",
                stabs: bool = False, rev: float = 0.56) -> None:
    """French Horn / Heroic Brass section with dynamic brassiness bloom."""
    f0 = note_freq(note)
    if stabs:
        attack = 0.022
        release = 0.14
    elif kind == "horn":
        attack = 0.11
        release = 0.34
    else:  # trumpet / trombone
        attack = 0.055
        release = 0.26

    total = dur + release
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR

    # Slight heroic pitch scoop on attack
    scoop_amt = 0.008 if stabs else 0.005
    scoop = 1.0 - scoop_amt * np.exp(-t / 0.032)

    n_harm = min(14, max(5, int((SR * 0.42) / f0)))
    # Horn is warmer/rounder; trumpet/tutti brass has brighter mid-upper harmonics
    roll = 1.38 if kind == "horn" else 1.05
    formant_c = 680.0 if kind == "horn" else 1250.0
    amps = []
    for k in range(1, n_harm + 1):
        fk = f0 * k
        # Gentle bell formant boost
        boost = 1.0 + 0.85 * math.exp(-((math.log2(max(fk, 40.0) / formant_c)) ** 2) / 0.85)
        amps.append((1.0 / (k ** roll)) * boost)

    # Dynamic brass bloom: upper harmonics arrive slightly later & brighter at high vel
    bloom = np.clip((t - 0.015) / max(attack * 1.4, 0.06), 0.0, 1.0) ** 0.85

    out_l = np.zeros(n, dtype=np.float64)
    out_r = np.zeros(n, dtype=np.float64)
    detunes = (-6.5, 0.0, 6.5) if kind == "horn" else (-5.0, 0.0, 5.0)
    pans = (-0.28, 0.0, 0.28)
    vib_delay = np.clip((t - 0.22) / 0.25, 0.0, 1.0)
    vib_amt = 0.0 if stabs else (0.0022 if kind == "horn" else 0.0032)

    for c_off, p_off in zip(detunes, pans):
        fv = f0 * (2.0 ** (c_off / 1200.0))
        vib_ph0 = float(track.rng.uniform(0.0, 2.0 * math.pi))
        inst_f = fv * scoop * (1.0 + vib_amt * vib_delay * np.sin(2.0 * math.pi * 5.1 * t + vib_ph0))
        ph = 2.0 * math.pi * np.cumsum(inst_f) / SR + float(track.rng.uniform(0.0, 2.0 * math.pi))
        # Blend warm low harmonics + blooming upper harmonics
        low_part = additive_wave(ph, amps[:2] + [0.0] * max(0, len(amps) - 2), fv)
        hi_amps = [0.0, 0.0] + amps[2:]
        hi_part = additive_wave(ph, hi_amps, fv)
        voice = low_part + hi_part * (0.28 + 0.72 * bloom * vel)
        gl, gr = pan_gains(pan + p_off)
        out_l += voice * gl
        out_r += voice * gr

    out_l *= 1.0 / 3.0
    out_r *= 1.0 / 3.0

    # Gentle brass attack puff
    env = env_bow(t, dur, attack=attack, release=release, swell=0.10 if not stabs else 0.0)
    if stabs:
        env = env_ad_exp(t, 0.015, max(0.09, dur * 0.85), shape=1.0) * np.clip((total - t) / 0.025, 0.0, 1.0)

    lp_cut = (1950.0 + 1850.0 * vel) if kind == "horn" else (2900.0 + 2800.0 * vel)
    lp = sos_lp(min(6200.0, lp_cut), order=2)
    out_l = sosfilt(lp, out_l) * env
    out_r = sosfilt(lp, out_r) * env

    gain_s = 0.24 if kind == "horn" else 0.19
    track.add_stereo(out_l, out_r, start, gain=vel * gain_s, rev=rev)


def synth_flute(track: StereoTrack, note: str | float, start: float, dur: float,
                vel: float = 0.72, pan: float = -0.18, rev: float = 0.68) -> None:
    """Expressive solo concert flute with gentle airy chiff and lyrical vibrato."""
    f0 = note_freq(note)
    release = 0.24
    total = dur + release
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR

    vib_delay = np.clip((t - 0.13) / 0.22, 0.0, 1.0)
    inst_f = f0 * (1.0 + 0.0055 * vib_delay * np.sin(2.0 * math.pi * 5.45 * t))
    ph = 2.0 * math.pi * np.cumsum(inst_f) / SR
    sig = additive_wave(ph, [1.0, 0.28, 0.09, 0.035, 0.012], f0)

    # Airy breath chiff & steady gentle air stream
    breath = track.rng.standard_normal(n)
    breath = sosfilt(sos_bp(max(900.0, f0 * 1.4), min(6000.0, f0 * 3.8 + 1400.0)), breath)
    chiff = env_ad_exp(t, 0.012, 0.045) * 0.11 + 0.022
    sig += breath * chiff

    env = env_bow(t, dur, attack=0.075, release=release, swell=0.18)
    sig = sosfilt(sos_lp(min(6500.0, f0 * 4.5 + 900.0), order=1), sig) * env
    track.add_mono(sig, start, gain=vel * 0.21, pan=pan, rev=rev)


def synth_oboe(track: StereoTrack, note: str | float, start: float, dur: float,
               vel: float = 0.72, pan: float = 0.16, rev: float = 0.68) -> None:
    """Weeping expressive solo oboe with double-reed nasal warmth."""
    f0 = note_freq(note)
    release = 0.26
    total = dur + release
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR

    vib_delay = np.clip((t - 0.18) / 0.28, 0.0, 1.0)
    inst_f = f0 * (1.0 + 0.0052 * vib_delay * np.sin(2.0 * math.pi * 5.2 * t))
    ph = 2.0 * math.pi * np.cumsum(inst_f) / SR
    amps = [0.68, 1.0, 0.85, 0.56, 0.34, 0.19, 0.10, 0.05]
    sig = additive_wave(ph, amps, f0)

    # Characteristic warm oboe formant around 1.15 kHz
    fmt = sosfilt(resonant_bp(1150.0, 2.6), sig)
    sig = 0.58 * sig + 0.72 * fmt
    sig = sosfilt(sos_lp(3600.0, order=2), sig)

    env = env_bow(t, dur, attack=0.085, release=release, swell=0.22)
    track.add_mono(sig * env, start, gain=vel * 0.19, pan=pan, rev=rev)


def synth_harp(track: StereoTrack, note: str | float, start: float, dur: float = 1.8,
               vel: float = 0.65, pan: float | None = None, rev: float = 0.72) -> None:
    """Shimmering concert harp / lute pluck with warm resonant bloom."""
    midi = n2m(note)
    f0 = m2f(midi)
    if pan is None:
        pan = float(np.clip((midi - 64.0) / 30.0 * 0.65, -0.68, 0.68))

    decay = float(np.clip(2.2 * (2.0 ** (-(midi - 55.0) / 32.0)), 0.65, 3.2))
    total = min(max(dur, decay * 1.9), 3.6)
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR

    n_harm = min(10, max(4, int((SR * 0.42) / f0)))
    amps_h = [(1.0 / (k ** 1.32)) * (0.45 + 0.55 * abs(math.sin(k * math.pi * 0.21)))
              for k in range(1, n_harm + 1)]
    lo_a = amps_h[:2] + [0.0] * max(0, len(amps_h) - 2)
    hi_a = [0.0, 0.0] + amps_h[2:]
    ph0 = float(track.rng.uniform(0.0, 2.0 * math.pi))
    ph = (2.0 * math.pi * f0) * t + ph0
    sig = _sample_lut(_build_bandlimited_lut(lo_a, f0), ph) * np.exp(-t / decay)
    if len(amps_h) > 2:
        sig += _sample_lut(_build_bandlimited_lut(hi_a, f0 * 1.01), ph * 1.0012) * np.exp(-t / (decay * 0.34))

    att = 1.0 - np.exp(-t / 0.0038)
    fade = np.clip((total - t) / 0.03, 0.0, 1.0)
    sig *= att * fade
    sig = sosfilt(sos_lp(min(5400.0, f0 * 5.2 + 900.0), order=1), sig)

    track.add_mono(sig, start, gain=vel * 0.21, pan=pan, rev=rev)


def synth_celesta(track: StereoTrack, note: str | float, start: float, dur: float = 2.0,
                  vel: float = 0.62, pan: float | None = None, rev: float = 0.78) -> None:
    """Fragile music-box / celesta bell chime."""
    midi = n2m(note)
    f0 = m2f(midi)
    if pan is None:
        pan = float(np.clip((midi - 72.0) / 26.0 * 0.52, -0.52, 0.52))
    total = min(max(dur, 1.9), 3.4)
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR

    partials = [(1.0, 1.0, 1.55), (2.002, 0.34, 0.85), (3.007, 0.16, 0.45),
                (4.015, 0.07, 0.22), (5.42, 0.04, 0.12)]
    sig = np.zeros(n, dtype=np.float64)
    for ratio, amp, dec in partials:
        fk = f0 * ratio
        if fk < SR * 0.45:
            sig += amp * np.exp(-t / dec) * np.sin(2.0 * math.pi * fk * t)

    # Tiny delicate mallet click
    ml = track.rng.standard_normal(min(n, int(0.012 * SR)))
    ml = sosfilt(sos_bp(2400.0, 7200.0), ml)
    sig[:len(ml)] += ml * env_ad_exp(t[:len(ml)], 0.0008, 0.0028) * 0.06

    att = 1.0 - np.exp(-t / 0.0018)
    fade = np.clip((total - t) / 0.03, 0.0, 1.0)
    track.add_mono(sig * att * fade, start, gain=vel * 0.19, pan=pan, rev=rev)


def synth_glass_bell(track: StereoTrack, note: str | float, start: float, dur: float = 2.6,
                     vel: float = 0.58, pan: float = 0.0, rev: float = 0.82) -> None:
    """Hollow industrial crystal / glass bell for Mako & Ash."""
    f0 = note_freq(note)
    total = max(dur, 2.5)
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR
    partials = [(1.0, 1.0, 2.1), (2.756, 0.28, 0.78), (4.07, 0.12, 0.35), (0.5, 0.22, 1.8)]
    sig = np.zeros(n, dtype=np.float64)
    for ratio, amp, dec in partials:
        fk = f0 * ratio
        if fk < SR * 0.45:
            sig += amp * np.exp(-t / dec) * np.sin(2.0 * math.pi * fk * t)
    att = 1.0 - np.exp(-t / 0.004)
    fade = np.clip((total - t) / 0.04, 0.0, 1.0)
    track.add_mono(sig * att * fade, start, gain=vel * 0.18, pan=pan, rev=rev)


def synth_organ(track: StereoTrack, note: str | float, start: float, dur: float,
                vel: float = 0.74, pan: float = 0.0, rev: float = 0.75) -> None:
    """Monumental cathedral pipe organ (16', 8', 4', 2 2/3', 2' stops)."""
    f0 = note_freq(note)
    release = 0.28
    total = dur + release
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR

    # Classic full-organ drawbar stops with gentle pipe detune
    stops = [
        (0.5, 0.55, 0.0),    # 16' Subbass
        (1.0, 1.00, 0.0),    # 8' Principal
        (1.0, 0.42, 3.2),    # 8' Celeste rank
        (2.0, 0.62, -1.8),   # 4' Octave
        (3.0, 0.28, 1.4),    # 2 2/3' Nazard
        (4.0, 0.24, -2.5),   # 2' Fifteenth
    ]
    out_l = np.zeros(n, dtype=np.float64)
    out_r = np.zeros(n, dtype=np.float64)
    for i, (mult, amp, cents) in enumerate(stops):
        fk = f0 * mult * (2.0 ** (cents / 1200.0))
        if fk >= SR * 0.44:
            continue
        # Each pipe has warm flute/principal harmonic spectrum
        ph = 2.0 * math.pi * fk * t + float(track.rng.uniform(0.0, 2.0 * math.pi))
        pipe = additive_wave(ph, [1.0, 0.38, 0.20, 0.10, 0.05], fk) * amp
        gl, gr = pan_gains(pan + (0.28 if i % 2 == 0 else -0.28))
        out_l += pipe * gl
        out_r += pipe * gr

    out_l *= 0.42
    out_r *= 0.42
    # Slow subtle wind-chest breathing
    breath_mod = 1.0 + 0.025 * np.sin(2.0 * math.pi * 0.7 * t)
    env = env_bow(t, dur, attack=0.042, release=release, swell=0.04)
    lp = sos_lp(min(5200.0, max(1200.0, f0 * 9.0)), order=2)
    out_l = sosfilt(lp, out_l) * env * breath_mod
    out_r = sosfilt(lp, out_r) * env * breath_mod
    track.add_stereo(out_l, out_r, start, gain=vel * 0.19, rev=rev)


def synth_choir(track: StereoTrack, note: str | float, start: float, dur: float,
                vel: float = 0.74, vowel: str = "ah", pan: float = 0.0,
                rev: float = 0.82) -> None:
    """3-band resonant formant choir ('ah', 'oh', 'ee') with 4-voice choral spread."""
    f0 = note_freq(note)
    release = 0.45
    total = dur + release
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR

    # Classic acoustic vocal formant frequencies (Hz), Q, relative gain
    formants = {
        "ah": [(730.0, 6.5, 1.00), (1090.0, 8.0, 0.72), (2440.0, 10.0, 0.28)],
        "oh": [(450.0, 6.0, 1.00), (800.0, 8.0, 0.65), (2830.0, 11.0, 0.22)],
        "ee": [(310.0, 6.5, 0.95), (2290.0, 9.5, 0.68), (3010.0, 11.0, 0.26)],
    }.get(vowel, [(730.0, 6.5, 1.00), (1090.0, 8.0, 0.72), (2440.0, 10.0, 0.28)])

    # 4 choral singers with slight pitch spread and independent vibrato
    out_l = np.zeros(n, dtype=np.float64)
    out_r = np.zeros(n, dtype=np.float64)
    n_harm = min(28, max(8, int((SR * 0.42) / f0)))
    glottal_amps = [1.0 / (k ** 0.82) for k in range(1, n_harm + 1)]
    vib_delay = np.clip((t - 0.16) / 0.28, 0.0, 1.0)

    for c_off, p_off in zip((-9.0, -3.2, 3.2, 9.0), (-0.52, -0.18, 0.18, 0.52)):
        fv = f0 * (2.0 ** (c_off / 1200.0))
        vr = float(track.rng.uniform(4.7, 5.6))
        vp = float(track.rng.uniform(0.0, 2.0 * math.pi))
        inst_f = fv * (1.0 + 0.0062 * vib_delay * np.sin(2.0 * math.pi * vr * t + vp))
        ph = 2.0 * math.pi * np.cumsum(inst_f) / SR + float(track.rng.uniform(0.0, 2.0 * math.pi))
        exc = additive_wave(ph, glottal_amps, fv)
        # Soft breathy whisper mixed into glottal excitation
        exc += track.rng.standard_normal(n) * 0.055
        # Parallel 3-band formant filterbank
        voiced = np.zeros(n, dtype=np.float64)
        for fc, q, fg in formants:
            voiced += fg * sosfilt(resonant_bp(fc, q), exc)
        # Small chest warmth bypass
        voiced += 0.12 * sosfilt(sos_lp(min(480.0, f0 * 1.6), order=1), exc)
        gl, gr = pan_gains(pan + p_off)
        out_l += voiced * gl
        out_r += voiced * gr

    out_l *= 0.25
    out_r *= 0.25
    env = env_bow(t, dur, attack=0.22, release=release, swell=0.20)
    lp = sos_lp(3900.0, order=2)
    out_l = sosfilt(lp, out_l) * env
    out_r = sosfilt(lp, out_r) * env
    track.add_stereo(out_l, out_r, start, gain=vel * 0.34, rev=rev)


def synth_synth_pulse_bass(track: StereoTrack, note: str | float, start: float, dur: float,
                           vel: float = 0.68, pan: float = 0.0, cutoff: float = 420.0,
                           rev: float = 0.25) -> None:
    """Dark pulsing analog/contrabass ostinato layer for Mako & Ash."""
    f0 = note_freq(note)
    total = dur + 0.09
    n = int(round(total * SR))
    if n < 16:
        return
    t = np.arange(n, dtype=np.float64) / SR
    ph = 2.0 * math.pi * f0 * t
    sig = additive_wave(ph, [1.0, 0.55, 0.32, 0.22, 0.14, 0.09], f0)
    sig += 0.38 * np.sin(2.0 * math.pi * f0 * 1.003 * t)
    sig = sosfilt(sos_lp(cutoff, order=2), sig)
    env = env_ad_exp(t, 0.008, max(0.08, dur * 0.78), shape=1.15)
    env *= np.clip((total - t) / 0.015, 0.0, 1.0)
    track.add_mono(sig * env, start, gain=vel * 0.24, pan=pan, rev=rev)


# ---------------------------------------------------------------------------
# Orchestral Percussion
# ---------------------------------------------------------------------------

def synth_timpani(track: StereoTrack, note: str | float, start: float,
                  vel: float = 0.78, pan: float = -0.18, rev: float = 0.52) -> None:
    f0 = note_freq(note)
    total = 1.65
    n = int(round(total * SR))
    t = np.arange(n, dtype=np.float64) / SR
    # Authentic kettle-drum pitch drop on strike
    pitch = f0 * (1.0 + 0.14 * np.exp(-t / 0.042))
    ph = 2.0 * math.pi * np.cumsum(pitch) / SR
    sig = (
        1.00 * np.exp(-t / 0.72) * np.sin(ph)
        + 0.44 * np.exp(-t / 0.44) * np.sin(1.50 * ph + 0.3)
        + 0.22 * np.exp(-t / 0.28) * np.sin(1.98 * ph + 0.7)
        + 0.12 * np.exp(-t / 0.19) * np.sin(2.44 * ph + 1.1)
    )
    # Soft felt mallet thump
    th = track.rng.standard_normal(min(n, int(0.035 * SR)))
    th = sosfilt(sos_bp(90.0, 520.0), th)
    sig[:len(th)] += th * env_ad_exp(t[:len(th)], 0.002, 0.010) * 0.55
    att = 1.0 - np.exp(-t / 0.0035)
    sig = sosfilt(sos_lp(950.0, order=2), sig * att)
    track.add_mono(sig, start, gain=vel * 0.42, pan=pan, rev=rev)


def synth_taiko(track: StereoTrack, start: float, vel: float = 0.85,
                pitch_hz: float = 68.0, pan: float = 0.0, rev: float = 0.55) -> None:
    total = 1.15
    n = int(round(total * SR))
    t = np.arange(n, dtype=np.float64) / SR
    pitch = pitch_hz * (1.0 + 0.75 * np.exp(-t / 0.032))
    ph = 2.0 * math.pi * np.cumsum(pitch) / SR
    body = np.sin(ph) * np.exp(-t / 0.36) + 0.36 * np.sin(1.62 * ph) * np.exp(-t / 0.20)
    slap = track.rng.standard_normal(n)
    slap = sosfilt(sos_bp(160.0, 1450.0), slap) * env_ad_exp(t, 0.0015, 0.028) * 0.62
    sig = np.tanh((body + slap) * 1.15) * (1.0 - np.exp(-t / 0.0025))
    track.add_mono(sig, start, gain=vel * 0.44, pan=pan, rev=rev)


def synth_snare(track: StereoTrack, start: float, vel: float = 0.62,
                pan: float = 0.14, tight: bool = False, rev: float = 0.38) -> None:
    total = 0.32 if tight else 0.42
    n = int(round(total * SR))
    t = np.arange(n, dtype=np.float64) / SR
    f = 188.0 * (1.0 + 0.38 * np.exp(-t / 0.014))
    ph = 2.0 * math.pi * np.cumsum(f) / SR
    shell = np.sin(ph) * np.exp(-t / (0.045 if tight else 0.072)) * 0.55
    wires = track.rng.standard_normal(n)
    wires = sosfilt(sos_bp(1300.0, 7400.0), wires)
    w_env = env_ad_exp(t, 0.001, 0.058 if tight else 0.095)
    sig = (shell + wires * w_env * 0.92) * (1.0 - np.exp(-t / 0.0012))
    track.add_mono(sig, start, gain=vel * 0.25, pan=pan, rev=rev)


def synth_cymbal(track: StereoTrack, start: float, vel: float = 0.55,
                 dur: float = 2.4, swell: bool = False, pan: float = 0.18,
                 rev: float = 0.72) -> None:
    n = int(round(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    noise_l = track.rng.standard_normal(n)
    noise_r = track.rng.standard_normal(n)
    bp = sos_bp(2800.0, 11500.0, order=2)
    nl = sosfilt(bp, noise_l)
    nr = sosfilt(bp, noise_r)
    # Soft metallic shimmer partials
    shimmer = np.zeros(n, dtype=np.float64)
    for fm in (3120.0, 4480.0, 5910.0, 7380.0):
        shimmer += 0.06 * np.sin(2.0 * math.pi * fm * t + float(track.rng.uniform(0, 6.28)))
    if swell:
        peak_t = dur * 0.72
        env = np.where(t < peak_t, (t / peak_t) ** 2.2, np.exp(-(t - peak_t) / (dur * 0.16)))
    else:
        env = env_ad_exp(t, 0.008, dur * 0.42)
    fade = np.clip((dur - t) / 0.08, 0.0, 1.0)
    gl, gr = pan_gains(pan)
    track.add_stereo((nl + shimmer) * env * fade * gl,
                     (nr + shimmer) * env * fade * gr,
                     start, gain=vel * 0.16, rev=rev)


def synth_tick(track: StereoTrack, start: float, vel: float = 0.35,
               high: bool = True, pan: float = 0.25, rev: float = 0.28) -> None:
    """Crisp mechanical clockwork escapement tick / tock."""
    total = 0.06
    n = int(round(total * SR))
    t = np.arange(n, dtype=np.float64) / SR
    f = 3400.0 if high else 2550.0
    click = track.rng.standard_normal(n)
    click = sosfilt(sos_bp(f * 0.65, min(11000.0, f * 1.9)), click)
    ring = 0.32 * np.sin(2.0 * math.pi * f * t) * np.exp(-t / 0.008)
    env = env_ad_exp(t, 0.0005, 0.0065)
    track.add_mono((click + ring) * env, start, gain=vel * 0.22, pan=pan, rev=rev)


# ---------------------------------------------------------------------------
# True Stereo Concert Hall Convolution Reverb & Master Processing
# ---------------------------------------------------------------------------

def build_hall_ir(rt60: float = 2.6, predelay_ms: float = 22.0,
                  damping_hz: float = 4200.0, seed: int = 7) -> np.ndarray:
    """Synthesize a lush, natural stereo concert-hall impulse response."""
    rng = np.random.default_rng(seed)
    ir_len = int(round(rt60 * 1.15 * SR))
    ir = np.zeros((ir_len, 2), dtype=np.float64)
    t = np.arange(ir_len, dtype=np.float64) / SR

    # Early reflections (warm wooden concert hall geometry, 14–92 ms)
    early_taps = [
        (0.014, 0.42, -0.58), (0.021, 0.38, 0.62), (0.029, 0.31, -0.35),
        (0.038, 0.29, 0.44), (0.049, 0.24, -0.72), (0.061, 0.22, 0.68),
        (0.074, 0.19, -0.24), (0.088, 0.16, 0.32),
    ]
    for delay_s, amp, pan in early_taps:
        idx = int(round((delay_s + predelay_ms * 0.001) * SR))
        if idx < ir_len:
            gl, gr = pan_gains(pan)
            ir[idx, 0] += amp * gl
            ir[idx, 1] += amp * gr

    # Decorrelated stereo diffuse tail with dual-band decay (warmer lows, softer air)
    start_diff = int(round((predelay_ms * 0.001 + 0.010) * SR))
    td = t[start_diff:] - t[start_diff]
    tau_lo = rt60 / 6.9
    tau_hi = (rt60 * 0.48) / 6.9
    fade_in = np.clip(td / 0.035, 0.0, 1.0)

    n_tail = len(td)
    nl = rng.standard_normal(n_tail)
    nr = rng.standard_normal(n_tail)

    lo_sos = sos_lp(950.0, order=2)
    hi_sos = sos_bp(950.0, min(9500.0, damping_hz), order=2)

    tail_l = sosfilt(lo_sos, nl) * np.exp(-td / tau_lo) + 0.72 * sosfilt(hi_sos, nl) * np.exp(-td / tau_hi)
    tail_r = sosfilt(lo_sos, nr) * np.exp(-td / tau_lo) + 0.72 * sosfilt(hi_sos, nr) * np.exp(-td / tau_hi)

    ir[start_diff:, 0] += tail_l * fade_in * 0.21
    ir[start_diff:, 1] += tail_r * fade_in * 0.21

    # Normalize RMS energy of IR gently
    rms = float(np.sqrt(np.mean(ir * ir))) + 1e-12
    ir *= 0.085 / rms
    return ir


def apply_reverb_and_master(track: StereoTrack, ir: np.ndarray,
                            wet_gain: float = 0.42, width: float = 1.12,
                            target_peak_db: float = -1.0,
                            fade_out_sec: float = 0.0) -> np.ndarray:
    """Apply exact circular convolution reverb (for seamless loops) + gentle master EQ & limiter."""
    L = len(track.dry)
    wet = np.zeros((L, 2), dtype=np.float64)

    for ch in (0, 1):
        conv = fftconvolve(track.rev_send[:, ch], ir[:, ch], mode="full")
        if track.loop:
            # Fold reverb tail back into loop start for 100% seamless circular reverb!
            wet[:, ch] = conv[:L]
            tail = conv[L:]
            if len(tail) > 0:
                idx = np.arange(len(tail)) % L
                np.add.at(wet[:, ch], idx, tail)
        else:
            wet[:, ch] = conv[:L]

    mix = track.dry + wet * wet_gain

    # Master EQ: clean sub-rumble below 32 Hz + silk gentle high-end warmth
    hp = sos_hp(32.0, order=2)
    lp = sos_lp(13800.0, order=1)
    for ch in (0, 1):
        mix[:, ch] = sosfilt(lp, sosfilt(hp, mix[:, ch]))

    # Subtle stereo mid-side widening
    mid = 0.5 * (mix[:, 0] + mix[:, 1])
    side = 0.5 * (mix[:, 0] - mix[:, 1]) * width
    mix[:, 0] = mid + side
    mix[:, 1] = mid - side

    # Gentle soft-knee mastering glue + transparent peak limiting at target_peak_db
    peak = float(np.max(np.abs(mix))) + 1e-12
    # Normalize pre-limiter conservatively so soft saturation adds warmth without crushing dynamics
    target_lin = 10.0 ** (target_peak_db / 20.0)
    mix = mix / peak * 1.12
    mix = np.tanh(mix) / math.tanh(1.12)
    mix *= target_lin

    if track.loop:
        # Micro 8 ms safety de-click blend across seam (virtually inaudible, zero chance of pop)
        k = min(int(0.008 * SR), L // 20)
        if k > 1:
            w = np.linspace(0.0, 1.0, k)[:, None]
            seam = 0.5 * (mix[:k] + mix[-k:])
            mix[:k] = mix[:k] * w + seam * (1.0 - w)
            mix[-k:] = mix[-k:] * (1.0 - w) + seam * w
    elif fade_out_sec > 0.0:
        kf = min(int(round(fade_out_sec * SR)), L)
        mix[-kf:] *= (np.linspace(1.0, 0.0, kf) ** 1.7)[:, None]

    return np.clip(mix, -0.999, 0.999)


def write_wav_and_encode_mp3(audio: np.ndarray, mp3_path: Path) -> None:
    mp3_path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(audio, -1.0, 1.0) * 32767.0).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = Path(tf.name)
    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        cmd = [
            "ffmpeg", "-y", "-loglevel", "error",
            "-i", str(wav_path),
            "-codec:a", "libmp3lame",
            "-b:a", "96k",
            "-ar", "44100",
            str(mp3_path),
        ]
        subprocess.run(cmd, check=True)
    finally:
        if wav_path.exists():
            wav_path.unlink()


# ---------------------------------------------------------------------------
# Helper: Play Harp Arpeggio & String Chords Cleanly
# ---------------------------------------------------------------------------

def harp_arp(tr: StereoTrack, chord: list[str], start: float, beat: float,
             steps: int = 8, step_beats: float = 0.5, vel: float = 0.55,
             pattern: str = "updown", rev: float = 0.74) -> None:
    mids = [n2m(c) for c in chord]
    if pattern == "up":
        seq = [mids[i % len(mids)] for i in range(steps)]
    elif pattern == "down":
        seq = [mids[-(i % len(mids)) - 1] for i in range(steps)]
    else:  # sweeping updown
        up_dn = mids + mids[-2:0:-1] if len(mids) > 2 else mids
        seq = [up_dn[i % len(up_dn)] for i in range(steps)]
    for i, m in enumerate(seq):
        human = float(tr.rng.uniform(-0.008, 0.008))
        accent = 1.0 + (0.14 if i % 4 == 0 else (-0.06 if i % 2 == 1 else 0.0))
        synth_harp(tr, m, start + i * step_beats * beat + human,
                   dur=beat * 2.2, vel=vel * accent, rev=rev)


def string_pad(tr: StereoTrack, notes: list[str], start: float, dur: float,
               vel: float = 0.55, attack: float = 0.35, release: float = 0.65,
               bright: float = 0.95, rev: float = 0.72) -> None:
    n = len(notes)
    for i, nt in enumerate(notes):
        pan = -0.42 + (0.84 * i / max(n - 1, 1)) if n > 1 else 0.0
        synth_strings(tr, nt, start, dur, vel=vel, pan=pan, width=0.35,
                      attack=attack, release=release, bright=bright, rev=rev)


def play_melody(tr: StereoTrack, instr_fn, events: list[tuple[str | None, float, float, float]],
                beat: float, offset_beats: float = 0.0, **kwargs) -> None:
    """events: list of (note_or_None, start_beat, dur_beats, vel)."""
    for nt, sb, db, vel in events:
        if nt is None:
            continue
        instr_fn(tr, nt, (offset_beats + sb) * beat, db * beat, vel=vel, **kwargs)


# ---------------------------------------------------------------------------
# TRACK 01 — Prelude of the Sevenfold (~52s, seamless loop)
# Key: D minor / F major luminous | 74 BPM | 16 bars × 4 beats = 51.89s
# ---------------------------------------------------------------------------

def compose_01_prelude() -> np.ndarray:
    bpm = 74.0
    beat = 60.0 / bpm
    bars = 16
    tr = StereoTrack(bars * 4 * beat, loop=True, seed=101)

    # Shimmering arpeggiated progression (classic FF Prelude meets Sevenfold mystery)
    prog = [
        (["D3", "A3", "D4", "E4", "F4", "A4", "D5"], "D2"),   # Dm9
        (["Bb2", "F3", "Bb3", "C4", "D4", "F4", "Bb4"], "Bb1"),# Bbmaj9
        (["C3", "G3", "C4", "D4", "E4", "G4", "C5"], "C2"),   # C9
        (["A2", "E3", "A3", "C#4", "E4", "G4", "A4"], "A1"),  # A7
        (["D3", "A3", "D4", "F4", "A4", "D5", "F5"], "D2"),   # Dm
        (["G2", "D3", "G3", "Bb3", "D4", "F4", "A4"], "G1"),  # Gm9
        (["F2", "C3", "F3", "A3", "C4", "E4", "A4"], "F1"),   # Fmaj7
        (["A2", "E3", "A3", "B3", "D4", "E4", "A4"], "A1"),   # A7sus4
        (["Bb2", "F3", "A3", "D4", "F4", "A4", "D5"], "Bb1"), # Bbmaj7
        (["C3", "G3", "C4", "E4", "G4", "C5", "E5"], "C2"),   # C
        (["D3", "A3", "D4", "F4", "A4", "C5", "E5"], "D2"),   # Dm9
        (["G2", "D3", "Bb3", "D4", "F4", "Bb4", "D5"], "G1"), # Gm7
        (["Eb2", "Bb2", "Eb3", "G3", "Bb3", "D4", "G4"], "Eb1"),# Ebmaj7 (magical lift!)
        (["F2", "C3", "F3", "A3", "C4", "F4", "A4"], "F1"),   # F
        (["G2", "D3", "G3", "Bb3", "D4", "G4", "A4"], "G1"),  # Gm9
        (["A2", "E3", "A3", "C#4", "E4", "G4", "C#5"], "A1"), # A7 -> loop to Dm!
    ]

    for b, (arp, bass) in enumerate(prog):
        t0 = b * 4 * beat
        # Continuous shimmering crystal harp cascade (16th-ish flowing 8ths/triplets)
        dyn = 0.42 + 0.16 * math.sin(math.pi * b / 15.0)
        harp_arp(tr, arp, t0, beat, steps=12, step_beats=4.0 / 12.0, vel=dyn, pattern="updown", rev=0.78)
        # Deep warm contrabass & cello swell
        if b >= 2:
            sv = 0.36 + 0.24 * (b / 15.0) if b < 12 else 0.62 - 0.18 * ((b - 12) / 4.0)
            synth_strings(tr, bass, t0, 3.95 * beat, vel=sv * 0.9, pan=-0.25, attack=0.45, release=0.75, bright=0.75)
        # Warm rising string harmony chords from bar 4
        if b >= 4:
            sv = 0.34 + 0.28 * math.sin(math.pi * (b - 4) / 11.0)
            voicing = [arp[1], arp[2], arp[3], arp[4]]
            string_pad(tr, voicing, t0, 3.9 * beat, vel=sv, attack=0.48, release=0.80, bright=0.92, rev=0.78)

    # Fragile Celesta announcing the Sevenfold Crystal leitmotif (D - A - G - F - E - A)
    celesta_mel = [
        # Statement 1 (bars 2–5)
        ("D6", 8.0, 1.5, 0.52), ("A6", 9.5, 0.5, 0.58), ("G6", 10.0, 1.0, 0.54),
        ("F6", 11.0, 1.0, 0.52), ("E6", 12.0, 1.5, 0.50), ("A6", 13.5, 2.5, 0.55),
        # Answering sigh (bars 6–7)
        ("F6", 24.0, 1.0, 0.48), ("E6", 25.0, 1.0, 0.45), ("D6", 26.0, 2.0, 0.48),
        ("C6", 28.0, 1.5, 0.44), ("D6", 29.5, 0.5, 0.46), ("E6", 30.0, 2.0, 0.48),
        # Luminous octave sparkle (bars 12–15)
        ("D6", 48.0, 1.5, 0.52), ("A6", 49.5, 0.5, 0.58), ("G6", 50.0, 1.0, 0.52),
        ("F6", 51.0, 1.0, 0.50), ("E6", 52.0, 2.0, 0.46), ("C#6", 54.0, 1.0, 0.42),
        ("A5", 55.0, 1.0, 0.44), ("E6", 58.0, 2.0, 0.42), ("A6", 60.0, 3.0, 0.40),
    ]
    for nt, sb, db, vel in celesta_mel:
        synth_celesta(tr, nt, sb * beat, dur=db * beat + 1.4, vel=vel, rev=0.84)

    # Soaring Violin & Flute statement of Sevenfold leitmotif in bars 8–12
    hero_mel = [
        ("D5", 32.0, 1.5, 0.72), ("A5", 33.5, 0.5, 0.78), ("G5", 34.0, 1.0, 0.74),
        ("F5", 35.0, 1.0, 0.72), ("E5", 36.0, 1.5, 0.70), ("A5", 37.5, 2.5, 0.80),
        ("Bb5", 40.0, 1.5, 0.76), ("A5", 41.5, 0.5, 0.70), ("G5", 42.0, 1.0, 0.68),
        ("F5", 43.0, 1.0, 0.66), ("E5", 44.0, 1.5, 0.68), ("F5", 45.5, 0.5, 0.70),
        ("G5", 46.0, 2.0, 0.72),
    ]
    play_melody(tr, synth_flute, hero_mel, beat, pan=-0.16, rev=0.76)
    for nt, sb, db, vel in hero_mel:
        synth_strings(tr, nt, sb * beat, db * beat, vel=vel * 0.74, pan=0.14,
                      attack=0.16, release=0.45, bright=1.08, rev=0.75)

    # Distant golden French horn pedal in climax (bars 8–11)
    for b, nt in [(8, "Bb3"), (9, "C4"), (10, "D4"), (12, "Eb4"), (13, "F4")]:
        synth_brass(tr, nt, b * 4 * beat, 3.8 * beat, vel=0.44, pan=-0.28, kind="horn", rev=0.78)

    # Gentle shimmer cymbal crest into bar 8 climax
    synth_cymbal(tr, 6.2 * 4 * beat, vel=0.30, dur=2.6 * beat + 1.2, swell=True, rev=0.82)

    ir = build_hall_ir(rt60=3.1, predelay_ms=26.0, damping_hz=4500.0, seed=11)
    return apply_reverb_and_master(tr, ir, wet_gain=0.48, width=1.18, target_peak_db=-1.2)


# ---------------------------------------------------------------------------
# TRACK 02 — Zeal & Lindblum (~56s, seamless loop)
# Key: C Lydian (F# wonder!) | 102 BPM | 24 bars × 4 beats = 56.47s
# ---------------------------------------------------------------------------

def compose_02_zeal() -> np.ndarray:
    bpm = 102.0
    beat = 60.0 / bpm
    bars = 24
    tr = StereoTrack(bars * 4 * beat, loop=True, seed=202)

    # Radiant C Lydian air-city harmony: C - D/C - Bm7 - Em9 - F#m7b5/A - D - Gmaj7 - G
    prog_a = [
        (["C3", "G3", "B3", "E4", "F#4", "G4"], "C2"),
        (["D3", "F#3", "A3", "D4", "E4", "F#4"], "C2"),
        (["B2", "F#3", "A3", "D4", "F#4", "A4"], "B1"),
        (["E3", "G3", "B3", "D4", "F#4", "G4"], "E2"),
        (["C3", "G3", "B3", "E4", "F#4", "B4"], "C2"),
        (["D3", "A3", "C4", "F#4", "A4", "D5"], "D2"),
        (["G2", "D3", "F#3", "B3", "D4", "F#4"], "G1"),
        (["G2", "D3", "G3", "B3", "D4", "G4"], "G1"),
    ]
    prog_b = [
        (["A2", "E3", "G3", "B3", "C4", "E4"], "A1"),
        (["D3", "F#3", "A3", "C4", "E4", "F#4"], "D2"),
        (["G2", "D3", "F#3", "B3", "D4", "G4"], "G1"),
        (["E3", "G3", "B3", "D4", "E4", "G4"], "E2"),
        (["F3", "A3", "C4", "E4", "G4", "B4"], "F2"),
        (["E3", "G3", "B3", "D4", "F#4", "A4"], "E2"),
        (["D3", "F#3", "A3", "D4", "E4", "G4"], "D2"),
        (["G2", "D3", "G3", "B3", "D4", "F#4"], "G1"),
    ]
    full_prog = prog_a + prog_b + prog_a

    for b, (chord, bass) in enumerate(full_prog):
        t0 = b * 4 * beat
        # Dancing harp/lute arpeggio with joyous Lydian bounce
        harp_arp(tr, chord, t0, beat, steps=8, step_beats=0.5, vel=0.50 if b < 16 else 0.56,
                 pattern="updown", rev=0.70)
        # Lush warm bass & mid strings
        synth_strings(tr, bass, t0, 3.95 * beat, vel=0.50, pan=-0.28, attack=0.30, release=0.55, bright=0.80)
        pad_vel = 0.34 if b < 8 else (0.44 if b < 16 else 0.50)
        string_pad(tr, chord[1:5], t0, 3.9 * beat, vel=pad_vel, attack=0.34, release=0.55, bright=1.02)

        # Delicate floating celesta wind-chimes on alternating sky-city bars
        if b % 2 == 0:
            synth_celesta(tr, chord[-1], t0 + 0.0, dur=2.2 * beat, vel=0.28, rev=0.84)
            synth_celesta(tr, chord[-2], t0 + 2.5 * beat, dur=1.8 * beat, vel=0.22, rev=0.84)

    # Radiant Flute Melody quoting C Lydian Sevenfold motif: C - G - F# - E - D - G
    flute_a = [
        ("C5", 0.0, 1.5, 0.78), ("G5", 1.5, 0.5, 0.84), ("F#5", 2.0, 1.0, 0.82),
        ("E5", 3.0, 1.0, 0.76), ("D5", 4.0, 1.5, 0.74), ("G5", 5.5, 2.5, 0.82),
        ("F#5", 8.0, 1.0, 0.76), ("G5", 9.0, 0.5, 0.78), ("A5", 9.5, 0.5, 0.80),
        ("B5", 10.0, 2.0, 0.84), ("G5", 12.0, 1.0, 0.74), ("F#5", 13.0, 1.0, 0.72),
        ("E5", 14.0, 1.5, 0.76), ("D5", 15.5, 0.5, 0.72),
        ("C5", 16.0, 1.0, 0.76), ("E5", 17.0, 1.0, 0.78), ("G5", 18.0, 1.0, 0.82),
        ("F#5", 19.0, 1.0, 0.80), ("A5", 20.0, 1.5, 0.84), ("G5", 21.5, 0.5, 0.76),
        ("F#5", 22.0, 1.5, 0.78), ("D5", 23.5, 0.5, 0.72),
        ("B4", 24.0, 1.5, 0.74), ("D5", 25.5, 0.5, 0.76), ("F#5", 26.0, 2.0, 0.80),
        ("G5", 28.0, 1.0, 0.78), ("A5", 29.0, 1.0, 0.80), ("G5", 30.0, 2.0, 0.76),
    ]
    play_melody(tr, synth_flute, flute_a, beat, offset_beats=0.0, pan=-0.18, rev=0.72)

    # B-Section: Singing Oboe & Flute duet soaring through clouds
    oboe_b = [
        ("E5", 0.0, 1.5, 0.76), ("C5", 1.5, 0.5, 0.70), ("G5", 2.0, 2.0, 0.82),
        ("F#5", 4.0, 1.5, 0.78), ("E5", 5.5, 0.5, 0.72), ("D5", 6.0, 2.0, 0.74),
        ("B4", 8.0, 1.0, 0.72), ("D5", 9.0, 1.0, 0.74), ("G5", 10.0, 1.5, 0.80),
        ("F#5", 11.5, 0.5, 0.74), ("E5", 12.0, 2.0, 0.78), ("B4", 14.0, 2.0, 0.70),
        ("A5", 16.0, 1.5, 0.82), ("G5", 17.5, 0.5, 0.76), ("F#5", 18.0, 1.0, 0.78),
        ("E5", 19.0, 1.0, 0.74), ("G5", 20.0, 1.5, 0.80), ("F#5", 21.5, 0.5, 0.76),
        ("E5", 22.0, 2.0, 0.78), ("D5", 24.0, 1.5, 0.74), ("E5", 25.5, 0.5, 0.74),
        ("F#5", 26.0, 2.0, 0.80), ("G5", 28.0, 2.0, 0.82), ("B5", 30.0, 2.0, 0.78),
    ]
    play_melody(tr, synth_oboe, oboe_b, beat, offset_beats=32.0, pan=0.18, rev=0.72)

    # Return A' (bars 16–23): Flute + soaring octave violins + regal French horns!
    play_melody(tr, synth_flute, flute_a, beat, offset_beats=64.0, pan=-0.16, rev=0.72)
    for nt, sb, db, vel in flute_a:
        synth_strings(tr, nt, (64.0 + sb) * beat, db * beat, vel=vel * 0.65,
                      pan=0.22, attack=0.14, release=0.40, bright=1.12)

    # Regal French horn counterline throughout B and A'
    horn_lines = [
        ("G3", 32.0, 4.0, 0.55), ("A3", 36.0, 4.0, 0.58), ("B3", 40.0, 4.0, 0.60),
        ("G3", 44.0, 4.0, 0.55), ("C4", 48.0, 4.0, 0.62), ("B3", 52.0, 4.0, 0.58),
        ("A3", 56.0, 4.0, 0.58), ("D4", 60.0, 4.0, 0.60),
        ("G4", 64.0, 3.0, 0.60), ("F#4", 67.0, 1.0, 0.55), ("D4", 68.0, 4.0, 0.58),
        ("B3", 72.0, 4.0, 0.56), ("E4", 76.0, 4.0, 0.62), ("C4", 80.0, 4.0, 0.60),
        ("D4", 84.0, 4.0, 0.62), ("G4", 88.0, 4.0, 0.60), ("B3", 92.0, 4.0, 0.52),
    ]
    play_melody(tr, synth_brass, horn_lines, beat, pan=-0.26, kind="horn", rev=0.74)

    # Gentle distant timpani heartbeats in majestic return
    for b, nt in [(16, "C2"), (18, "B1"), (20, "C2"), (21, "D2"), (22, "G1")]:
        synth_timpani(tr, nt, b * 4 * beat, vel=0.45, pan=-0.20, rev=0.62)

    ir = build_hall_ir(rt60=2.8, predelay_ms=24.0, damping_hz=4800.0, seed=22)
    return apply_reverb_and_master(tr, ir, wet_gain=0.45, width=1.18, target_peak_db=-1.2)


# ---------------------------------------------------------------------------
# TRACK 03 — Epoch & the Sky-Sea (~56s, seamless loop)
# Key: G major heroic (*Skies of Arcadia*!) | 120 BPM | 28 bars × 4 beats = 56.0s
# ---------------------------------------------------------------------------

def compose_03_epoch() -> np.ndarray:
    bpm = 120.0
    beat = 60.0 / bpm
    bars = 28
    tr = StereoTrack(bars * 4 * beat, loop=True, seed=303)

    # 4-bar soaring sky-pirate intro -> 8-bar heroic A -> 8-bar soaring B -> 8-bar triumphant A'
    intro = [
        (["G2", "D3", "G3", "B3", "D4"], "G2"),
        (["F2", "C3", "F3", "A3", "C4"], "F2"),
        (["Eb2", "Bb2", "Eb3", "G3", "Bb3"], "Eb2"),
        (["D2", "A2", "D3", "F#3", "A3"], "D2"),
    ]
    sec_a = [
        (["G2", "D3", "G3", "B3", "D4"], "G2"),
        (["D2", "A2", "D3", "F#3", "A3"], "D2"),
        (["E2", "B2", "E3", "G3", "B3"], "E2"),
        (["B2", "F#3", "B3", "D4", "F#4"], "B1"),
        (["C3", "G3", "C4", "E4", "G4"], "C2"),
        (["G2", "D3", "G3", "B3", "D4"], "G1"),
        (["A2", "E3", "A3", "C4", "E4"], "A1"),
        (["D2", "A2", "D3", "F#3", "A3"], "D2"),
    ]
    sec_b = [
        (["E2", "B2", "E3", "G3", "B3"], "E2"),
        (["C3", "G3", "C4", "E4", "G4"], "C2"),
        (["D2", "A2", "D3", "F#3", "A3"], "D2"),
        (["G2", "D3", "G3", "B3", "D4"], "G2"),
        (["C3", "G3", "C4", "E4", "G4"], "C2"),
        (["A2", "E3", "A3", "C4", "E4"], "A1"),
        (["F2", "C3", "F3", "A3", "C4"], "F2"),
        (["D2", "A2", "D3", "F#3", "A3"], "D2"),
    ]
    full_prog = intro + sec_a + sec_b + sec_a

    for b, (chord, bass) in enumerate(full_prog):
        t0 = b * 4 * beat
        # Buoyant spiccato string propulsion on 8th notes
        for step in range(8):
            idx = [0, 2, 1, 3, 2, 3, 1, 2][step]
            nt = chord[idx % len(chord)]
            acc = 0.56 if step in (0, 3, 6) else 0.36
            synth_strings(tr, nt, t0 + step * 0.5 * beat, 0.14, vel=acc,
                          pan=-0.35 if step % 2 == 0 else 0.35, spiccato=True, rev=0.45)

        # Heroic bass anchor + warm chord bed
        synth_strings(tr, bass, t0, 3.8 * beat, vel=0.62, pan=-0.22, attack=0.14, release=0.35, bright=0.88)
        string_pad(tr, chord[1:], t0, 3.9 * beat, vel=0.38 if b < 4 else 0.46,
                   attack=0.22, release=0.42, bright=1.05)

        # Sweeping glissando-like harp swells every 2 bars
        if b % 2 == 0:
            harp_arp(tr, chord + [chord[2].replace("3", "4").replace("4", "5")],
                     t0, beat, steps=8, step_beats=0.25, vel=0.52, pattern="up", rev=0.68)

        # Buoyant JRPG adventure march: timpani + crisp orchestral snare
        synth_timpani(tr, bass, t0, vel=0.68 if b >= 4 else 0.52, pan=-0.24)
        if b % 4 == 3:
            # Exciting bar-end timpani & snare fill!
            synth_timpani(tr, bass, t0 + 2.5 * beat, vel=0.58)
            synth_snare(tr, t0 + 2.0 * beat, vel=0.46, tight=True)
            synth_snare(tr, t0 + 2.5 * beat, vel=0.50, tight=True)
            synth_snare(tr, t0 + 3.0 * beat, vel=0.56, tight=True)
            synth_snare(tr, t0 + 3.5 * beat, vel=0.64, tight=True)
            synth_cymbal(tr, t0 + 3.0 * beat, vel=0.28, dur=1.4, swell=True)
        else:
            synth_snare(tr, t0 + 1.0 * beat, vel=0.38, tight=True)
            synth_snare(tr, t0 + 2.5 * beat, vel=0.30, tight=True)
            synth_snare(tr, t0 + 3.0 * beat, vel=0.44, tight=True)
            synth_snare(tr, t0 + 3.5 * beat, vel=0.28, tight=True)

    # Opening wind-in-the-sails brass flourish (bars 0–3)
    intro_brass = [
        ("G4", 0.0, 2.5, 0.72), ("A4", 2.5, 0.5, 0.68), ("B4", 3.0, 1.0, 0.78),
        ("C5", 4.0, 2.5, 0.76), ("B4", 6.5, 0.5, 0.70), ("A4", 7.0, 1.0, 0.74),
        ("Bb4", 8.0, 2.0, 0.78), ("G4", 10.0, 1.0, 0.72), ("Bb4", 11.0, 1.0, 0.76),
        ("A4", 12.0, 3.0, 0.80),
    ]
    play_melody(tr, synth_brass, intro_brass, beat, pan=0.0, kind="trumpet", rev=0.58)
    synth_cymbal(tr, 16.0 * beat, vel=0.48, dur=2.6, swell=False)

    # Heroic A Melody quoting G major Sevenfold Crystal: G - D - C - B - A - D
    mel_a = [
        ("G4", 0.0, 1.5, 0.86), ("D5", 1.5, 0.5, 0.90), ("C5", 2.0, 1.0, 0.84),
        ("B4", 3.0, 1.0, 0.82), ("A4", 4.0, 1.5, 0.82), ("D5", 5.5, 2.5, 0.88),
        ("E5", 8.0, 1.5, 0.86), ("D5", 9.5, 0.5, 0.80), ("B4", 10.0, 1.0, 0.82),
        ("G4", 11.0, 1.0, 0.78), ("F#4", 12.0, 1.5, 0.80), ("G4", 13.5, 0.5, 0.82),
        ("A4", 14.0, 2.0, 0.84),
        ("C5", 16.0, 1.5, 0.88), ("B4", 17.5, 0.5, 0.82), ("A4", 18.0, 1.0, 0.82),
        ("G4", 19.0, 1.0, 0.80), ("B4", 20.0, 1.5, 0.86), ("D5", 21.5, 0.5, 0.88),
        ("G5", 22.0, 2.0, 0.92), ("E5", 24.0, 1.5, 0.86), ("D5", 25.5, 0.5, 0.80),
        ("C5", 26.0, 1.0, 0.82), ("B4", 27.0, 1.0, 0.80), ("A4", 28.0, 2.5, 0.84),
        ("D5", 30.5, 1.5, 0.86),
    ]
    # A section: French Horn lead + Flute shimmer octave
    play_melody(tr, synth_brass, mel_a, beat, offset_beats=16.0, pan=-0.10, kind="horn", rev=0.58)
    for nt, sb, db, vel in mel_a:
        synth_strings(tr, n2m(nt) + 12, (16.0 + sb) * beat, db * beat, vel=vel * 0.52,
                      pan=0.22, attack=0.10, release=0.28, bright=1.12)

    # B section: Soaring octave strings + heroic flutes flying over sunlit clouds
    mel_b = [
        ("B4", 0.0, 1.5, 0.82), ("E5", 1.5, 0.5, 0.86), ("G5", 2.0, 2.0, 0.90),
        ("E5", 4.0, 1.5, 0.82), ("C5", 5.5, 0.5, 0.78), ("G5", 6.0, 2.0, 0.88),
        ("F#5", 8.0, 1.5, 0.86), ("E5", 9.5, 0.5, 0.80), ("D5", 10.0, 2.0, 0.84),
        ("B4", 12.0, 1.0, 0.78), ("D5", 13.0, 1.0, 0.82), ("G5", 14.0, 2.0, 0.90),
        ("E5", 16.0, 1.5, 0.84), ("D5", 17.5, 0.5, 0.80), ("C5", 18.0, 2.0, 0.82),
        ("C5", 20.0, 1.5, 0.80), ("E5", 21.5, 0.5, 0.84), ("A5", 22.0, 2.0, 0.88),
        ("F5", 24.0, 1.5, 0.84), ("E5", 25.5, 0.5, 0.80), ("D5", 26.0, 1.0, 0.82),
        ("C5", 27.0, 1.0, 0.78), ("D5", 28.0, 3.0, 0.86), ("F#5", 31.0, 1.0, 0.80),
    ]
    play_melody(tr, synth_flute, mel_b, beat, offset_beats=48.0, pan=-0.16, rev=0.66)
    for nt, sb, db, vel in mel_b:
        synth_strings(tr, nt, (48.0 + sb) * beat, db * beat, vel=vel * 0.76,
                      pan=0.14, attack=0.10, release=0.28, bright=1.16)

    # Triumphant A' return: Full brass + soaring octave strings!
    play_melody(tr, synth_brass, mel_a, beat, offset_beats=80.0, pan=0.06, kind="trumpet", rev=0.56)
    play_melody(tr, synth_brass, mel_a, beat, offset_beats=80.0, pan=-0.20, kind="horn", rev=0.58)
    for nt, sb, db, vel in mel_a:
        synth_strings(tr, n2m(nt) + 12, (80.0 + sb) * beat, db * beat, vel=vel * 0.68,
                      pan=0.0, attack=0.09, release=0.26, bright=1.18)
    synth_cymbal(tr, 80.0 * beat, vel=0.50, dur=2.6, swell=False)

    ir = build_hall_ir(rt60=2.3, predelay_ms=20.0, damping_hz=5000.0, seed=33)
    return apply_reverb_and_master(tr, ir, wet_gain=0.39, width=1.15, target_peak_db=-1.0)


# ---------------------------------------------------------------------------
# TRACK 04 — Mist Village Elegy (~58s, seamless loop)
# Key: A Dorian | 66 BPM | 16 bars × 4 beats = 58.18s
# ---------------------------------------------------------------------------

def compose_04_mist() -> np.ndarray:
    bpm = 66.0
    beat = 60.0 / bpm
    bars = 16
    tr = StereoTrack(bars * 4 * beat, loop=True, seed=404)

    # Heartbreakingly tender A Dorian elegy (raised F# gives wistful medieval longing)
    prog = [
        (["A2", "E3", "B3", "C4", "E4"], "A1"),   # Am9
        (["D2", "A2", "F#3", "C4", "E4"], "D2"),  # D9/F# (classic Dorian glow)
        (["F2", "C3", "E3", "A3", "C4"], "F1"),   # Fmaj7
        (["E2", "B2", "E3", "A3", "B3"], "E1"),   # E7sus4
        (["A2", "E3", "B3", "C4", "E4"], "A1"),   # Am9
        (["G2", "D3", "F#3", "B3", "D4"], "G1"),  # Gmaj7
        (["F2", "C3", "E3", "A3", "D4"], "F1"),   # Fmaj13
        (["E2", "B2", "D3", "G#3", "B3"], "E1"),  # E7
        (["C3", "G3", "B3", "D4", "E4"], "C2"),   # Cmaj9
        (["D3", "A3", "D4", "F#4", "A4"], "D2"),  # D
        (["B2", "F#3", "A3", "D4", "F#4"], "B1"), # Bm7
        (["E2", "B2", "E3", "G3", "B3"], "E1"),   # Em7
        (["F2", "C3", "E3", "A3", "C4"], "F1"),   # Fmaj7
        (["D2", "A2", "F#3", "A3", "D4"], "D2"),  # D/F#
        (["B2", "E3", "G3", "A3", "D4"], "B1"),   # Bm7b5/E7sus feel
        (["E2", "B2", "E3", "G#3", "B3"], "E1"),  # E7 -> resolves tenderly to Am9
    ]

    for b, (chord, bass) in enumerate(prog):
        t0 = b * 4 * beat
        # Lonely intimate grand piano arpeggio broken chords
        for i in range(4):
            nt = chord[i % len(chord)]
            vel = 0.50 - (0.04 if i in (1, 3) else 0.0)
            synth_piano(tr, nt, t0 + i * beat, dur=beat * 1.9, vel=vel, rev=0.66)
        synth_piano(tr, bass, t0, dur=3.8 * beat, vel=0.52, rev=0.64)
        # Echoing high piano fifth on beat 3.5 for lonely mist air
        if b in (0, 2, 4, 6, 8, 12, 14):
            synth_piano(tr, chord[-1], t0 + 3.0 * beat, dur=2.2 * beat, vel=0.34, rev=0.72)

        # Aching warm swelling strings enter tenderly from bar 4, peaking bar 10–12
        if b >= 4:
            sv = 0.30 + 0.34 * math.sin(math.pi * (b - 4) / 11.5)
            synth_strings(tr, bass, t0, 3.95 * beat, vel=sv * 0.95, pan=-0.26,
                          attack=0.55, release=0.90, bright=0.78, rev=0.80)
            string_pad(tr, chord[1:4], t0, 3.95 * beat, vel=sv,
                       attack=0.58, release=0.92, bright=0.88, rev=0.82)

    # Fragile distant music-box celesta quoting Sevenfold motif in intro & outro
    mbox = [
        ("A5", 0.0, 1.5, 0.36), ("E6", 1.5, 0.5, 0.40), ("D6", 2.0, 1.0, 0.36),
        ("C6", 3.0, 1.0, 0.34), ("B5", 4.0, 1.5, 0.34), ("E6", 5.5, 2.5, 0.38),
        ("F#6", 56.0, 1.5, 0.30), ("E6", 57.5, 0.5, 0.28), ("D6", 58.0, 2.0, 0.28),
        ("B5", 60.0, 2.0, 0.26), ("G#5", 62.0, 2.0, 0.24),
    ]
    for nt, sb, db, vel in mbox:
        synth_celesta(tr, nt, sb * beat, dur=db * beat + 1.5, vel=vel, rev=0.88)

    # Weeping solo oboe melody (bars 4–11) — A Dorian Sevenfold: A - E - D - C - B - E
    oboe_mel = [
        ("A4", 16.0, 1.5, 0.72), ("E5", 17.5, 0.5, 0.78), ("D5", 18.0, 1.0, 0.74),
        ("C5", 19.0, 1.0, 0.70), ("B4", 20.0, 1.5, 0.68), ("E5", 21.5, 2.5, 0.76),
        ("F5", 24.0, 1.5, 0.74), ("E5", 25.5, 0.5, 0.68), ("D5", 26.0, 1.0, 0.68),
        ("C5", 27.0, 1.0, 0.66), ("B4", 28.0, 3.0, 0.70),
        ("E5", 32.0, 1.5, 0.76), ("D5", 33.5, 0.5, 0.70), ("C5", 34.0, 1.0, 0.70),
        ("B4", 35.0, 1.0, 0.68), ("A4", 36.0, 1.5, 0.72), ("F#5", 37.5, 2.5, 0.78),
        ("G5", 40.0, 1.5, 0.80), ("F#5", 41.5, 0.5, 0.74), ("E5", 42.0, 1.0, 0.74),
        ("D5", 43.0, 1.0, 0.72), ("E5", 44.0, 2.5, 0.76), ("B4", 46.5, 1.5, 0.66),
    ]
    play_melody(tr, synth_oboe, oboe_mel, beat, pan=0.18, rev=0.78)

    # Answering delicate solo flute sigh & swelling high violins (bars 12–15)
    flute_coda = [
        ("C5", 48.0, 1.5, 0.68), ("B4", 49.5, 0.5, 0.64), ("A4", 50.0, 2.0, 0.66),
        ("F#5", 52.0, 1.5, 0.70), ("E5", 53.5, 0.5, 0.66), ("D5", 54.0, 2.0, 0.64),
        ("B4", 56.0, 2.0, 0.60), ("A4", 58.0, 1.0, 0.58), ("B4", 59.0, 1.0, 0.60),
        ("G#4", 60.0, 2.5, 0.58), ("B4", 62.5, 1.5, 0.54),
    ]
    play_melody(tr, synth_flute, flute_coda, beat, pan=-0.18, rev=0.80)
    for nt, sb, db, vel in oboe_mel[12:]:
        synth_strings(tr, nt, sb * beat, db * beat, vel=vel * 0.55, pan=-0.12,
                      attack=0.28, release=0.65, bright=0.92, rev=0.82)

    ir = build_hall_ir(rt60=3.2, predelay_ms=28.0, damping_hz=3900.0, seed=44)
    return apply_reverb_and_master(tr, ir, wet_gain=0.50, width=1.16, target_peak_db=-1.6)


# ---------------------------------------------------------------------------
# TRACK 05 — Mako & Ash (~52s, seamless loop)
# Key: C# minor / industrial rain-noir | 92 BPM | 20 bars × 4 beats = 52.17s
# ---------------------------------------------------------------------------

def compose_05_mako() -> np.ndarray:
    bpm = 92.0
    beat = 60.0 / bpm
    bars = 20
    tr = StereoTrack(bars * 4 * beat, loop=True, seed=505)

    # Subtle continuous rain & distant Mako reactor hum bed (loop-safe filtered noise)
    N = tr.n_samples
    t_all = np.arange(N, dtype=np.float64) / SR
    rain_l = sosfilt(sos_bp(900.0, 5200.0, order=1), tr.rng.standard_normal(N))
    rain_r = sosfilt(sos_bp(900.0, 5200.0, order=1), tr.rng.standard_normal(N))
    # Gentle breathing wave envelope matching loop period
    rain_mod = 0.78 + 0.22 * np.sin(2.0 * math.pi * t_all / tr.duration_sec * 2.0)
    drone = (
        0.55 * np.sin(2.0 * math.pi * m2f(n2m("C#1")) * t_all)
        + 0.30 * np.sin(2.0 * math.pi * m2f(n2m("G#1")) * t_all)
    ) * (0.65 + 0.35 * np.sin(2.0 * math.pi * t_all / tr.duration_sec * 3.0))
    tr.add_stereo(rain_l * rain_mod * 0.015 + drone * 0.048,
                  rain_r * rain_mod * 0.015 + drone * 0.048,
                  0.0, gain=1.0, rev=0.25)

    # Noir industrial progression in C# minor
    prog = [
        (["C#3", "G#3", "B3", "E4"], "C#2"),
        (["C#3", "G#3", "A3", "E4"], "C#2"),
        (["A2", "E3", "G#3", "B3"], "A1"),
        (["G#2", "D#3", "F#3", "B3"], "G#1"),
    ] * 5

    for b, (chord, bass) in enumerate(prog):
        t0 = b * 4 * beat
        # Low pulsing contrabass / synth ostinato (8th notes with brooding tension)
        for s in range(8):
            osc_nt = bass if s not in (3, 7) else (n2m(bass) + 7)
            cut = 300.0 + 180.0 * math.sin(math.pi * b / 19.0)
            vel = 0.62 if s % 2 == 0 else 0.36
            synth_synth_pulse_bass(tr, osc_nt, t0 + s * 0.5 * beat, 0.32 * beat,
                                   vel=vel, pan=-0.10, cutoff=cut, rev=0.22)

        # Crisp hypnotic clockwork ticks (alternating stereo tick/tock)
        for s in range(4):
            synth_tick(tr, t0 + s * beat, vel=0.38 if s in (0, 2) else 0.24,
                       high=(s % 2 == 0), pan=0.32 if s % 2 == 0 else -0.32)
        if b >= 8 and b % 2 == 1:
            synth_tick(tr, t0 + 3.5 * beat, vel=0.20, high=True, pan=0.40)

        # Subtle muffled industrial pulse thud on beat 1 (and 2.5 later)
        if b >= 4:
            synth_taiko(tr, t0, vel=0.36, pitch_hz=56.0, pan=0.0, rev=0.48)
        if b >= 10:
            synth_taiko(tr, t0 + 2.5 * beat, vel=0.24, pitch_hz=52.0, pan=0.0, rev=0.48)

        # Dark brooding string pad swells
        sv = 0.28 if b < 8 else (0.42 if b < 16 else 0.34)
        string_pad(tr, chord[:3], t0, 3.95 * beat, vel=sv, attack=0.45, release=0.70,
                   bright=0.68, rev=0.76)

        # Melancholic nocturnal grand piano chords (sparse, spacious, haunted)
        if b % 2 == 0:
            for j, nt in enumerate(chord):
                synth_piano(tr, nt, t0 + j * 0.045, dur=3.2 * beat, vel=0.48, rev=0.72)
        else:
            synth_piano(tr, chord[-1], t0 + 1.5 * beat, dur=2.2 * beat, vel=0.42, rev=0.76)
            synth_piano(tr, chord[-2], t0 + 2.5 * beat, dur=2.0 * beat, vel=0.36, rev=0.76)

    # Hollow glass bell stating the Sevenfold motif in C# minor: C# - G# - F# - E - D# - G#
    bell_motif = [
        ("C#6", 8.0, 2.2, 0.56), ("G#5", 10.0, 1.8, 0.50), ("F#5", 12.0, 1.8, 0.48),
        ("E5", 14.0, 2.0, 0.50), ("D#5", 16.0, 2.2, 0.46), ("G#5", 18.0, 3.0, 0.52),
        # Haunted repeat an octave higher at bar 12
        ("C#6", 48.0, 2.0, 0.58), ("G#6", 50.0, 1.2, 0.52), ("F#6", 51.2, 1.8, 0.48),
        ("E6", 53.0, 1.8, 0.46), ("D#6", 55.0, 2.0, 0.44), ("G#6", 57.0, 3.0, 0.50),
    ]
    for nt, sb, db, vel in bell_motif:
        synth_glass_bell(tr, nt, sb * beat, dur=db * beat + 1.2, vel=vel,
                         pan=-0.22 if sb < 30 else 0.24, rev=0.86)

    # Lonely echoing piano lament quoting the motif in bars 6–11
    noir_piano = [
        ("C#5", 24.0, 1.5, 0.62), ("G#5", 25.5, 0.5, 0.58), ("F#5", 26.0, 1.5, 0.56),
        ("E5", 27.5, 0.5, 0.52), ("D#5", 28.0, 2.0, 0.54), ("C#5", 30.0, 2.0, 0.50),
        ("E5", 32.0, 1.5, 0.58), ("D#5", 33.5, 0.5, 0.54), ("B4", 34.0, 2.0, 0.52),
        ("G#4", 36.0, 1.5, 0.50), ("B4", 37.5, 0.5, 0.52), ("C#5", 38.0, 3.0, 0.56),
    ]
    play_melody(tr, synth_piano, noir_piano, beat, rev=0.76)

    # Low lonely French horn sigh over sector VII mist (bars 12–16)
    horn_noir = [
        ("C#4", 48.0, 3.5, 0.46), ("B3", 52.0, 3.5, 0.44),
        ("A3", 56.0, 3.5, 0.48), ("G#3", 60.0, 3.8, 0.44),
    ]
    play_melody(tr, synth_brass, horn_noir, beat, pan=-0.24, kind="horn", rev=0.80)

    ir = build_hall_ir(rt60=3.0, predelay_ms=30.0, damping_hz=3600.0, seed=55)
    return apply_reverb_and_master(tr, ir, wet_gain=0.46, width=1.20, target_peak_db=-1.6)


# ---------------------------------------------------------------------------
# TRACK 06 — Clash of Eras (~54s, seamless loop)
# Key: D minor Uematsu battle anthem! | 138 BPM | 31 bars × 4 beats = 53.91s
# ---------------------------------------------------------------------------

def compose_06_clash() -> np.ndarray:
    bpm = 138.0
    beat = 60.0 / bpm
    bars = 31
    tr = StereoTrack(bars * 4 * beat, loop=True, seed=606)

    # 3-bar adrenaline intro + 8-bar A + 8-bar B + 4-bar heroic bridge + 8-bar A'
    intro = [("D2", "Dm"), ("D2", "Dm"), ("A1", "A7")]
    sec_a = [
        ("D2", "Dm"), ("D2", "Dm"), ("Bb1", "Bb"), ("C2", "C"),
        ("D2", "Dm"), ("F2", "F"), ("G2", "Gm"), ("A1", "A7"),
    ]
    sec_b = [
        ("G1", "Gm"), ("A1", "A7"), ("D2", "Dm"), ("Bb1", "Bb"),
        ("C2", "C"), ("F2", "F"), ("E2", "Em7b5"), ("A1", "A7"),
    ]
    bridge = [("Bb1", "Bb"), ("C2", "C"), ("D2", "Dm"), ("A1", "A7")]
    chords_map = {
        "Dm": ["D3", "F3", "A3", "D4"],
        "Bb": ["Bb2", "D3", "F3", "Bb3"],
        "C": ["C3", "E3", "G3", "C4"],
        "F": ["F2", "A2", "C3", "F3"],
        "Gm": ["G2", "Bb2", "D3", "G3"],
        "A7": ["A2", "C#3", "E3", "G3"],
        "Em7b5": ["E2", "G2", "Bb2", "D3"],
    }
    full = intro + sec_a + sec_b + bridge + sec_a

    for b, (bass, cname) in enumerate(full):
        t0 = b * 4 * beat
        ch = chords_map[cname]
        # Relentless driving Uematsu 16th/8th-note bass & spiccato string ostinato!
        bm = n2m(bass)
        for s in range(8):
            acc = 0.72 if s in (0, 3, 6) else 0.44
            nt = bm if s not in (2, 5, 7) else (bm + 12)
            synth_strings(tr, nt, t0 + s * 0.5 * beat, 0.11, vel=acc,
                          pan=-0.32, spiccato=True, rev=0.32)
            synth_strings(tr, ch[s % len(ch)], t0 + s * 0.5 * beat, 0.11, vel=acc * 0.78,
                          pan=0.36, spiccato=True, rev=0.36)
            # Tight driving bass pulse for battle weight
            if s % 2 == 0:
                synth_synth_pulse_bass(tr, bm, t0 + s * 0.5 * beat, 0.24 * beat,
                                       vel=0.58 if s == 0 else 0.42, cutoff=560.0, rev=0.14)

        # Syncopated punching brass stabs on classic Uematsu off-beats!
        if b < 3 or b % 2 == 1:
            for stab_b in (0.0, 1.5, 3.0):
                for cn in ch[1:]:
                    synth_brass(tr, cn, t0 + stab_b * beat, 0.22 * beat, vel=0.54,
                                pan=0.0, kind="trumpet", stabs=True, rev=0.38)
        else:
            # Sustained heroic brass bed on strong downbeats
            synth_brass(tr, ch[0], t0, 1.5 * beat, vel=0.56, pan=-0.22, kind="horn", rev=0.45)

        # Thunderous taiko / snare / timpani battle groove
        synth_taiko(tr, t0, vel=0.80, pitch_hz=66.0)
        synth_taiko(tr, t0 + 1.5 * beat, vel=0.58, pitch_hz=72.0)
        synth_taiko(tr, t0 + 2.5 * beat, vel=0.64, pitch_hz=64.0)
        synth_timpani(tr, bass, t0, vel=0.62, pan=-0.25)
        synth_snare(tr, t0 + 1.0 * beat, vel=0.64, tight=True)
        synth_snare(tr, t0 + 3.0 * beat, vel=0.68, tight=True)
        if b % 4 == 3 or b == 2:
            # Fierce snare roll into next section
            for k in range(4):
                synth_snare(tr, t0 + (3.0 + k * 0.25) * beat, vel=0.55 + k * 0.08, tight=True)
            synth_cymbal(tr, t0 + 3.0 * beat, vel=0.34, dur=1.2, swell=True)

    # Opening crash + furious string fanfare riff (bars 0–2)
    synth_cymbal(tr, 0.0, vel=0.56, dur=2.2)
    synth_cymbal(tr, 3 * 4 * beat, vel=0.54, dur=2.2)

    # Soaring heroic lead melody A quoting D minor Sevenfold motif (D - A - G - F - E - A)
    mel_a = [
        ("D5", 0.0, 1.0, 0.90), ("A5", 1.0, 0.5, 0.94), ("G5", 1.5, 0.5, 0.88),
        ("F5", 2.0, 1.0, 0.88), ("E5", 3.0, 1.0, 0.84), ("A5", 4.0, 2.0, 0.92),
        ("F5", 6.0, 1.0, 0.84), ("E5", 7.0, 1.0, 0.82),
        ("D5", 8.0, 1.5, 0.88), ("C5", 9.5, 0.5, 0.82), ("Bb4", 10.0, 1.0, 0.84),
        ("D5", 11.0, 1.0, 0.86), ("E5", 12.0, 1.5, 0.90), ("F5", 13.5, 0.5, 0.86),
        ("G5", 14.0, 2.0, 0.92),
        ("A5", 16.0, 1.0, 0.94), ("G5", 17.0, 0.5, 0.86), ("F5", 17.5, 0.5, 0.86),
        ("E5", 18.0, 1.0, 0.86), ("D5", 19.0, 1.0, 0.84), ("F5", 20.0, 1.5, 0.90),
        ("G5", 21.5, 0.5, 0.86), ("A5", 22.0, 2.0, 0.94),
        ("Bb5", 24.0, 1.0, 0.96), ("A5", 25.0, 0.5, 0.88), ("G5", 25.5, 0.5, 0.86),
        ("F5", 26.0, 1.0, 0.88), ("E5", 27.0, 1.0, 0.84), ("C#5", 28.0, 2.5, 0.90),
        ("E5", 30.5, 1.5, 0.88),
    ]
    # A: Fierce lead brass + high octave strings
    play_melody(tr, synth_brass, mel_a, beat, offset_beats=12.0, pan=0.05, kind="trumpet", rev=0.46)
    for nt, sb, db, vel in mel_a:
        synth_strings(tr, nt, (12.0 + sb) * beat, db * beat, vel=vel * 0.72,
                      pan=-0.16, attack=0.06, release=0.22, bright=1.18, rev=0.48)

    # B: Dramatic soaring string & flute counter-theme
    mel_b = [
        ("Bb5", 0.0, 1.5, 0.90), ("A5", 1.5, 0.5, 0.84), ("G5", 2.0, 2.0, 0.88),
        ("A5", 4.0, 1.5, 0.90), ("G5", 5.5, 0.5, 0.84), ("E5", 6.0, 2.0, 0.86),
        ("F5", 8.0, 1.0, 0.88), ("A5", 9.0, 1.0, 0.90), ("D6", 10.0, 2.0, 0.94),
        ("C6", 12.0, 1.0, 0.88), ("Bb5", 13.0, 1.0, 0.86), ("D6", 14.0, 2.0, 0.92),
        ("C6", 16.0, 1.5, 0.92), ("Bb5", 17.5, 0.5, 0.86), ("A5", 18.0, 2.0, 0.88),
        ("A5", 20.0, 1.0, 0.90), ("F5", 21.0, 1.0, 0.86), ("C6", 22.0, 2.0, 0.94),
        ("Bb5", 24.0, 1.5, 0.90), ("G5", 25.5, 0.5, 0.86), ("E5", 26.0, 2.0, 0.86),
        ("A5", 28.0, 3.0, 0.94), ("G5", 31.0, 1.0, 0.86),
    ]
    for nt, sb, db, vel in mel_b:
        synth_strings(tr, nt, (44.0 + sb) * beat, db * beat, vel=vel * 0.80,
                      pan=0.14, attack=0.07, release=0.22, bright=1.20, rev=0.48)
    play_melody(tr, synth_flute, mel_b, beat, offset_beats=44.0, pan=-0.20, rev=0.52)

    # Bridge (bars 19–22): Climbing triumphant horns into explosive A' return
    bridge_mel = [
        ("Bb4", 0.0, 3.5, 0.84), ("C5", 4.0, 3.5, 0.88),
        ("D5", 8.0, 3.5, 0.92), ("E5", 12.0, 2.0, 0.94), ("A5", 14.0, 2.0, 0.96),
    ]
    play_melody(tr, synth_brass, bridge_mel, beat, offset_beats=76.0, pan=0.0, kind="horn", rev=0.52)
    synth_cymbal(tr, 92.0 * beat, vel=0.60, dur=2.6)

    # A' Return (bars 23–30): Full brass + choir accent + soaring octave strings!
    play_melody(tr, synth_brass, mel_a, beat, offset_beats=92.0, pan=0.10, kind="trumpet", rev=0.46)
    play_melody(tr, synth_brass, mel_a, beat, offset_beats=92.0, pan=-0.20, kind="horn", rev=0.48)
    for nt, sb, db, vel in mel_a:
        synth_strings(tr, nt, (92.0 + sb) * beat, db * beat, vel=vel * 0.78,
                      pan=0.0, attack=0.06, release=0.22, bright=1.22, rev=0.48)
    for b, nt in [(23, "D4"), (25, "Bb3"), (26, "C4"), (27, "D4"), (29, "G3"), (30, "A3")]:
        synth_choir(tr, nt, b * 4 * beat, 3.7 * beat, vel=0.46, vowel="ah", rev=0.56)

    ir = build_hall_ir(rt60=1.95, predelay_ms=16.0, damping_hz=5200.0, seed=66)
    return apply_reverb_and_master(tr, ir, wet_gain=0.34, width=1.14, target_peak_db=-0.9)


# ---------------------------------------------------------------------------
# TRACK 07 — The Hollow Architect (~60s, seamless loop)
# Key: D Phrygian Dominant / Harmonic Minor | 124 BPM | 31 bars × 4 beats = 60.0s
# ---------------------------------------------------------------------------

def compose_07_architect() -> np.ndarray:
    bpm = 124.0
    beat = 60.0 / bpm
    bars = 31
    tr = StereoTrack(bars * 4 * beat, loop=True, seed=707)

    # Apocalyptic Final Boss Suite:
    # Bars 0–3:  Thundering Timpani & Cathedral Organ Prelude of Doom
    # Bars 4–11: Phrygian Dominant Choir & Sweeping Strings ("Ah / Oh / Ee")
    # Bars 12–19: Relentless Dancing-Mad Organ Fugue & Brass Assault
    # Bars 20–23: TRAGIC SOLO PIANO BREAK quoting Sevenfold Crystal (D-A-G-F-E-A)!
    # Bars 24–30: COLOSSAL FINAL CLIMAX — Full Choir, Organ, Brass, Timpani, Cymbals!

    phryg_chords = {
        "D":  ["D3", "F#3", "A3", "D4"],
        "Eb": ["Eb3", "G3", "Bb3", "Eb4"],
        "Gm": ["G2", "Bb2", "D3", "G3"],
        "Cm": ["C3", "Eb3", "G3", "C4"],
        "Dm": ["D3", "F3", "A3", "D4"],
        "A7": ["A2", "C#3", "E3", "G3"],
        "Bb": ["Bb2", "D3", "F3", "Bb3"],
        "Ab": ["Ab2", "C3", "Eb3", "Ab3"],
    }
    prog = [
        # Intro (0-3)
        ("D2", "D"), ("Eb2", "Eb"), ("D2", "D"), ("A1", "A7"),
        # Choir & Phrygian assault (4-11)
        ("D2", "D"), ("Eb2", "Eb"), ("D2", "D"), ("C2", "Cm"),
        ("Bb1", "Bb"), ("Ab1", "Ab"), ("G1", "Gm"), ("A1", "A7"),
        # Organ fugue & brass wrath (12-19)
        ("D2", "D"), ("D2", "D"), ("Eb2", "Eb"), ("Eb2", "Eb"),
        ("Gm", "Gm"), ("Bb1", "Bb"), ("A1", "A7"), ("A1", "A7"),
        # Tragic piano break quoting Sevenfold (20-23)
        ("D2", "Dm"), ("Bb1", "Bb"), ("G1", "Gm"), ("A1", "A7"),
        # Final apocalyptic return (24-30)
        ("D2", "D"), ("Eb2", "Eb"), ("D2", "D"), ("Bb1", "Bb"),
        ("Ab1", "Ab"), ("G1", "Gm"), ("A1", "A7"),
    ]
    # Fix typo in bar 16 bass
    prog[16] = ("G1", "Gm")

    for b, (bass, cname) in enumerate(prog):
        t0 = b * 4 * beat
        ch = phryg_chords[cname]

        if 20 <= b <= 23:
            # TRAGIC SOLO PIANO BREAK — silence the inferno, break the player's heart!
            if b == 20:
                synth_cymbal(tr, t0, vel=0.38, dur=2.8, swell=False)
            for i in range(4):
                synth_piano(tr, ch[i % len(ch)], t0 + i * beat, dur=beat * 2.2, vel=0.52, rev=0.80)
            synth_piano(tr, bass, t0, dur=3.8 * beat, vel=0.60, rev=0.80)
            # Soft haunting choir whisper beneath the final bar building back into terror
            if b == 23:
                synth_choir(tr, "A3", t0, 3.8 * beat, vel=0.45, vowel="oh", rev=0.85)
                synth_timpani(tr, "A1", t0 + 2.0 * beat, vel=0.55)
                synth_timpani(tr, "A1", t0 + 3.0 * beat, vel=0.72)
                synth_timpani(tr, "A1", t0 + 3.5 * beat, vel=0.84)
                synth_cymbal(tr, t0 + 1.5 * beat, vel=0.52, dur=2.5 * beat + 0.8, swell=True)
            continue

        # Monumental Cathedral Pipe Organ chords
        org_vel = 0.72 if b < 4 else (0.64 if b < 12 else (0.78 if b < 20 else 0.84))
        for cn in ch:
            synth_organ(tr, cn, t0, 3.85 * beat, vel=org_vel, rev=0.76)
        synth_organ(tr, bass, t0, 3.85 * beat, vel=org_vel * 1.08, rev=0.72)

        # Thundering Timpani & War Taiko ostinato
        synth_timpani(tr, bass, t0, vel=0.84, pan=-0.22)
        synth_taiko(tr, t0, vel=0.84, pitch_hz=58.0)
        if b >= 4:
            synth_timpani(tr, bass, t0 + 1.5 * beat, vel=0.60, pan=0.22)
            synth_timpani(tr, bass, t0 + 3.0 * beat, vel=0.74, pan=-0.22)
            synth_taiko(tr, t0 + 2.0 * beat, vel=0.68, pitch_hz=62.0)
            synth_taiko(tr, t0 + 3.5 * beat, vel=0.64, pitch_hz=54.0)
            synth_snare(tr, t0 + 1.0 * beat, vel=0.54, tight=True)
            synth_snare(tr, t0 + 3.0 * beat, vel=0.60, tight=True)

        # Sweeping Phrygian-dominant strings
        if b >= 4:
            for s in range(8):
                nt = ch[s % len(ch)]
                synth_strings(tr, n2m(nt) + 12, t0 + s * 0.5 * beat, 0.13,
                              vel=0.56 if s % 2 == 0 else 0.40,
                              pan=-0.38 if s % 2 == 0 else 0.38, spiccato=True, rev=0.45)

        # Haunting Formant Choir ("Ah / Oh / Ee") — One-Winged Angel grandeur!
        if 4 <= b <= 11 or b >= 24:
            vowel = ["ah", "oh", "ee", "ah"][b % 4]
            cv = 0.80 if b >= 24 else 0.68
            synth_choir(tr, ch[0], t0, 3.85 * beat, vel=cv * 0.72, vowel=vowel, pan=-0.30, rev=0.82)
            synth_choir(tr, ch[2], t0, 3.85 * beat, vel=cv * 0.76, vowel=vowel, pan=0.30, rev=0.82)
            synth_choir(tr, n2m(ch[3]) + 12, t0, 3.85 * beat, vel=cv * 0.64, vowel=vowel, pan=0.0, rev=0.84)

    # Cymbal crashes on major apocalyptic downbeats
    for cb in (0, 4, 12, 24):
        synth_cymbal(tr, cb * 4 * beat, vel=0.60, dur=2.9)

    # Menacing Phrygian Dominant Brass & Violin melody (bars 4–11 & climax 24–30)
    boss_mel = [
        ("D5", 0.0, 1.5, 0.90), ("A5", 1.5, 0.5, 0.94), ("G5", 2.0, 1.0, 0.90),
        ("F#5", 3.0, 1.0, 0.88), ("Eb5", 4.0, 2.0, 0.92), ("A5", 6.0, 2.0, 0.94),
        ("G5", 8.0, 1.5, 0.90), ("F#5", 9.5, 0.5, 0.86), ("D5", 10.0, 2.0, 0.88),
        ("Eb5", 12.0, 1.5, 0.90), ("C5", 13.5, 0.5, 0.84), ("Bb4", 14.0, 2.0, 0.88),
        ("D5", 16.0, 2.0, 0.92), ("F#5", 18.0, 2.0, 0.94),
        ("Ab5", 20.0, 2.0, 0.95), ("G5", 22.0, 2.0, 0.92),
        ("F#5", 24.0, 1.5, 0.92), ("G5", 25.5, 0.5, 0.88), ("A5", 26.0, 2.0, 0.96),
        ("C#5", 28.0, 2.5, 0.94), ("E5", 30.5, 1.5, 0.90),
    ]
    play_melody(tr, synth_brass, boss_mel, beat, offset_beats=16.0, pan=0.0, kind="horn", rev=0.68)
    for nt, sb, db, vel in boss_mel:
        synth_strings(tr, nt, (16.0 + sb) * beat, db * beat, vel=vel * 0.72,
                      pan=0.14, attack=0.08, release=0.28, bright=1.18, rev=0.65)

    # Bar 12–19: Dancing Mad Organ arpeggio fury + punching tritone brass
    fugue_scale = ["D5", "Eb5", "F#5", "G5", "A5", "Bb5", "C#6", "D6"]
    for b in range(12, 20):
        t0 = b * 4 * beat
        for s in range(8):
            idx = (b * 3 + s) % len(fugue_scale)
            synth_organ(tr, fugue_scale[idx], t0 + s * 0.5 * beat, 0.36 * beat, vel=0.58,
                        pan=-0.35 if s % 2 == 0 else 0.35, rev=0.68)
        synth_brass(tr, "D4" if b % 2 == 0 else "Eb4", t0, 1.2 * beat, vel=0.72,
                    kind="trumpet", stabs=True, rev=0.56)
        synth_brass(tr, "A4" if b % 2 == 0 else "Bb4", t0 + 2.0 * beat, 1.2 * beat, vel=0.72,
                    kind="trumpet", stabs=True, rev=0.56)

    # Tragic Solo Piano Quote of Sevenfold Crystal (bars 20–23): D - A - G - F - E - A
    tragic_mel = [
        ("D5", 80.0, 1.5, 0.78), ("A5", 81.5, 0.5, 0.82), ("G5", 82.0, 1.0, 0.76),
        ("F5", 83.0, 1.0, 0.74), ("E5", 84.0, 1.8, 0.72), ("A5", 85.8, 2.2, 0.78),
        ("Bb5", 88.0, 1.5, 0.76), ("G5", 89.5, 0.5, 0.70), ("F5", 90.0, 2.0, 0.70),
        ("E5", 92.0, 2.0, 0.68), ("C#5", 94.0, 2.0, 0.64),
    ]
    play_melody(tr, synth_piano, tragic_mel, beat, rev=0.82)

    # Colossal Final Climax (bars 24–30): Full Brass + Strings + Choir + Organ!
    play_melody(tr, synth_brass, boss_mel[:18], beat, offset_beats=96.0, pan=0.06, kind="trumpet", rev=0.65)
    play_melody(tr, synth_brass, boss_mel[:18], beat, offset_beats=96.0, pan=-0.20, kind="horn", rev=0.68)
    for nt, sb, db, vel in boss_mel[:18]:
        synth_strings(tr, n2m(nt) + 12, (96.0 + sb) * beat, db * beat, vel=vel * 0.68,
                      pan=0.0, attack=0.07, release=0.26, bright=1.22, rev=0.68)

    ir = build_hall_ir(rt60=3.2, predelay_ms=28.0, damping_hz=4400.0, seed=77)
    return apply_reverb_and_master(tr, ir, wet_gain=0.45, width=1.18, target_peak_db=-0.9)


# ---------------------------------------------------------------------------
# TRACK 08 — Victory & the New Dawn (~44s incl. natural resolved ending)
# Key: G major radiant | 112 BPM (Fanfare) opening into warm dawn epilogue!
# ---------------------------------------------------------------------------

def compose_08_victory() -> np.ndarray:
    bpm = 112.0
    beat = 60.0 / bpm
    bars = 18  # 72 beats = 38.57s + 5.0s natural hall tail = 43.57s!
    tr = StereoTrack(bars * 4 * beat, loop=False, seed=808)

    # PART 1: Iconic exuberant JRPG Orchestral Victory Fanfare (bars 0–3, ~8.5s)
    # Crisp snare roll into triumphant brass triplet proclamation!
    for k in range(10):
        synth_snare(tr, (k * 0.14) * beat, vel=0.35 + k * 0.045, tight=True)

    fanfare_hits = [
        # Original heroic CHRONO AETHER victory call in bright G major
        (0.0,  ["G4", "B4", "D5"], 0.45, 0.90),
        (0.5,  ["G4", "B4", "D5"], 0.45, 0.88),
        (1.0,  ["G4", "B4", "D5"], 0.45, 0.90),
        (1.5,  ["G4", "B4", "D5", "G5"], 1.45, 0.96),
        (3.0,  ["Eb4", "G4", "Bb4", "Eb5"], 1.0, 0.90),
        (4.0,  ["F4", "A4", "C5", "F5"], 1.0, 0.92),
        (5.0,  ["G4", "B4", "D5", "G5"], 0.55, 0.94),
        (5.6,  ["F4", "A4", "C5", "F5"], 0.45, 0.88),
        (6.1,  ["G4", "B4", "D5", "G5"], 3.6, 0.98),
    ]
    for sb, ch, db, vel in fanfare_hits:
        t0 = sb * beat
        for i, nt in enumerate(ch):
            synth_brass(tr, nt, t0, db * beat, vel=vel * 0.86,
                        pan=-0.28 + 0.56 * i / max(len(ch) - 1, 1),
                        kind="trumpet" if i >= len(ch) - 2 else "horn", rev=0.60)
            synth_strings(tr, nt, t0, db * beat + 0.2, vel=vel * 0.58,
                          pan=-0.30 + 0.60 * i / max(len(ch) - 1, 1),
                          attack=0.05, release=0.45, bright=1.18)
        synth_timpani(tr, ch[0].replace("4", "2").replace("5", "2"), t0, vel=vel * 0.82)
        if sb in (1.5, 6.1):
            synth_cymbal(tr, t0, vel=0.58, dur=3.0)
            synth_taiko(tr, t0, vel=0.72, pitch_hz=72.0)

    # Shimmering descending celesta & harp sparkle bridging Fanfare into Dawn Epilogue!
    sparkle = ["G6", "F#6", "D6", "B5", "G5", "D5", "B4", "G4"]
    for i, nt in enumerate(sparkle):
        synth_harp(tr, nt, (9.8 + i * 0.28) * beat, dur=2.6, vel=0.52, rev=0.80)
        synth_celesta(tr, nt, (9.85 + i * 0.28) * beat, dur=2.6, vel=0.38, rev=0.84)

    # PART 2: Tender Hopeful Dawn Epilogue (bars 4–17) — Piano, Strings & Golden Flute!
    epilogue = [
        (["G2", "D3", "F#3", "B3", "D4"], "G2"),   # Gmaj7
        (["D2", "A2", "D3", "F#3", "C4"], "D2"),   # D/F# feel
        (["E2", "B2", "E3", "G3", "B3"], "E2"),    # Em7
        (["C3", "G3", "B3", "D4", "E4"], "C2"),    # Cmaj9
        (["A2", "E3", "G3", "C4", "E4"], "A1"),    # Am7
        (["D2", "A2", "C4", "F#4", "A4"], "D2"),   # D9
        (["B2", "F#3", "A3", "D4", "F#4"], "B1"),  # Bm7
        (["E2", "B2", "D3", "G3", "B3"], "E2"),    # Em7
        (["C3", "G3", "B3", "D4", "E4"], "C2"),    # Cmaj9
        (["G2", "D3", "G3", "B3", "D4"], "G1"),    # G/B
        (["A2", "E3", "G3", "C4", "E4"], "A1"),    # Am7
        (["D2", "A2", "D3", "G3", "A3"], "D2"),    # D7sus4
        (["D2", "A2", "C4", "F#4", "A4"], "D2"),   # D7
        (["G2", "D3", "F#3", "A3", "B3", "D4", "G4"], "G1"),  # Final lush Gmaj9 resolution!
    ]
    for idx, (ch, bass) in enumerate(epilogue):
        b = 4 + idx
        t0 = b * 4 * beat
        is_final = (idx == len(epilogue) - 1)
        hold = 7.5 * beat if is_final else 3.9 * beat

        # Warm glowing grand piano broken chords
        for j, nt in enumerate(ch[:5]):
            synth_piano(tr, nt, t0 + j * (0.18 if is_final else 0.55) * beat,
                        dur=(6.8 if is_final else 2.8) * beat, vel=0.56 if not is_final else 0.62, rev=0.72)
        synth_piano(tr, bass, t0, dur=hold, vel=0.56, rev=0.72)

        # Soaring warm dawn strings
        sv = 0.42 + 0.22 * math.sin(math.pi * idx / max(len(epilogue) - 2, 1)) if not is_final else 0.54
        synth_strings(tr, bass, t0, hold, vel=sv * 0.90, pan=-0.26, attack=0.50, release=1.8 if is_final else 0.72, bright=0.82)
        string_pad(tr, ch[1:5], t0, hold, vel=sv, attack=0.55, release=2.2 if is_final else 0.75, bright=0.98, rev=0.78)

        if is_final:
            # Final golden sunrise swell with harp, celesta, flute, and distant warm horn
            harp_arp(tr, ["G3", "D4", "F#4", "A4", "B4", "D5", "F#5", "G5"],
                     t0 + 0.1 * beat, beat, steps=8, step_beats=0.22, vel=0.56, pattern="up", rev=0.84)
            synth_celesta(tr, "G6", t0 + 1.8 * beat, dur=4.5, vel=0.44, rev=0.88)
            synth_brass(tr, "G3", t0, hold, vel=0.42, pan=-0.28, kind="horn", rev=0.80)
            synth_brass(tr, "D4", t0, hold, vel=0.38, pan=0.28, kind="horn", rev=0.80)

    # Radiant G major Sevenfold Crystal Epilogue melody (G - D - C - B - A - D -> G!)
    dawn_mel = [
        ("G5", 16.0, 1.5, 0.74), ("D6", 17.5, 0.5, 0.80), ("C6", 18.0, 1.0, 0.76),
        ("B5", 19.0, 1.0, 0.74), ("A5", 20.0, 1.5, 0.72), ("D6", 21.5, 2.5, 0.78),
        ("B5", 24.0, 1.5, 0.74), ("A5", 25.5, 0.5, 0.70), ("G5", 26.0, 2.0, 0.72),
        ("E5", 28.0, 1.5, 0.70), ("G5", 29.5, 0.5, 0.72), ("B5", 30.0, 2.0, 0.76),
        ("C6", 32.0, 1.5, 0.78), ("B5", 33.5, 0.5, 0.74), ("A5", 34.0, 2.0, 0.74),
        ("D5", 36.0, 1.5, 0.70), ("F#5", 37.5, 0.5, 0.72), ("A5", 38.0, 2.0, 0.76),
        ("B5", 40.0, 1.5, 0.76), ("A5", 41.5, 0.5, 0.72), ("G5", 42.0, 2.0, 0.74),
        ("D5", 44.0, 1.5, 0.72), ("E5", 45.5, 0.5, 0.72), ("G5", 46.0, 2.0, 0.78),
        ("E5", 48.0, 1.5, 0.74), ("G5", 49.5, 0.5, 0.76), ("B5", 50.0, 2.0, 0.80),
        ("D6", 52.0, 2.0, 0.82), ("B5", 54.0, 2.0, 0.78),
        ("C6", 56.0, 1.5, 0.76), ("B5", 57.5, 0.5, 0.72), ("A5", 58.0, 2.0, 0.74),
        ("G5", 60.0, 2.0, 0.76), ("A5", 62.0, 2.0, 0.78),
        ("F#5", 64.0, 2.0, 0.76), ("A5", 66.0, 2.0, 0.80),
        ("G5", 68.0, 6.8, 0.82),
    ]
    play_melody(tr, synth_flute, dawn_mel, beat, pan=-0.16, rev=0.80)
    # Warm golden solo cello/violin whisper joining in bars 10–17
    for nt, sb, db, vel in dawn_mel[14:]:
        synth_strings(tr, n2m(nt) - 12, sb * beat, db * beat, vel=vel * 0.54,
                      pan=0.18, attack=0.28, release=1.8 if sb >= 68 else 0.55, bright=1.02, rev=0.80)

    ir = build_hall_ir(rt60=3.1, predelay_ms=26.0, damping_hz=4700.0, seed=88)
    return apply_reverb_and_master(tr, ir, wet_gain=0.46, width=1.18, target_peak_db=-1.0, fade_out_sec=3.6)


# ---------------------------------------------------------------------------
# Main Runner
# ---------------------------------------------------------------------------

TRACKS = [
    ("01-prelude-sevenfold.mp3", "Prelude of the Sevenfold", compose_01_prelude),
    ("02-zeal-lindblum.mp3",     "Zeal & Lindblum",          compose_02_zeal),
    ("03-epoch-sky-sea.mp3",     "Epoch & the Sky-Sea",      compose_03_epoch),
    ("04-mist-elegy.mp3",        "Mist Village Elegy",       compose_04_mist),
    ("05-mako-ash.mp3",          "Mako & Ash",               compose_05_mako),
    ("06-clash-of-eras.mp3",     "Clash of Eras",            compose_06_clash),
    ("07-hollow-architect.mp3",  "The Hollow Architect",     compose_07_architect),
    ("08-victory-dawn.mp3",      "Victory & the New Dawn",   compose_08_victory),
]


def _render_one_track(idx: int) -> tuple[str, str, float, int, float]:
    fname, title, fn = TRACKS[idx]
    t0 = time.time()
    audio = fn()
    mp3_path = OUT_DIR / fname
    write_wav_and_encode_mp3(audio, mp3_path)
    sz = mp3_path.stat().st_size
    dur = len(audio) / SR
    return fname, title, dur, sz, time.time() - t0


def main() -> int:
    from concurrent.futures import ProcessPoolExecutor, as_completed

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    t_start = time.time()
    n_workers = min(len(TRACKS), max(2, (os.cpu_count() or 4) // 2))
    print(f"Composing CHRONO AETHER OST ({len(TRACKS)} stereo orchestral tracks @ {SR} Hz, {n_workers} workers)...", flush=True)

    results = []
    with ProcessPoolExecutor(max_workers=n_workers) as pool:
        futs = {pool.submit(_render_one_track, i): i for i in range(len(TRACKS))}
        for fut in as_completed(futs):
            res = fut.result()
            results.append(res)
            fname, title, dur, sz, elapsed = res
            print(f"  [OK] {fname:<26} | {title:<24} | {dur:5.2f}s | {sz / 1024:6.1f} KB | {elapsed:5.1f}s", flush=True)

    total_bytes = sum(r[3] for r in results)
    print(f"\nDone in {time.time() - t_start:.1f}s! Total OST size: {total_bytes / (1024 * 1024):.2f} MB ({total_bytes:,} bytes)", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
