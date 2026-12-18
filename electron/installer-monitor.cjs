// Run inside Firejail's private PID namespace. Keep the script inline because
// --private hides the application directory. Paths are positional arguments.
const monitor = `
[[ $PPID == 1 && $(</proc/1/comm) == firejail ]] || exec "$@"
"$@" &
launcher=$!
result=-1
shopt -s nullglob
last=''
since=-1
while :; do
  if (( result < 0 )) && ! kill -0 "$launcher" 2>/dev/null; then
    wait "$launcher"
    result=$?
  fi
  helpers=()
  active=()
  names=()
  entries=(/proc/[0-9]*/stat)
  if (( \${#entries[@]} < 2 )); then break; fi
  for file in "\${entries[@]}"; do
    pid=\${file#/proc/}
    pid=\${pid%/stat}
    [[ $pid == 1 || $pid == $$ ]] && continue
    if ! IFS= read -r stat < "$file"; then
      active+=(unknown)
      continue
    fi
    rest=\${stat##*) }
    [[ $rest == Z* || $rest == X* ]] && continue
    name=\${stat#*(}
    name=\${name%)*}
    case "$name" in
      wineserver|wineserver64|services.exe|explorer.exe|winedevice.exe|plugplay.exe|rpcss.exe|svchost.exe|lsass.exe)
        helpers+=("$pid")
        names+=("$name");;
      *) active+=("\${name//[^a-zA-Z0-9_.-]/_}");;
    esac
  done
  if (( result < 0 && \${#active[@]} == 0 )); then
    active+=(Wine)
  fi
  if (( \${#active[@]} )); then
    since=-1
    status="waiting \${active[*]:0:8}"
  elif (( \${#helpers[@]} )); then
    status="helpers \${names[*]:0:12}"
    if (( result == 0 )); then
      (( since >= 0 )) || since=$SECONDS
      if (( SECONDS - since >= 20 )); then
        printf '\\n[WineRift] SIGTERM %s\\n' "\${names[*]}" >&2
        # Only signal the observed helpers, never the entire process group.
        for i in "\${!helpers[@]}"; do
          pid=\${helpers[i]}
          [[ $(<"/proc/$pid/comm") == "\${names[i]}" ]] && kill -TERM "$pid" 2>/dev/null
        done
        since=-1
      fi
    fi
  else
    break
  fi
  if [[ $status != "$last" ]]; then
    printf '\\n[WineRift] %s\\n' "$status" >&2
    last=$status
  fi
  /bin/sleep 1
done
if (( result < 0 )); then wait "$launcher"; result=$?; fi
exit "$result"
`;
module.exports = { monitor };
