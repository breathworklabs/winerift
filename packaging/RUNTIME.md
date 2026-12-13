# WineRift AppImage launcher

The AppImage contains a modified AppImage type2-runtime (fedfad5, MIT) and libfuse 3.15.0 under LGPL 2.1. The upstream runtime's mount.c patch changes how the mount helper is located. WineRift builds with musl malloc and the bundled zlib and zstd sources. The launcher also links squashfuse 0.5.2. See runtime-licenses in the AppImage or licenses in the source bundle. You may modify the library for your own use and reverse engineer the combined work to debug those modifications.

Distribute the matching WineRift runtime-sources archive alongside each AppImage. It contains the upstream sources, patches, license texts and build recipe. Alpine supplies the compiler, dev tools and system C library (tested with musl 1.2.5-r12). The musl archive is an upstream reference without distro patches. The recorded launcher hash identifies the shipped build. Toolchain changes can change the output.

## Rebuild or relink on x86-64

Extract the matching source bundle in a new directory. From runtime-sources, optionally place a unified diff named local-fuse.patch here, relative to the libfuse source root with a/ and b/ prefixes. It applies after the upstream mount patch. Review any patch before building. Use a disposable Alpine 3.21 environment. The commands below use Docker with a writable copy of this directory.

```sh
docker run --rm -v "$PWD:/input" -w /input alpine:3.21 sh -ec '
  apk add --no-cache bash alpine-sdk util-linux file autoconf automake libtool xz eudev-dev gettext-dev linux-headers meson zlib-dev zlib-static zstd-dev zstd-static clang
  bash build-runtime.sh'
```

Keep the original application filesystem intact. Set original to the absolute path to a trusted WineRift AppImage. Run these commands from runtime-sources on Linux.

```sh
set -eu
original=/path/to/WineRift-0.1.0-x86_64.AppImage
offset=$("$original" --appimage-offset)
test "$offset" -gt 0
cat runtime-x86_64 > custom.AppImage
tail -c "+$((offset+1))" "$original" >> custom.AppImage
chmod +x custom.AppImage
./custom.AppImage --appimage-version
./custom.AppImage --appimage-extract >/dev/null
```

Never reuse the original signature for a rebuilt file.
