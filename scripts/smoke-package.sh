#!/bin/bash
# Use a new X session, with no access to the running manager's library.
set -euo pipefail
ulimit -c 0
if [[ ${1:-} != --inside-xvfb ]]; then
  executable=$(realpath "$1")
  home=$(mktemp -d /tmp/wgm-package-test-XXXXXX)
  echo "Test data: $home"
  mkdir -p "$home/.config/wine-game-manager"
  echo '{"version":1,"games":[{"id":"example","name":"Package smoke test","playtimeSeconds":120}]}' > "$home/.config/wine-game-manager/library.json"
  exec env -u WAYLAND_DISPLAY -u VITE_DEV_SERVER_URL -u ELECTRON_RUN_AS_NODE HOME="$home" XDG_CONFIG_HOME="$home/.config" XDG_CACHE_HOME="$home/.cache" XDG_DATA_HOME="$home/.local/share" XDG_SESSION_TYPE=x11 dbus-run-session -- xvfb-run -a -s '-screen 0 1500x1050x24' bash "$0" --inside-xvfb "$executable"
fi
[[ "$HOME" == /tmp/wgm-package-test-?????? ]]
cd "$HOME"
"$2" >launch.log 2>&1 &
parent=$!
trap 'kill -TERM "$parent" 2>/dev/null || true' EXIT
for i in {1..70}; do
  if ! kill -0 "$parent" 2>/dev/null; then tail -12 launch.log; exit 1; fi
  window=$(xdotool search --onlyvisible --name '^WineRift$' 2>/dev/null |head -1 || true)
  [[ -n "$window" ]] && break
  sleep .2
done
[[ -n "$window" ]] || { tail -12 launch.log; exit 1; }
sleep 1
import -window "$window" -resize 680x screenshot.png
test -s .config/wine-game-manager/presets/Natural.ini
grep -q 'Package smoke test' .config/wine-game-manager/library.json
pid=$(xdotool getwindowpid "$window")
cat "/proc/$pid/attr/current"
echo 'PASS package window, user data, presets'
kill -TERM "$pid"
wait "$parent" || true
trap - EXIT
