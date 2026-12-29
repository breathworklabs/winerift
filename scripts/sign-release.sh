#!/bin/bash
set -euo pipefail
out=release
if [[ ${WINERIFT_PREVIEW:-0} == 1 ]]; then out=release-preview; fi
cd "$(dirname "$0")/../$out"
[[ $EUID != 0 ]] || { echo 'Uruchom bez sudo.' >&2; exit 1; }
command -v gpg >/dev/null
if [[ -t 0 ]]; then export GPG_TTY=$(tty); fi
identity='BartSo <hello@breathworklabs.com>'
# Only sign the named build artifacts. Do not regenerate a modified manifest.
version=$(node -p "require('../package.json').version")
revision=${DEB_REVISION:-10}
[[ $revision =~ ^[1-9][0-9]*$ ]]
files=("wine-game-manager_${version}-${revision}_amd64.deb"
  "WineRift-$version-x86_64.AppImage" "WineRift-$version-runtime-sources.tar.gz"
  PRIVACY.md wine-library-appimage INSTALL-PL.md)
for item in SHA256SUMS "${files[@]}"; do
  [[ -f $item && ! -L $item ]] || { echo "Brak zwykłego pliku $item" >&2; exit 1; }
done
umask 077
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT
sha256sum "${files[@]}" > "$tmp/expected"
cmp SHA256SUMS "$tmp/expected" || { echo 'Niezgodne sumy lub zawartość wydania. Przerywam.' >&2; exit 1; }
sha256sum -c SHA256SUMS
echo "Podpis wydania WineRift $version jako $identity"
keylist(){
  gpg --batch --with-colons --list-secret-keys | awk -F: -v uid="$identity" '
    $1=="sec"{found=0; primary=1}
    $1=="fpr" && primary {key=$10; primary=0}
    $1=="uid" && $10==uid && !found {print key;found=1}'
}
keys=$(keylist)
if [[ -z $keys ]]; then
  if gpg --batch --list-keys "=$identity" >/dev/null 2>&1; then
    echo 'Znaleziono tylko klucz publiczny. Użyj komputera z kluczem prywatnym.' >&2
    exit 1
  fi
  [[ -t 0 ]] || { echo 'Utworzenie klucza wymaga terminala.' >&2; exit 1; }
  echo 'GPG poprosi o hasło do nowego klucza Ed25519. Ustaw silne, niepuste hasło.'
  read -r -p 'Utworzyć klucz ważny 2 lata i podpisać te pliki? [tak/N] ' answer
  [[ $answer == tak ]] || exit 1
  gpg --quick-generate-key "$identity" ed25519 sign 2y
  keys=$(keylist)
else
  [[ $keys =~ ^[0-9A-F]{40}$ ]] || { echo 'Niejednoznaczny wybór klucza. Sprawdź gpg --list-secret-keys.' >&2; exit 1; }
  echo "Odcisk klucza $keys"
  read -r -p 'Podpisać powyższe pliki? [tak/N] ' answer
  [[ $answer == tak ]] || exit 1
fi
[[ $keys =~ ^[0-9A-F]{40}$ ]]
gpg --armor --export "$keys" > "$tmp/key.asc"
gpg --armor --local-user "$keys!" --output "$tmp/signature.asc" --detach-sign "$tmp/expected"
mkdir "$tmp/verify"
gpg --homedir "$tmp/verify" --batch --import "$tmp/key.asc"
gpg --homedir "$tmp/verify" --batch --verify "$tmp/signature.asc" SHA256SUMS
sha256sum -c SHA256SUMS
install -m644 "$tmp/key.asc" WineRift-public.asc
install -m644 "$tmp/signature.asc" SHA256SUMS.asc
echo "Zweryfikowano podpis. Odcisk klucza do przekazania niezależnym kanałem: $keys"
echo "W $out zapisano wyłącznie publiczny klucz i podpis. Zabezpiecz osobno kopię klucza prywatnego i certyfikat unieważnienia."
