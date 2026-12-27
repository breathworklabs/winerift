#!/usr/bin/python3
"""Wire this desktop checkout to the GNOME DP-1 Sunshine Flatpak. Never modify pairing or other tiles."""
import ctypes
import hashlib
import http.client
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
import zlib

HOME = Path.home()
ROOT = Path(__file__).resolve().parents[1]
BIN = HOME/'.local/bin'
CONFIG = Path(os.environ.get('XDG_CONFIG_HOME', HOME/'.config'))/'wine-game-manager'
TITLE = 'WineRift'
CONTROL = BIN/'sunshine-winerift'
SUN = HOME/'.var/app/dev.lizardbyte.app.Sunshine/config/sunshine'
SERVICE = CONFIG.parent/'systemd/user/app-dev.lizardbyte.app.Sunshine.service'
DISPLAY_HOOK = b"""# WineRift: keep DP-1 available only during Sunshine capture setup or a real stream.
[Service]
ExecStartPre=-%h/.local/bin/winerift-monitor startup
ExecStartPost=-%h/.local/bin/winerift-monitor startup-ready
ExecStopPost=-%h/.local/bin/winerift-monitor startup-stop
"""


def atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
        output.write(data)
    os.replace(output.name, path)


def install_display_hook():
    # This is an extension of the user's existing Flatpak unit, not a second service.
    if not SERVICE.is_file() or 'flatpak run --command=sunshine dev.lizardbyte.app.Sunshine' not in SERVICE.read_text():
        return
    if (BIN/'winerift-monitor').resolve() != ROOT/'scripts/sunshine-monitor.py':
        raise SystemExit('Najpierw skonfiguruj skrypt winerift-monitor.')
    hook = SERVICE.with_suffix('.service.d')/'60-winerift-display.conf'
    if hook.is_symlink() or (hook.exists() and hook.read_bytes() != DISPLAY_HOOK):
        raise SystemExit(f'Pozostawiono własną konfigurację w {hook}.')
    if not hook.exists():
        hook.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        atomic(hook, DISPLAY_HOOK)
    subprocess.run(['/usr/bin/systemctl', '--user', 'daemon-reload'], check=True, timeout=15)
    print('Skonfigurowano ekran przy starcie Sunshine:', hook)


def tile_plan():
    icon = ROOT/'public/icon.png'
    previous = {'name':TITLE,'image-path':str(icon),
                'prep-cmd':[{'do':f'{CONTROL} start','undo':f'{CONTROL} stop'}]}
    tile = {**previous, 'cmd':f'{CONTROL} wait', 'auto-detach':False, 'wait-all':False, 'exit-timeout':1}
    identity = TITLE + hashlib.sha256(icon.read_bytes()).hexdigest()
    app_id = abs(ctypes.c_int32(zlib.crc32(identity.encode('utf-8'))).value)
    return previous, tile, app_id


def main():
    previous, tile, app_id = tile_plan()
    # The dry run does not query the host, write files or change the display.
    if sys.argv[1:]:
        if sys.argv[1:] != ['--plan']:
            raise SystemExit('Użycie: install-sunshine.py [--plan]')
        print(json.dumps(dict(mode='plan', tile=tile, profile=str(CONFIG), appId=app_id),
                         ensure_ascii=False, indent=2))
        return
    os.umask(0o077)
    client = http.client.HTTPConnection('127.0.0.1',47989,timeout=2)
    client.request('GET','/serverinfo')
    response = client.getresponse()
    host = ET.fromstring(response.read(16384))
    client.close()
    if response.status != 200 or host.findtext('currentgame') != '0' or not host.findtext('uniqueid'):
        raise SystemExit('Zakończ bieżącą transmisję w Moonlight.')
    if 'output_name = DP-1' not in (SUN/'sunshine.conf').read_text().splitlines():
        raise SystemExit('Sprawdź wyjście DP-1 w Sunshine.')
    if not (CONFIG/'library.json').is_file() or not Path('/opt/wine-game-manager/wine-game-manager').is_file():
        raise SystemExit('Ten instalator wymaga lokalnej biblioteki i środowiska WineRift w /opt.')
    subprocess.run([ROOT/'scripts/sunshine-monitor.py','check'], check=True)
    subprocess.run([ROOT/'scripts/install-stream-runtime.sh'], check=True)
    subprocess.run(['/usr/bin/python3',ROOT/'electron/stream-game.py','--check'],check=True)
    path = SUN/'apps.json'
    old = path.read_bytes()
    apps = json.loads(old)
    existing = [app for app in apps['apps'] if app.get('name') == TITLE]
    if existing and existing not in ([previous], [tile]):
        raise SystemExit('Istnieje inne ustawienie tego kafelka. Nie zmieniono go.')
    meta = dict(version=1, name=host.findtext('hostname'), uuid=host.findtext('uniqueid'), appId=app_id)
    BIN.mkdir(parents=True,exist_ok=True)
    links = [(CONTROL,'sunshine-winerift'), (BIN/'winerift-monitor','sunshine-monitor.py')]
    for name, script in links:
        target = ROOT/'scripts'/script
        if name.resolve() != target:
            name.symlink_to(target)
    # Ozone must be selected on the command line before Electron's main process starts.
    shortcut = HOME/'.local/share/applications/wine-game-manager.desktop'
    if shortcut.is_file() and not shortcut.is_symlink():
        original = shortcut.read_text()
        line = f'Exec=/opt/wine-game-manager/wine-game-manager {ROOT}\n'
        if line in original:
            backup = shortcut.with_suffix('.desktop.before-sunshine-' + str(time.time_ns()) + '.bak')
            atomic(backup, original.encode())
            mode = shortcut.stat().st_mode & 0o777
            atomic(shortcut, original.replace(line, line.replace('manager ', 'manager --ozone-platform=x11 ')).encode())
            shortcut.chmod(mode)
    if existing != [tile]:
        if existing:
            apps['apps'][apps['apps'].index(previous)] = tile
        else:
            apps['apps'].append(tile)
        backup = path.with_suffix('.json.winerift-' + str(time.time_ns()) + '.bak')
        atomic(backup,old)
        if path.read_bytes()!=old:
            raise SystemExit('Lista aplikacji zmieniła się. Ponów instalację.')
        atomic(path, (json.dumps(apps, ensure_ascii=False, indent=2)+'\n').encode())
        print('Zachowano kopię:',backup)
    atomic(CONFIG/'sunshine.json',(json.dumps(meta)+'\n').encode())
    install_display_hook()
    print(f'Skonfigurowano {TITLE}. Po zmianie kafelka uruchom Sunshine ponownie.')


if __name__ == '__main__':
    main()
