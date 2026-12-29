#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if (( !$# )); then set -- maintenance sort privacy temp-path retroid steam steam-detail steam-tools steam-native stores library; fi
for scenario in "$@"; do
  case "$scenario" in maintenance|sort|privacy|temp-path|retroid|steam|steam-detail|steam-tools|steam-native|stores|library|benchmark|preview) ;; *) echo "Unknown scenario" >&2; exit 2 ;; esac
  (
    prefix=$scenario
    if [[ "$scenario" == maintenance ]]; then prefix=maint; fi
    if [[ "$scenario" == temp-path ]]; then prefix=path; fi
    dir=$(mktemp -d "/tmp/wgm-$prefix-XXXXXX")
    trap 'rm -rf -- "$dir"' EXIT
    export XDG_CONFIG_HOME="$dir/config" XDG_DATA_HOME="$dir/data" XDG_CACHE_HOME="$dir/cache" HOME="$dir"
    unset VITE_DEV_SERVER_URL ELECTRON_RUN_AS_NODE WAYLAND_DISPLAY WAYLAND_SOCKET DBUS_SESSION_BUS_ADDRESS WINERIFT_STEAM_SERVICE STEAM_WEB_API_KEY SESSION_SECRET
    export XDG_SESSION_TYPE=x11 GDK_BACKEND=x11 XDG_RUNTIME_DIR="$dir"
    if [[ "$scenario" == preview ]]; then
      (cd release-preview && sha256sum -c SHA256SUMS)
      deb=$(awk '/\.deb$/ {print $2}' release-preview/SHA256SUMS)
      dpkg-deb -x "release-preview/$deb" "$dir/package"
    fi
    # Mesa can recreate an Xvfb profile after the EXIT trap removes it.
    # Each test has a fresh profile and cannot reuse that shader cache.
    export MESA_SHADER_CACHE_DISABLE=true
    timeout 60s xvfb-run -a node_modules/.bin/electron --ozone-platform=x11 --no-sandbox --disable-gpu --user-data-dir="$dir" "scripts/smoke-$scenario.cjs"
  )
done
