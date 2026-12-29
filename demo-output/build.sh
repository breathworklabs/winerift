#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ${1:-} != --reuse ]]; then
  npm run build
  for lang in en pl; do
    WINERIFT_RECORD=1 WINERIFT_RECORD_LANG="$lang" bash scripts/capture-demo.sh
  done
fi
export NODE_PATH="$PWD/.stage/tools/node_modules${NODE_PATH:+:$NODE_PATH}"
cd demo-output
mkdir -p frames scenes narration ../docs/media
node produce.cjs
node sound.cjs

for lang in pl en; do
  suffix=""
  if [[ $lang == pl ]]; then suffix="-pl"; fi
  raw="raw.$lang.mp4"
  out="output$suffix.mp4"
  # Keep the desktop framing for navigation. Cut closer for the two install
  # dialogs and download meter so the options remain legible inside the page.
  ffmpeg -v error -y -f concat -safe 0 -i "frames/list$suffix" -i "$raw" -f s16le -ar 48000 -ac 2 -i frames/music.pcm \
    -filter_complex_threads 4 -filter_complex "
      [0:v]fps=30,format=yuv420p[bg];
      [1:v]split=3[desktop][panel][meter];
      [panel]trim=end=28.8,crop=1080:720,scale=1440:960:flags=lanczos[detail];
      [meter]trim=end=33.15,crop=864:576,scale=1440:960:flags=lanczos[queue];
      [desktop][detail]overlay=eof_action=pass:enable='between(t,17,23)+between(t,26.85,28.8)'[form];
      [form][queue]overlay=eof_action=pass:enable='gte(t,28.8)'[app];
      [bg][app]overlay=432:60:enable='lt(t,43)',format=yuv420p[out]" \
    -map '[out]' -map 2:a -t 48 -c:a aac -b:a 160k -c:v libx264 -crf 17 -preset fast -movflags +faststart "frames/$out"
  mv "frames/$out" "$out"
  ffmpeg -v error -y -ss 0.8 -i "$out" -frames:v 1 -vf scale=1440:810:flags=lanczos -q:v 3 "frames/demo$suffix.jpg"
done
