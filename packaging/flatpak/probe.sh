#!/usr/bin/env bash
# Local packaging feasibility check only. Does not install anything.
set -euo pipefail
cd "$(dirname "$0")/../.."
appid=io.github.breathworklabs.WineRift
deb=release-preview/wine-game-manager_0.1.0-6_amd64.deb
echo "d9fdaa0cef1d0a67bd7149acff1da253038b3c3eb5f52dc704fcb7abfecd9c6c  $deb" | sha256sum -c -
wine_root=${WINE_ROOT:-/opt/wine-11.23}
test -x "$wine_root/bin/wine"
npm run build
mkdir -p .stage
work=$(mktemp -d "$PWD/.stage/flatpak.XXXXXX")
root=$work/build
flatpak build-init --base=org.electronjs.Electron2.BaseApp --base-version=25.08 "$root" "$appid" org.freedesktop.Platform org.freedesktop.Platform 25.08
dpkg-deb -x "$deb" "$work/deb"
mv "$work/deb/opt/wine-library" "$root/files/winerift"
app="$root/files/winerift/resources/app"
rm -r "$app/dist"
cp -r dist "$app/"
cp electron/{flatpak,main,preload}.cjs "$app/electron/"
cp -a "$wine_root" "$root/files/wine"
printf '%s\n' '#!/bin/sh' 'exec zypak-wrapper /app/winerift/wine-game-manager "$@"' >"$root/files/bin/winerift"
chmod +x "$root/files/bin/winerift"
flatpak build-finish --command=winerift --socket=x11 --share=ipc --device=dri --socket=pulseaudio --env=WINEDLLOVERRIDES=mscoree,mshtml=d "$root"
flatpak build-export "$work/repo" "$root"
flatpak build-bundle "$work/repo" "$work/probe.flatpak" "$appid"
echo "Offline local test only: $work/probe.flatpak"
