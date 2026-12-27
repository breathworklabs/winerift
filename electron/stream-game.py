#!/usr/bin/python3
"""Run the normal WineRift launch command inside a verified, nested display on DP-1."""
import ctypes
import os
from pathlib import Path
import re
import resource
import signal
import tempfile
import subprocess
import sys
import threading
import time

from stream_display import private_display, runtime, verify_x11


def output(*args, display=None):
    return subprocess.check_output(args, timeout=2, text=True,
                                   env={**os.environ, 'LC_ALL':'C', 'DISPLAY':display or os.environ['DISPLAY']})


def target(display=None):
    monitors = output('/usr/bin/xrandr', '--listmonitors', display=display)
    match = re.search(r'^\s*\d+: \+DP-1 1920/\d+x1080/\d+\+(\d+)\+(\d+)\s+DP-1\s*$', monitors, re.M)
    if not match or '+*DP-3 ' not in monitors or not int(match[1]):
        raise RuntimeError('Brak wirtualnego ekranu DP-1 1920x1080.')
    return int(match[1]), int(match[2]), 1920, 1080


def display_index(rect):
    sdl = ctypes.CDLL('libSDL2-2.0.so.0')
    if sdl.SDL_Init(32):
        raise RuntimeError('SDL2 nie rozpoznaje ekranu.')
    try:
        for index in range(sdl.SDL_GetNumVideoDisplays()):
            bounds = (ctypes.c_int * 4)()
            if sdl.SDL_GetDisplayBounds(index, bounds) == 0 and tuple(bounds) == rect:
                return index
    finally:
        sdl.SDL_Quit()
    raise RuntimeError('Ekran wirtualny nie jest widoczny dla Gamescope.')


def listen_for_close(marker):
    # Only the parent has the Electron pipe. The game inherits /dev/null instead.
    try:
        if os.read(0, 1) == b'q':
            marker.touch(mode=0o600, exist_ok=False)
    except OSError:
        pass  # The session has already ended.


def sunshine_pad_ready(inputs=Path('/sys/class/input'), devices=Path('/dev/input')):
    # Only inspect joystick metadata. Sunshine also creates a virtual mouse.
    for joystick in inputs.glob('js*/device'):
        try:
            if not (joystick / 'name').read_text().casefold().startswith('sunshine '):
                continue
            if any(os.access(devices / event.name, os.R_OK) for event in joystick.glob('event*')):
                return True
        except OSError:
            continue  # A device can disappear between enumeration and the permission check.
    return False


def wait_for_pad():
    # Sunshine creates the controller after the video handshake. Some titles
    # enumerate XInput only once. Keyboard-only clients must still be able to start.
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        if sunshine_pad_ready():
            print('WineRift: pad Sunshine gotowy przed startem gry.', flush=True)
            return
        time.sleep(.1)
    print('WineRift: start bez pada Sunshine. Wykrywanie po podłączeniu jest aktywne.', flush=True)


def close_window(screen):
    # Only request a graceful close on this game's private display, never a global shortcut.
    node = screen.focused()
    if not node:
        return False
    if node['shell'] != 'xwayland':
        return screen.close_wayland(node)
    from Xlib import X, display, protocol
    x11 = screen.env['DISPLAY']
    verify_x11(x11, screen.pid)
    server = display.Display(x11)
    try:
        window = server.get_input_focus().focus
        if isinstance(window, int) or window.id != node.get('window') or window == server.screen().root:
            return False
        delete = server.intern_atom('WM_DELETE_WINDOW')
        if delete not in (window.get_wm_protocols() or []):
            return False
        window.send_event(protocol.event.ClientMessage(
            window=window, client_type=server.intern_atom('WM_PROTOCOLS'),
            data=(32, [delete, X.CurrentTime, 0, 0, 0])))
        server.sync()
        return True
    finally:
        server.close()


def run_game(command, report, screen):
    marker = Path(report).with_name('close')
    with subprocess.Popen(command, env=screen.env) as game:
        while game.poll() is None:
            if marker.is_file():
                try:
                    if close_window(screen):
                        print('WineRift: wysłano prośbę o zamknięcie okna gry.', flush=True)
                    else:
                        print('WineRift: aktywne okno nie obsługuje zamykania.', flush=True)
                except Exception as error:
                    # Xlib is optional. Closing must never take down the game on an X error.
                    print(f'WineRift: błąd zamykania okna gry ({type(error).__name__}).', flush=True)
                break
            time.sleep(.25)
        return game.wait()


def on_target(outer, pid):
    try:
        ids = output('/usr/bin/xdotool', 'search', '--all', '--pid', pid,
                     '--class', '^gamescope$', display=outer).strip().splitlines()
        if len(ids) != 1:
            return False
        info = output('/usr/bin/xwininfo', '-id', ids[0], display=outer)
    except subprocess.CalledProcessError:
        return False
    fields = ('Absolute upper-left X', 'Absolute upper-left Y', 'Width', 'Height')
    geometry = [re.search(re.escape(label) + r':\s+(-?\d+)', info) for label in fields]
    return all(geometry) and tuple(int(m[1]) for m in geometry) == target(outer)


def nested(args):
    # Gamescope is still unmapped here. Verify this process's exact X window before starting the game.
    outer, pid, report, *command = args
    if not os.environ.get('DISPLAY') or os.environ['DISPLAY'] == outer:
        raise RuntimeError('Brak osobnego serwera X dla gry.')
    verify_x11(os.environ['DISPLAY'], pid)
    for _ in range(24):
        if on_target(outer, pid):
            break
        time.sleep(.05)
    else:
        raise RuntimeError('Okno Gamescope poza DP-1. Przerwano start gry.')
    with private_display(Path(report).parent, outer) as screen:
        wait_for_pad()
        # Once mapped, Mutter may have moved the window even if DP-1 is still present.
        if not on_target(outer, pid) or not screen.ready():
            raise RuntimeError('Ekran gry nie jest już na DP-1. Przerwano start gry.')
        print('WineRift: zweryfikowano ekran DP-1, 1920x1080, 60 Hz.', flush=True)
        print(f'WineRift: Wayland {screen.env["WAYLAND_DISPLAY"]}, XWayland {screen.env["DISPLAY"]}. '
              'Warstwa Gamescope WSI wyłączona.', flush=True)
        result = run_game(command, report, screen)
    code = result if result >= 0 else 128 - result
    Path(report).write_text(str(code))
    return code


def main(args):
    if args[0] == '--nested':
        return nested(args[1:])
    os.environ.pop('WAYLAND_SOCKET', None)
    os.environ['SDL_VIDEODRIVER']='x11'
    os.environ['SDL_VIDEO_MINIMIZE_ON_FOCUS_LOSS']='0'
    os.environ['SDL_VIDEO_X11_NET_WM_BYPASS_COMPOSITOR']='0'
    rect = target()
    index = display_index(rect)
    if args == ['--check']:
        print('DP-1', rect, 'SDL', index, 'Sway', runtime() / 'sway')
        return
    # Gamescope 3.16 SDL can report SIGABRT after the program has exited (upstream #1305).
    # Propagate the program's own result, and keep a separate record of compositor failure.
    script = str(Path(__file__).resolve())
    scope = '/usr/games/gamescope'
    if args[0] == '--scope':
        resource.setrlimit(resource.RLIMIT_CORE, (0, resource.getrlimit(resource.RLIMIT_CORE)[1]))
        os.execv(scope, [scope, '--backend', 'sdl', '--display-index', str(index), '-f',
                         '-W', '1920', '-H', '1080', '-w', '1920', '-h', '1080', '-r', '60',
                         '--', sys.executable, script, '--nested', os.environ['DISPLAY'],
                         str(os.getpid()), *args[1:]])
    with tempfile.TemporaryDirectory(prefix='winerift-stream-') as work:
        report = Path(work)/'exit'
        if args[0] == '--controlled':
            args = args[1:]
            # A confirmed group stop still needs to clean up the private control directory.
            signal.signal(signal.SIGTERM, lambda number, frame: sys.exit(128 + number))
            threading.Thread(target=listen_for_close, args=(Path(work)/'close',), daemon=True).start()
        with subprocess.Popen([sys.executable, script, '--scope', str(report), *args],
                              stdin=subprocess.DEVNULL) as compositor:
            status = compositor.wait()
        if not report.is_file():
            raise RuntimeError(f'Nie otrzymano wyniku gry. Gamescope: {status}.')
        code = int(report.read_text())
        print(f'WineRift: wynik programu {code}, Gamescope {status}.', flush=True)
        if status not in (0, -signal.SIGABRT):
            return code or (status if status > 0 else 128-status)
        return code


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as error:
        print('WineRift:', error, file=sys.stderr)
        sys.exit(125)
