#!/bin/bash
set -euo pipefail
umask 022
cd "$(dirname "$0")/.."
[[ $(uname -m) == x86_64 && $(uname) == Linux ]]
version=$(node -p "require('./package.json').version")
revision=${DEB_REVISION:-10}
[[ $revision =~ ^[1-9][0-9]*$ ]]
out="$PWD/release"
if [[ ${WINERIFT_PREVIEW:-0} == 1 ]]; then out="$PWD/release-preview"; fi
cache="${XDG_CACHE_HOME:-$HOME/.cache}/wgm-packing"
mkdir -p "$out" "$cache"
for cmd in curl dpkg-deb desktop-file-validate convert; do
  command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 1; }
done
work=$(mktemp -d)
trap 'rm -r -- "$work"' EXIT
deb="$work/deb"
appdir="$work/AppDir"
bin="$deb/opt/wine-library"
app="$bin/resources/app"
name=wine-game-manager
pkg="${name}_${version}-${revision}_amd64.deb"
image="WineRift-$version-x86_64.AppImage"
squash=$(command -v mksquashfs || true)
if [[ -z $squash ]]; then
  (cd "$work"; apt-get download squashfs-tools; dpkg-deb -x squashfs-tools_*.deb tools)
  squash="$work/tools/usr/bin/mksquashfs"
fi
node_modules/.bin/install-electron
[[ $(cat node_modules/electron/dist/version) == "$(node -p "require('electron/package.json').version")" ]]
node scripts/notices.cjs
mkdir -p "$app"/{electron,src/main,public}
cp -a node_modules/electron/dist/. "$bin/"
mv "$bin/electron" "$bin/$name"
rm "$bin/resources/default_app.asar"
cp -r assets dist PRIVACY.md LICENSE THIRD_PARTY_NOTICES.txt "$app/"
cp public/icon.png "$app/public/"
find electron -maxdepth 1 -type f -name '*.cjs' ! -name '*.test.cjs' -exec cp {} "$app/electron/" \;
cp electron/{mod-import,stream-game,stream_display}.py "$app/electron/"
cp src/{updates,metadata,installSize}.ts "$app/src/"
cp src/main/reshade.ts "$app/src/main/"
node >"$app/package.json" <<'MANIFEST'
const { name, version, previewVersion, type, main, license, author } = require('./package.json');
const preview = process.env.WINERIFT_PREVIEW === '1';
console.log(JSON.stringify({
  name, version, previewVersion, type, main, license, author,
  libraryIntegrations: !preview,
  accountIntegrations: true,
  steamService: preview ? 'https://steam.breathworklabs.com' : undefined,
}));
MANIFEST
test -z "$(find "$bin" ! -type f ! -type d -print -quit)"
chmod -R go-w,a+rX "$bin"
mkdir -p "$deb/DEBIAN" "$deb/usr/bin" "$deb/usr/share/doc/$name"
ln -s "/opt/wine-library/$name" "$deb/usr/bin/$name"
ln -s "/opt/wine-library/$name" "$deb/usr/bin/winerift"
install -Dm644 "packaging/$name.desktop" "$deb/usr/share/applications/$name.desktop"
desktop-file-validate "$deb/usr/share/applications/$name.desktop"
icon="$deb/usr/share/icons/hicolor/512x512/apps/$name.png"
mkdir -p "$(dirname "$icon")"
convert public/icon.png -resize 512x512 "$icon"
cat LICENSE THIRD_PARTY_NOTICES.txt >"$deb/usr/share/doc/$name/copyright"
install -Dm644 packaging/apparmor/wine-library-deb "$deb/etc/apparmor.d/wine-library-deb"
install -m755 packaging/deb/{postinst,prerm} "$deb/DEBIAN/"
cat >"$deb/DEBIAN/control" <<CONTROL
Package: $name
Version: $version-$revision
Architecture: amd64
Maintainer: BartSo <hello@breathworklabs.com>
Section: games
Priority: optional
Installed-Size: $(du -sk "$deb"|cut -f1)
Depends: firejail, python3, wmctrl, x11-utils, libgtk-3-0t64 | libgtk-3-0, libnss3, libasound2t64 | libasound2, libgbm1, libatk-bridge2.0-0t64 | libatk-bridge2.0-0, libcups2t64 | libcups2, libxkbcommon0, libxcomposite1, libxdamage1, libxfixes3, libxrandr2, libatomic1, libudev1, libdbus-1-3, libnspr4
Recommends: bubblewrap, wine, cabextract
Suggests: mangohud, winetricks
Description: WineRift desktop game manager
 Manage local Wine and Proton games, backups, mods and play sessions.
CONTROL
dpkg-deb --root-owner-group -Zxz -z3 --threads-max=3 --build "$deb" "$work/$pkg"
mkdir -p "$appdir/usr/lib"
mv "$bin" "$appdir/usr/lib/wine-library"
sed 's/^Exec=winerift$/Exec=AppRun/' "packaging/$name.desktop" > "$appdir/$name.desktop"
cp "$icon" "$appdir/$name.png"
ln -s "$name.png" "$appdir/.DirIcon"
install -m755 packaging/AppRun "$appdir/AppRun"
cp packaging/AppImage-runtime.LICENSE "$appdir/"
sources="WineRift-$version-runtime-sources.tar.gz"
bash scripts/runtime-sources.sh "$work/runtime-sources" "$cache/source"
runtime="$cache/winerift-fedfad5"
if [[ -f "$runtime" ]]; then
  echo "acd02925cd7dd7a6a1fd89b660ee0865399864f77382dfc1118a455ba474e02a  $runtime" | sha256sum -c -
else
  # Only a temporary source copy is writable from the build container.
  cp -r "$work/runtime-sources" "$work/builder"
  docker run --rm -v "$work/builder:/input" -w /input alpine:3.21 \
    sh -ec 'apk add --no-cache bash alpine-sdk util-linux file autoconf automake libtool xz eudev-dev gettext-dev linux-headers meson zlib-dev zlib-static zstd-dev zstd-static clang && bash build-runtime.sh'
  runtime="$work/builder/runtime-x86_64"
fi
sha256sum "$runtime" | awk '{print $1 "  runtime-x86_64"}' >"$work/runtime-sources/runtime.sha256"
cp packaging/RUNTIME.md "$appdir/"
cp -r "$work/runtime-sources/licenses" "$appdir/runtime-licenses"
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -czf "$work/$sources" -C "$work" runtime-sources
"$squash" "$appdir" "$work/$image" -offset "$(stat -c %s "$runtime")" -noappend -all-root -no-progress -processors 3 -comp gzip -b 256K
dd if="$runtime" of="$work/$image" conv=notrunc status=none
chmod 755 "$work/$image"
"$work/$image" --appimage-version
install -m644 packaging/apparmor/wine-library-appimage "$out/"
sed -e "s/wine-game-manager_0.1.0-[0-9]*_amd64.deb/$pkg/g" -e "s/WineRift-0.1.0-x86_64.AppImage/$image/g" -e "s/WineRift 0.1.0/WineRift $version/g" packaging/INSTALL-PL.md > "$out/INSTALL-PL.md"
if [[ ${WINERIFT_PREVIEW:-0} == 1 ]]; then echo "Konta Steam, GOG i Epic Games połączysz w ustawieniach. Na stronie Steam sprawdź domenę steam.breathworklabs.com. Gry Steam instalujesz przez klienta Steam. Automatyczne wyszukiwanie metadanych, grafik i wiadomości Steam oraz czasów HowLongToBeat jest wyłączone." >> "$out/INSTALL-PL.md"; fi
mv "$work/$pkg" "$work/$image" "$work/$sources" "$out/"
install -m644 PRIVACY.md "$out/"
for file in SHA256SUMS.asc WineRift-public.asc; do
  if [[ -f "$out/$file" ]]; then mv "$out/$file" "$cache/previous-$file"; fi
done
(cd "$out"; sha256sum "$pkg" "$image" "$sources" PRIVACY.md wine-library-appimage INSTALL-PL.md >SHA256SUMS)
