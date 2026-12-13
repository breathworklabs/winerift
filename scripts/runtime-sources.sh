#!/bin/bash
set -euo pipefail
# Called by package-linux.sh with a disposable output directory.
dest=$1
cache=$2
mkdir -p "$dest/licenses" "$cache"
cp packaging/{runtime-sources.txt,RUNTIME.md,build-runtime.sh} "$dest/"
while read -r digest file url; do
  if [[ ! -f "$cache/$file" ]]; then
    curl --proto '=https' --proto-redir '=https' --max-time 120 --retry 2 -fsSL "$url" -o "$dest/download"
    echo "$digest  $dest/download" | sha256sum -c -
    mv "$dest/download" "$cache/$file"
  fi
  cp "$cache/$file" "$dest/$file"
  echo "$digest  $dest/$file" | sha256sum -c -
done < packaging/runtime-sources.txt
cd "$dest"
for spec in 'runtime.tar.gz type2-runtime-fedfad5/LICENSE' 'fuse.tar.xz fuse-3.15.0/LICENSE' 'fuse.tar.xz fuse-3.15.0/LGPL2.txt' 'squash.tar.gz squashfuse-0.5.2/LICENSE' 'zlib.tar.gz zlib-1.3.2/LICENSE' 'zstd.tar.gz zstd-1.5.6/LICENSE' 'alpine-musl.tar.gz musl-1.2.5/COPYRIGHT'; do
  read -r archive path <<<"$spec"
  tar -xOf "$archive" "$path" >"licenses/${path/\//-}"
done
