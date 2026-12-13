#!/bin/bash
# Run only inside a disposable Alpine 3.21 x86-64 build environment.
set -euo pipefail
test -e /etc/alpine-release && test "$(uname -m)" = x86_64 || exit 1
cd "$(dirname "$0")"
awk '{print $1 "  " $2}' runtime-sources.txt | sha256sum -c -
base=$PWD
work=$(mktemp -d)
cd "$work"
tar xf "$base/runtime.tar.gz"
cd type2-runtime-fedfad5
echo WineRift-fedfad5 >src/runtime/version
# Reuse upstream's patch and build flags with the bundled inputs.
sed -i -e 's|^wget .*fuse-3.15.0.tar.xz$|cp "$INPUT/fuse.tar.xz" fuse-3.15.0.tar.xz|' \
  -e 's|^wget .*0.5.2.tar.gz"$|cp "$INPUT/squash.tar.gz" 0.5.2.tar.gz|' scripts/common/install-dependencies.sh
! grep '^wget ' scripts/common/install-dependencies.sh || exit 1
export INPUT=$base
if [[ -f "$base/local-fuse.patch" ]]; then
  cat "$base/local-fuse.patch" >> patches/libfuse/mount.c.diff
fi
tar xf "$base/zlib.tar.gz"
(cd zlib-1.3.2 && ./configure --static --prefix=/usr/local && make -j4 && make install)
tar xf "$base/zstd.tar.gz"
make -C zstd-1.5.6/lib -j4 libzstd.a
cp zstd-1.5.6/lib/libzstd.a /usr/local/lib/
cp zstd-1.5.6/lib/{zstd,zdict,zstd_errors}.h /usr/local/include/
export LDFLAGS=-L/usr/local/lib
bash scripts/common/install-dependencies.sh
# Use musl malloc and link the two compression libraries built above.
sed -i 's|-lzstd -lz -lfuse3 -lmimalloc|/usr/local/lib/libzstd.a /usr/local/lib/libz.a -lfuse3|' src/runtime/Makefile
bash scripts/build-runtime.sh
cp out/runtime-x86_64 "$base/"
