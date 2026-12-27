"""Mix narration + music bed: sidechain-duck the music under the voice, normalise loudness, encode AAC."""
from __future__ import annotations

import subprocess
from pathlib import Path

import imageio_ffmpeg

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / "build"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def run(args: list[str]) -> None:
    res = subprocess.run([FFMPEG, "-y", "-hide_banner", "-loglevel", "error", *args], capture_output=True, text=True)
    if res.returncode != 0:
        raise SystemExit(f"ffmpeg failed:\n{res.stderr[-2000:]}")


def main() -> None:
    voice = BUILD / "voice.wav"
    music = BUILD / "music.wav"
    raw = BUILD / "mix_raw.wav"
    out = BUILD / "mix.m4a"
    # 1) duck music under the voice with a sidechain compressor, then sum
    filt = (
        "[1:a]volume=0.36[m0];"
        "[m0][0:a]sidechaincompress=threshold=0.03:ratio=5:attack=15:release=380:makeup=1[m1];"
        "[0:a][m1]amix=inputs=2:duration=first:normalize=0[a]"
    )
    run(["-i", str(voice), "-i", str(music), "-filter_complex", filt, "-map", "[a]", "-ar", "48000", "-c:a", "pcm_s16le", str(raw)])
    # 2) loudness-normalise (EBU R128) and encode AAC
    run(["-i", str(raw), "-af", "loudnorm=I=-15:TP=-1.3:LRA=9:print_format=summary", "-ar", "48000", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", str(out)])
    print(f"audio mix: {out} ({out.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
