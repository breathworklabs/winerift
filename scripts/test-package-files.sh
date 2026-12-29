#!/bin/bash
# Only run against local builds. Maintainer scripts run as this user with DPKG_ROOT.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $EUID != 0 ]] || { echo 'Run as a regular user' >&2; exit 1; }
out=release
if [[ ${WINERIFT_PREVIEW:-0} == 1 ]]; then out=release-preview; fi
(cd $out; sha256sum -c SHA256SUMS)
deb=$(realpath "$out/$(awk '/\.deb$/ {print $2}' $out/SHA256SUMS)")
image=$(realpath "$out/$(awk '/\.AppImage$/ {print $2}' $out/SHA256SUMS)")
work=$(mktemp -d)
trap 'rm -r -- "$work"' EXIT
root="$work/root"
home="$root/home/player"
mkdir -p "$root"/var/lib/dpkg/{info,updates} "$home"/{.config/wine-game-manager,Games/save}
touch "$root/var/lib/dpkg/status"
export HOME="$home"
echo '{"version":1,"games":[{"id":"demo","name":"Demo"}]}' > "$home/.config/wine-game-manager/library.json"
echo progress > "$home/Games/save/progress"
sha256sum "$home"/.config/wine-game-manager/library.json "$home"/Games/save/progress >"$work/expected"
dpkg_test() {
  dpkg --root="$root" --force-not-root --force-script-chrootless --force-depends "$@" >"$work/dpkg.log" 2>&1 || { cat "$work/dpkg.log"; exit 1; }
  sha256sum -c "$work/expected"
}
dpkg_test -i "${1:-$deb}"
dpkg_test -i "$deb"
bin="$root/opt/wine-library"
test -x "$bin/wine-game-manager"
test "$(readlink "$root/usr/bin/winerift")" = /opt/wine-library/wine-game-manager
grep -qx 'Name=WineRift' "$root/usr/share/applications/wine-game-manager.desktop"
test -s "$bin/LICENSES.chromium.html"
cmp node_modules/electron/dist/LICENSE "$bin/LICENSE"
cmp node_modules/electron/dist/LICENSES.chromium.html "$bin/LICENSES.chromium.html"
cmp THIRD_PARTY_NOTICES.txt "$bin/resources/app/THIRD_PARTY_NOTICES.txt"
cmp LICENSE "$bin/resources/app/LICENSE"
cat LICENSE THIRD_PARTY_NOTICES.txt | cmp - "$root/usr/share/doc/wine-game-manager/copyright"
node - "$bin/resources/app/package.json" <<'MANIFEST'
const assert = require('node:assert/strict');
const manifest = require(process.argv[2]);
const preview = process.env.WINERIFT_PREVIEW === '1';
const { name, version, previewVersion, type, main, license, author } = require('./package.json');
assert.deepEqual(manifest, {
  name, version, previewVersion, type, main, license, author,
  libraryIntegrations: !preview,
  accountIntegrations: true,
  ...(preview ? { steamService: 'https://steam.breathworklabs.com' } : {}),
});
MANIFEST
test ! -e "$bin/resources/app/steam-service"
test -z "$(find "$bin" \( -name '*.test.*' -o -name 'library.json' -o -name '*.log' -o -name 'node_modules' -o -perm /6000 \) -print -quit)"
desktop-file-validate "$root/usr/share/applications/wine-game-manager.desktop"
cmp packaging/apparmor/wine-library-deb "$root/etc/apparmor.d/wine-library-deb"
(cd "$bin"; ELECTRON_RUN_AS_NODE=1 ./wine-game-manager -e 'Promise.all(["metadata","updates","main/reshade"].map(p=>import("./resources/app/src/"+p+".ts"))).catch(e=>{console.error(e);process.exitCode=1})')
mkdir "$work/source" "$work/result"
echo test > "$work/source/example.txt"
python3 -I "$bin/resources/app/electron/mod-import.py" "$work/source" "$work/result"
cmp "$work/source/example.txt" "$work/result/0"
cp "${2:-$image}" "$home/WineRift.AppImage"
cp "$image" "$home/WineRift.AppImage"
(cd "$work"; "$home/WineRift.AppImage" --appimage-extract >/dev/null)
diff -qr "$bin" "$work/squashfs-root/usr/lib/wine-library"
test -x "$work/squashfs-root/AppRun"
cmp packaging/AppImage-runtime.LICENSE "$work/squashfs-root/AppImage-runtime.LICENSE"
archive=$(awk '/-runtime-sources.tar.gz$/ {print $2}' "$out/SHA256SUMS")
tar -xzf "$out/$archive" -C "$work" runtime-sources
diff -qr "$work/runtime-sources/licenses" "$work/squashfs-root/runtime-licenses"
(cd "$work/runtime-sources"; awk '{print $1 "  " $2}' runtime-sources.txt | sha256sum -c -)
offset=$("$image" --appimage-offset)
head -c "$offset" "$image" > "$work/runtime-x86_64"
(cd "$work"; sha256sum -c runtime-sources/runtime.sha256)
unlink "$home/WineRift.AppImage"
dpkg_test --remove wine-game-manager
test ! -e "$bin/wine-game-manager"
dpkg_test --purge wine-game-manager
echo 'PASS isolated package lifecycle and payloads'
