#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ${1:-} != --reuse ]]; then
  npm run build
  WINERIFT_RECORD=1 bash scripts/capture-demo.sh
fi
export NODE_PATH="$PWD/.stage/tools/node_modules${NODE_PATH:+:$NODE_PATH}"
cd demo-output
mkdir -p frames ../docs/media
node produce.cjs
node sound.cjs
ffmpeg -v error -y -f concat -safe 0 -i frames/list -i raw.mp4 -f s16le -ar 48000 -ac 2 -i frames/music.pcm \
 -filter_complex "[0:v]fps=24[bg];[bg][1:v]overlay=432:60:enable='lt(t,43)',format=yuv420p[out]" \
 -map '[out]' -map 2:a -t 48 -c:a aac -b:a 160k -c:v libx264 -crf 17 -preset fast -movflags +faststart output.mp4
for clip in library stats; do
  start=1; if [[ $clip == stats ]]; then start=20; fi
  ffmpeg -v error -y -ss "$start" -t 10 -i raw.mp4 -filter_complex \
    'fps=9,scale=800:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle' \
    -loop 0 "../docs/media/$clip.gif"
done
