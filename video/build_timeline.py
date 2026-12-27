"""Build the scene timeline from narration durations and assemble the voice track."""
from __future__ import annotations

import json
import subprocess
import wave
from pathlib import Path

import numpy as np
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / "build"
AUDIO = BUILD / "audio"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
SR = 48000

ORDER = ["intro", "problem", "scouting", "utility", "sniper", "selfscout", "analyst", "coach", "sandbox", "tech", "jetbrains", "outro"]
# (lead-in before narration, tail after narration)
PADS = {
    "intro": (0.85, 1.15),
    "problem": (0.45, 0.45),
    "scouting": (0.55, 0.55),
    "utility": (0.50, 0.45),
    "sniper": (0.45, 0.45),
    "selfscout": (0.45, 0.45),
    "analyst": (0.45, 0.50),
    "coach": (0.45, 0.45),
    "sandbox": (0.45, 0.45),
    "tech": (0.45, 0.50),
    "jetbrains": (0.45, 0.50),
    "outro": (0.50, 2.40),
}


def decode(mp3: Path, wav: Path) -> None:
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(mp3), "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(wav)], check=True)


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        n = w.getnframes()
        data = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
        return data.reshape(-1, 2)


def main() -> None:
    durations = json.loads((BUILD / "durations.json").read_text(encoding="utf-8"))
    scenes = []
    cursor = 0.0
    for sid in ORDER:
        lead, tail = PADS[sid]
        audio = float(durations[sid])
        dur = lead + audio + tail
        scenes.append({"id": sid, "start": round(cursor, 3), "end": round(cursor + dur, 3), "dur": round(dur, 3), "lead": lead, "tail": tail, "audio": audio, "voiceStart": round(cursor + lead, 3)})
        cursor += dur
    total = round(cursor, 3)
    timeline = {"total": total, "fps": 30, "scenes": scenes}
    (BUILD / "timeline.json").write_text(json.dumps(timeline, indent=2), encoding="utf-8")
    for s in scenes:
        print(f"{s['id']:<10} {s['start']:7.2f} → {s['end']:7.2f}  ({s['dur']:5.2f}s, voice at +{s['lead']:.2f})")
    print(f"TOTAL {total:.2f}s  ({int(total // 60)}:{total % 60:05.2f})")

    # ---- assemble the voice track ----
    total_samples = int(round(total * SR)) + SR
    voice = np.zeros((total_samples, 2), dtype=np.float32)
    tmp = BUILD / "tmp_wav"
    tmp.mkdir(exist_ok=True)
    for s in scenes:
        wav = tmp / f"{s['id']}.wav"
        decode(AUDIO / f"{s['id']}.mp3", wav)
        clip = read_wav(wav)
        # tiny 12 ms fade in/out to avoid clicks
        f = int(0.012 * SR)
        clip[:f] *= np.linspace(0, 1, f, dtype=np.float32)[:, None]
        clip[-f:] *= np.linspace(1, 0, f, dtype=np.float32)[:, None]
        off = int(round(s["voiceStart"] * SR))
        end = min(total_samples, off + len(clip))
        voice[off:end] += clip[: end - off]
    voice = voice[: int(round(total * SR))]
    peak = float(np.max(np.abs(voice))) or 1.0
    voice = voice / peak * 0.82
    out = BUILD / "voice.wav"
    with wave.open(str(out), "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(voice, -1, 1) * 32767).astype(np.int16).tobytes())
    print(f"voice track: {out} ({len(voice) / SR:.2f}s, peak-normalised to 0.82)")


if __name__ == "__main__":
    main()
