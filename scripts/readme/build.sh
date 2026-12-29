#!/usr/bin/env bash
# Rebuild the README assets: cover PNG + animated architecture, data-flow and info-strip GIFs.
#   ./scripts/readme/build.sh
# Requires: node + playwright-core (as used by video/render.mjs), python3 with imageio-ffmpeg.
set -euo pipefail
cd "$(dirname "$0")"

FF="$(python3 -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')"
BUILD="../../build/readme"
OUT="../../docs/readme"
mkdir -p "$OUT"

echo "▶ rendering cover + frames"
NODE_OPTIONS="" node render.mjs --scene all

gif() { # name width height colors
  local name="$1" w="$2" h="$3" colors="$4"
  "$FF" -y -hide_banner -loglevel error -framerate 12 -i "$BUILD/$name/f_%04d.png" \
    -vf "fps=10,scale=${w}:${h}:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=${colors}:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
    -loop 0 "$OUT/$name.gif"
  echo "  $OUT/$name.gif  $(du -h "$OUT/$name.gif" | cut -f1)"
}

echo "▶ encoding GIFs"
gif arch 1400 820 128
mv "$OUT/arch.gif" "$OUT/architecture.gif"
gif flow 1400 820 128
mv "$OUT/flow.gif" "$OUT/dataflow.gif"
gif badges 1400 220 128

echo "✔ done: $(ls -1 "$OUT" | tr '\n' ' ')"
