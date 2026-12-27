"""Generate an original ambient music bed (numpy only) for the StratusGrid demo video.

Layers: warm detuned pad, deep sub, eighth-note pluck arpeggio with ping-pong delay,
soft transition whooshes at scene boundaries. 48 kHz stereo WAV.
"""
from __future__ import annotations

import json
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / "build"
SR = 48000
BPM = 84.0
BEAT = 60.0 / BPM
BAR = BEAT * 4

# MIDI-ish note frequencies
def hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


# Am9 · Fmaj7 · Cadd9 · G6 — warm, cinematic, non-intrusive
CHORDS = [
    [45, 52, 57, 60, 64, 67],   # A2 E3 A3 C4 E4 G4
    [41, 48, 53, 57, 60, 64],   # F2 C3 F3 A3 C4 E4
    [48, 55, 60, 64, 67, 74],   # C3 G3 C4 E4 G4 D5
    [43, 50, 55, 59, 62, 67],   # G2 D3 G3 B3 D4 G4
]
ARP_PATTERN = [0, 2, 1, 3, 2, 4, 3, 2]


def fft_lowpass(x: np.ndarray, cutoff: float, slope: float = 2.0) -> np.ndarray:
    n = len(x)
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(n, 1 / SR)
    gain = 1.0 / (1.0 + (freqs / cutoff) ** slope)
    return np.fft.irfft(spec * gain, n=n).astype(np.float32)


def fft_bandpass(x: np.ndarray, lo: float, hi: float) -> np.ndarray:
    n = len(x)
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(n, 1 / SR)
    gain = 1.0 / (1.0 + (freqs / hi) ** 3) * (1.0 - 1.0 / (1.0 + (freqs / lo) ** 3))
    return np.fft.irfft(spec * gain, n=n).astype(np.float32)


def pad_tone(freq: float, dur: float, detune: float, rng: np.random.Generator) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    out = np.zeros(n, dtype=np.float32)
    for d, amp in ((0.0, 1.0), (detune, 0.55), (-detune, 0.55)):
        f = freq * (1 + d)
        ph = rng.uniform(0, 2 * np.pi)
        for h, ha in ((1, 1.0), (2, 0.32), (3, 0.16), (4, 0.07)):
            out += amp * ha * np.sin(2 * np.pi * f * h * t + ph * h).astype(np.float32)
    # slow chorus LFO
    out *= 0.82 + 0.18 * np.sin(2 * np.pi * 0.11 * t + rng.uniform(0, 6.28)).astype(np.float32)
    env = np.minimum(1.0, t / 1.1) * np.minimum(1.0, (dur - t) / 1.3)
    return (out * np.clip(env, 0, 1)).astype(np.float32)


def main() -> None:
    tl = json.loads((BUILD / "timeline.json").read_text(encoding="utf-8"))
    total = float(tl["total"])
    n_total = int(round(total * SR))
    rng = np.random.default_rng(20261227)
    L = np.zeros(n_total, dtype=np.float32)
    R = np.zeros(n_total, dtype=np.float32)

    # ---------- pad + sub ----------
    padL = np.zeros(n_total, dtype=np.float32)
    padR = np.zeros(n_total, dtype=np.float32)
    sub = np.zeros(n_total, dtype=np.float32)
    bar_i = 0
    pos = 0.0
    while pos < total:
        chord = CHORDS[bar_i % len(CHORDS)]
        # two-bar chord (8 beats) for slower harmonic rhythm
        chord_dur = BAR * 2 + 1.0  # overlap for smooth crossfade
        start = int(pos * SR)
        seg_n = min(n_total - start, int(chord_dur * SR))
        if seg_n <= 0:
            break
        acc = np.zeros(seg_n, dtype=np.float32)
        for k, m in enumerate(chord):
            tone = pad_tone(hz(m), chord_dur, 0.0035 + 0.001 * k, rng)[:seg_n]
            pan = 0.5 + 0.34 * ((k % 2) * 2 - 1) * (0.4 + 0.12 * k)
            acc += tone
            padL[start:start + seg_n] += tone * np.sqrt(1 - pan) * 0.11
            padR[start:start + seg_n] += tone * np.sqrt(pan) * 0.11
        # sub: root one octave below
        root = hz(chord[0] - 12)
        t = np.arange(seg_n, dtype=np.float32) / SR
        sub_env = np.minimum(1.0, t / 0.8) * np.minimum(1.0, (chord_dur - t) / 1.0)
        sub[start:start + seg_n] += (0.16 * np.sin(2 * np.pi * root * t) * np.clip(sub_env, 0, 1)).astype(np.float32)
        pos += BAR * 2
        bar_i += 1
    L += fft_lowpass(padL, 1500, 1.6)
    R += fft_lowpass(padR, 1500, 1.6)
    L += sub
    R += sub

    # ---------- pluck arpeggio ----------
    arpL = np.zeros(n_total, dtype=np.float32)
    arpR = np.zeros(n_total, dtype=np.float32)
    step = BEAT / 2
    n_steps = int(total / step)
    for i in range(n_steps):
        chord = CHORDS[(i // 16) % len(CHORDS)]
        m = chord[ARP_PATTERN[i % 8]] + 12
        f = hz(m)
        dur = 0.9
        t = np.arange(int(dur * SR), dtype=np.float32) / SR
        env = (1 - np.exp(-t / 0.006)) * np.exp(-t / 0.22)
        tone = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) + 0.12 * np.sin(2 * np.pi * 3 * f * t)) * env
        start = int(i * step * SR)
        seg = min(len(tone), n_total - start)
        if seg <= 0:
            break
        accent = 0.085 if i % 8 == 0 else (0.06 if i % 2 == 0 else 0.042)
        arpL[start:start + seg] += tone[:seg].astype(np.float32) * accent * (0.62 if i % 2 == 0 else 0.38)
        arpR[start:start + seg] += tone[:seg].astype(np.float32) * accent * (0.38 if i % 2 == 0 else 0.62)
    # ping-pong delay
    d = int(0.43 * SR)
    for tap, g in ((1, 0.36), (2, 0.20), (3, 0.10)):
        sh = d * tap
        if sh < n_total:
            arpL[sh:] += arpR[:-sh] * g
            arpR[sh:] += arpL[:-sh] * g
    L += fft_lowpass(arpL, 4200, 1.8)
    R += fft_lowpass(arpR, 4200, 1.8)

    # ---------- transition whooshes at scene boundaries ----------
    for s in tl["scenes"][1:]:
        center = float(s["start"]) - 0.15
        dur = 1.1
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        env = np.exp(-((t - 0.5) / 0.22) ** 2)
        noise = rng.standard_normal(n).astype(np.float32)
        sweep = fft_bandpass(noise, 300, 2400) * env
        pan = np.linspace(0.25, 0.75, n, dtype=np.float32)
        st = int((center - 0.45) * SR)
        if st < 0:
            continue
        seg = min(n, n_total - st)
        L[st:st + seg] += sweep[:seg] * (1 - pan[:seg]) * 0.16
        R[st:st + seg] += sweep[:seg] * pan[:seg] * 0.16

    # ---------- master ----------
    mix = np.stack([L, R], axis=1)
    mix = fft_lowpass(mix[:, 0], 9000, 1.4) if False else mix
    # gentle high-pass via FFT (remove rumble)
    for ch in range(2):
        mix[:, ch] = fft_lowpass(mix[:, ch], 12000, 2.0) - fft_lowpass(mix[:, ch], 28, 2.0)
    peak = float(np.max(np.abs(mix))) or 1.0
    mix = mix / peak * 0.72
    # fade in / out
    fi = int(1.6 * SR); fo = int(4.0 * SR)
    mix[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)[:, None] ** 1.5
    mix[-fo:] *= np.linspace(1, 0, fo, dtype=np.float32)[:, None] ** 1.3
    out = BUILD / "music.wav"
    with wave.open(str(out), "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(mix, -1, 1) * 32767).astype(np.int16).tobytes())
    print(f"music bed: {out} ({len(mix) / SR:.2f}s, peak 0.72)")


if __name__ == "__main__":
    main()
