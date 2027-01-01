#!/usr/bin/env bash
# End-to-end rebuild of docs/video/stratusgrid-demo.mp4
# Requirements: python3 (edge-tts>=7.4.3, numpy, imageio-ffmpeg), node + playwright-core (Chromium), network for TTS + fonts.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
FFMPEG="$(python3 -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')"

echo "==> 1/6 narration (en-US-AndrewNeural via edge-tts)"
python3 tts.py

echo "==> 2/6 timeline + voice track"
python3 build_timeline.py

echo "==> 3/6 music bed (numpy synthesis)"
python3 music.py

echo "==> 4/6 audio mix (ducking + loudnorm)"
python3 mix.py

echo "==> 5/6 frames (Playwright, 1920x1080 @ 30 fps)"
rm -rf build/frames
NODE_OPTIONS="" node render.mjs

echo "==> 6/6 encode H.264/AAC"
mkdir -p ../docs/video
"$FFMPEG" -y -hide_banner -loglevel error \
  -framerate 30 -i build/frames/f_%05d.jpg -i build/mix.m4a \
  -c:v libx264 -preset slow -crf 21 -pix_fmt yuv420p -profile:v high -level 4.1 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -movflags +faststart \
  -c:a copy -shortest ../docs/video/stratusgrid-demo.mp4

echo "Done → $(cd .. && pwd)/docs/video/stratusgrid-demo.mp4"
