#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for scenario in maintenance sort privacy; do
  (
    prefix=$scenario
    if [[ "$scenario" == maintenance ]]; then prefix=maint; fi
    dir=$(mktemp -d "/tmp/wgm-$prefix-XXXXXX")
    trap 'rm -rf -- "$dir"' EXIT
    export XDG_CONFIG_HOME="$dir/config" XDG_DATA_HOME="$dir/data" XDG_CACHE_HOME="$dir/cache" HOME="$dir"
    unset VITE_DEV_SERVER_URL ELECTRON_RUN_AS_NODE
    timeout 60s xvfb-run -a node_modules/.bin/electron --no-sandbox --disable-gpu --user-data-dir="$dir" "scripts/smoke-$scenario.cjs"
  )
done
