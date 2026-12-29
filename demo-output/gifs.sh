#!/usr/bin/env bash
# Refresh the README previews from the same two desktop captures as the website.
set -euo pipefail
cd "$(dirname "$0")"
for lang in en pl; do
  suffix=""
  if [[ $lang == pl ]]; then suffix="-pl"; fi
  for scene in library stats; do
    start=0.9; duration=11.1
    if [[ $scene == stats ]]; then start=34.7; duration=8.2; fi
    ffmpeg -v error -y -ss "$start" -t "$duration" -i "raw.$lang.mp4" -filter_complex_threads 3 \
      -filter_complex 'fps=10,scale=864:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle' \
      -loop 0 "../docs/media/$scene$suffix.gif"
  done
done
