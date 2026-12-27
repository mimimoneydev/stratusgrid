"""Synthesize the narration with Microsoft neural voice en-US-AndrewNeural (edge-tts) and measure durations."""
from __future__ import annotations

import asyncio
import json
import subprocess
import sys
from pathlib import Path

import edge_tts
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / "build"
AUDIO = BUILD / "audio"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


async def synth(text: str, voice: str, rate: str, pitch: str, out: Path) -> None:
    last: Exception | None = None
    for attempt in range(6):
        try:
            comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
            await comm.save(str(out))
            if out.exists() and out.stat().st_size > 2000:
                return
        except Exception as exc:  # network hiccups happen; retry with backoff
            last = exc
        await asyncio.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"TTS failed for {out.name}: {last}")


def duration(path: Path) -> float:
    res = subprocess.run([FFMPEG, "-i", str(path)], capture_output=True, text=True)
    for line in res.stderr.splitlines():
        if "Duration:" in line:
            stamp = line.split("Duration:")[1].split(",")[0].strip()
            h, m, s = stamp.split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
    raise RuntimeError(f"could not read duration of {path}")


async def main() -> None:
    spec = json.loads((ROOT / "narration.json").read_text(encoding="utf-8"))
    AUDIO.mkdir(parents=True, exist_ok=True)
    durations: dict[str, float] = {}
    for seg in spec["segments"]:
        out = AUDIO / f"{seg['id']}.mp3"
        if not (out.exists() and out.stat().st_size > 2000):
            await synth(seg["text"], spec["voice"], spec["rate"], spec["pitch"], out)
        durations[seg["id"]] = round(duration(out), 3)
        print(f"{seg['id']:<10} {durations[seg['id']]:6.2f}s  {len(seg['text'].split())} words", flush=True)
    total = sum(durations.values())
    (BUILD / "durations.json").write_text(json.dumps(durations, indent=2), encoding="utf-8")
    print(f"TOTAL speech {total:.2f}s across {len(durations)} segments")


if __name__ == "__main__":
    asyncio.run(main())
