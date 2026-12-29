#!/usr/bin/env bash
# Linux only. Run from a source checkout after npm ci and npm run build.
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/demo-covers.cjs
electron=$(node -p "require('./scripts/electron-path.cjs')")
profile=$(mktemp -d /tmp/winerift-demo-XXXXXX)
trap 'rm -r -- "$profile"' EXIT
env -u WAYLAND_DISPLAY -u VITE_DEV_SERVER_URL -u ELECTRON_RUN_AS_NODE \
  HOME="$profile" XDG_CONFIG_HOME="$profile" XDG_CACHE_HOME="$profile/cache" XDG_DATA_HOME="$profile/data" \
  XDG_STATE_HOME="$profile/state" XDG_SESSION_TYPE=x11 ELECTRON_OZONE_PLATFORM_HINT=x11 \
  timeout 100 dbus-run-session -- xvfb-run -a -s '-screen 0 1550x1100x24' sh -c '
    (xdotool search --sync --onlyvisible --name "^WineRift$" >/dev/null && xdotool mousemove 4 4) &
    exec "$@"
  ' sh "$electron" --ozone-platform=x11 --user-data-dir="$profile" scripts/screenshots.cjs
