#!/bin/bash
# Only the nested compositor and its IPC client are needed. No system session or services.
set -euo pipefail
umask 077
destination="$HOME/.local/lib/winerift/sway"
usable() {
  "$1/sway" --version >/dev/null 2>&1 && "$1/swaymsg" --version >/dev/null 2>&1
}
if usable /usr/bin || usable "$destination"; then
  exit 0
fi
if [[ -e "$destination" || -L "$destination" ]]; then
  echo "Nie można uruchomić Sway w $destination. Sprawdź zależności lub zainstaluj pakiet sway." >&2
  exit 1
fi
mkdir -p -- "$(dirname "$destination")"
work=$(mktemp -d "$(dirname "$destination")/.sway-XXXXXXXX")
trap 'rm -r -- "$work"' EXIT
cd "$work"
/usr/bin/apt-get download sway
/usr/bin/dpkg-deb -x sway_*.deb package
if ! usable package/usr/bin; then
  echo 'Brak bibliotek środowiska transmisji. Zainstaluj pakiet sway z zależnościami.' >&2
  exit 1
fi
mkdir runtime
install -m 700 package/usr/bin/{sway,swaymsg} runtime/
install -m 600 package/usr/share/doc/sway/copyright runtime/
mv -T runtime "$destination"
echo "Zainstalowano lokalne środowisko transmisji w $destination."
