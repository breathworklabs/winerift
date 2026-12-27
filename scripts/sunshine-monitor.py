#!/usr/bin/python3
"""Temporary GNOME layout for the Sunshine DP1 EDID. Never change the primary mode or monitors.xml."""
import fcntl
import http.client
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path


def command(*args):
    return subprocess.check_output(args, text=True, timeout=4, env={**os.environ, 'LC_ALL':'C.UTF-8'})


def layout():
    text = command('/usr/bin/gdctl', 'show')
    hardware, _, logical = text.partition('Logical monitors:')
    outputs = re.split(r'Monitor (DP-\d+) \(', hardware)
    monitors = dict(zip(outputs[1::2], outputs[2::2]))
    if set(monitors) != {'DP-1', 'DP-3'} or 'Product: Sunshine DP1' not in monitors['DP-1']:
        raise RuntimeError('Brak wirtualnego ekranu Sunshine DP1.')
    if 'Product: G27Q20' not in monitors['DP-3']:
        raise RuntimeError('Nie rozpoznano monitora głównego.')
    mode = re.search(r'Current mode\s+[^\d]*(\d+x\d+@[0-9.]+(?:\+vrr)?)', monitors['DP-3'])
    groups = logical.split('Logical monitor #')[1:]
    primary = next((part for part in groups if 'DP-3 (' in part), '')
    if (not mode or 'Position: (0, 0)' not in primary or 'Primary: yes' not in primary or
            'Scale: 1.0' not in primary or 'Transform: normal' not in primary or
            'DP-1 (' in primary or len(groups) not in (1, 2)):
        raise RuntimeError('Niestandardowy układ monitorów. Pozostawiono go bez zmian.')
    width = int(mode[1].split('x')[0])
    secondary = next((part for part in groups if 'DP-1 (' in part), '')
    if len(groups) == 2 and (f'Position: ({width}, 0)' not in secondary or
            '1920x1080@60.000' not in monitors['DP-1'] or 'Scale: 1.0' not in secondary):
        raise RuntimeError('Ekran dodatkowy ma własne ustawienia. Pozostawiono je bez zmian.')
    return (mode[1], width, bool(secondary))


def startup_owner():
    invocation = os.environ.get('INVOCATION_ID', '')
    if not re.fullmatch('[0-9a-f]{32}', invocation):
        raise RuntimeError('Brak identyfikatora uruchomienia Sunshine.')
    return 'startup-' + invocation


def current_app():
    # Sunshine starts its local GameStream listener after probing capture and encoders.
    client = http.client.HTTPConnection('127.0.0.1', 47989, timeout=.4)
    try:
        client.request('GET', '/serverinfo')
        response = client.getresponse()
        if response.status == 200:
            return ET.fromstring(response.read(16384)).findtext('currentgame')
    except (OSError, http.client.HTTPException, ET.ParseError):
        pass
    finally:
        client.close()


def startup_done(marker, owner):
    # Wait outside the monitor lock. A real play request can claim the display at any time.
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        try:
            if marker.read_text() != owner:
                return False
        except FileNotFoundError:
            return False
        app = current_app()
        if app is not None:
            return app == '0'
        time.sleep(.25)
    print('WineRift: brak odpowiedzi Sunshine. Sprawdź wybór DP-1 w GNOME.', file=sys.stderr)
    return True


def configure(action):
    if action == 'status':
        print(command('/usr/bin/gdctl', 'show'))
        return
    if action not in ('on', 'wlacz', 'off', 'wylacz', 'prepare', 'restore', 'cancel', 'check',
                      'startup', 'startup-ready', 'startup-stop'):
        raise RuntimeError('Użycie: winerift-monitor wlacz | wylacz | status')
    runtime = Path(os.environ.get('XDG_RUNTIME_DIR', f'/run/user/{os.getuid()}'))
    marker = runtime / 'winerift-virtual-display'
    if action == 'startup':
        config = Path.home() / '.var/app/dev.lizardbyte.app.Sunshine/config/sunshine/sunshine.conf'
        if not config.is_file() or 'output_name = DP-1' not in config.read_text().splitlines():
            return
    if action == 'startup-ready' and not startup_done(marker, startup_owner()):
        return
    with (runtime / 'winerift-monitor.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        change(action, marker)


def change(action, marker):
    # Each Wi-Fi exchange runs in its own local process. Only that process may
    # undo an unconfirmed start, and only until Sunshine claims the display.
    owner = startup_owner() if action.startswith('startup') else str(os.getppid())
    previous = marker.read_text() if marker.exists() else ''
    if action in ('cancel', 'startup-ready', 'startup-stop') and previous != owner:
        return
    if action == 'restore' and (not previous or previous.startswith('startup-')):
        return
    mode, width, active = layout()
    if action == 'startup' and active:
        return  # A user or an existing session enabled it. Never take ownership.
    if action == 'check':
        if not active:
            raise RuntimeError('Włącz ekran Sunshine DP1.')
        return
    want = action in ('on', 'wlacz', 'prepare', 'startup')
    if action == 'prepare' and active and previous:
        marker.write_text(owner if previous.startswith('startup-') else 'claimed')
    if want != active:
        args = ['--logical-monitor','--monitor','DP-3','--mode',mode,'--primary','--x','0','--y','0']
        if want:
            args += ['--logical-monitor','--monitor','DP-1','--mode','1920x1080@60.000','--x',str(width),'--y','0']
        command('/usr/bin/gdctl', 'set', '--verify', *args)
        if action in ('prepare', 'startup'):
            marker.touch(mode=0o600)
            marker.write_text(owner)
        command('/usr/bin/gdctl', 'set', *args)
        for _ in range(20):
            if layout() == (mode,width,want):
                break
            time.sleep(.05)
        else:
            raise RuntimeError('Nie potwierdzono zmiany układu monitorów.')
    if action not in ('prepare', 'startup'):
        marker.unlink(missing_ok=True)
    print('Ekran Sunshine ' + ('włączony.' if want else 'wyłączony.'))


if __name__ == '__main__':
    try:
        configure(sys.argv[1] if len(sys.argv)==2 else '')
    except (RuntimeError, OSError, subprocess.SubprocessError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
